import { app, BrowserWindow, protocol, dialog, ipcMain } from "electron";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import fs from "fs";
import { constants } from "fs";
import { autoUpdater } from "electron-updater";
import {
  saveHistoryData,
  getHistoryData,
  exportToExcel,
} from "./historyStorage.js";

// Custom protocol handler function
function registerLocalResourceProtocol() {
  protocol.handle("local-resource", async (request) => {
    const url = request.url.replace(/^local-resource:\/\//, "");
    const filePath = fileURLToPath("file://" + decodeURIComponent(url));
    try {
      console.log("Trying to access file:", filePath);
      // Check if file exists
      await fs.promises.access(filePath, constants.R_OK);
      return new Response(fs.createReadStream(filePath));
    } catch (error) {
      console.error("Error accessing file:", error);
      return new Response(null, { status: 404 });
    }
  });
}

function createWindow() {
  const __file_name = fileURLToPath(import.meta.url);
  const __dir_name = dirname(__file_name);
  const preloadPath = join(__dir_name, "../../out/preload/index.mjs");
  const win = new BrowserWindow({
    width: 1400,
    height: 800,
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: true,
      contextIsolation: true,
      webSecurity: false,
    },
  });

  if (app.isPackaged) {
    win.loadFile(join("out", "renderer", "index.html"));
  } else {
    win.loadURL("http://localhost:5176");
  }
}

app.whenReady().then(() => {
  registerLocalResourceProtocol();
  createWindow();

  // Check for updates
  if (app.isPackaged) {
    console.log("[Updater] App is packaged, version:", app.getVersion());

    // Configure autoUpdater for GitHub
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    // Add logging for all events
    autoUpdater.on('checking-for-update', () => {
      console.log('[Updater] Checking for update...');
    });

    autoUpdater.on('update-available', (info) => {
      console.log('[Updater] Update available:', info.version);
      // Notify renderer process via IPC (no native dialog)
      const mainWindow = BrowserWindow.getAllWindows()[0];
      if (mainWindow) {
        mainWindow.webContents.send('update-available', info);
      }
    });

    autoUpdater.on('update-not-available', (info) => {
      console.log('[Updater] Update not available, current version:', info?.version);
    });

    autoUpdater.on('error', (err) => {
      console.error('[Updater] Error:', err.message);
      const mainWindow = BrowserWindow.getAllWindows()[0];
      if (mainWindow) {
        mainWindow.webContents.send('download-error', err.message);
      }
    });

    autoUpdater.on('update-downloaded', (info) => {
      console.log('[Updater] Update downloaded:', info.version);
      const mainWindow = BrowserWindow.getAllWindows()[0];
      if (mainWindow) {
        mainWindow.webContents.send('update-downloaded', info);
      }
    });

    // Force check for updates
    setTimeout(() => {
      console.log('[Updater] Starting update check...');
      autoUpdater.checkForUpdates();
    }, 2000);
  } else {
    console.log("[Updater] Dev mode - skipping update check");
  }

  // ========== Historical Data IPC Handlers ==========
  ipcMain.handle('save-history-data', async (event, deviceType, data) => {
    saveHistoryData(deviceType, data);
  });

  ipcMain.handle('get-history-data', async (event, deviceType, startTime, endTime) => {
    return getHistoryData(deviceType, startTime, endTime);
  });

  ipcMain.handle('export-to-excel', async (event, deviceType, checks, filePath, startTime, endTime) => {
    return exportToExcel(deviceType, checks, filePath, startTime, endTime);
  });

  ipcMain.handle('show-save-dialog', async (event, options) => {
    return dialog.showSaveDialog(options);
  });

  // Check for updates handler
  ipcMain.handle('check-for-updates', async () => {
    console.log('[IPC] Check for updates requested from renderer');
    try {
      const result = await autoUpdater.checkForUpdates();
      console.log('[IPC] Update check result:', result?.updateInfo?.version);
      return { success: true, info: result?.updateInfo };
    } catch (error) {
      console.error('[IPC] Update check error:', error.message);
      return { success: false, error: error.message };
    }
  });

  // Download update handler
  ipcMain.handle('download-update', async () => {
    console.log('[IPC] Download update requested');
    try {
      await autoUpdater.downloadUpdate();
      return { success: true };
    } catch (error) {
      console.error('[IPC] Download update error:', error.message);
      return { success: false, error: error.message };
    }
  });

  // Restart app handler
  ipcMain.handle('restart-app', () => {
    console.log('[IPC] Restart app requested');
    autoUpdater.quitAndInstall();
  });

  app.on("activate", function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", function () {
  if (process.platform !== "darwin") app.quit();
});

// Listen for update download progress
autoUpdater.on('download-progress', (progressObj) => {
  console.log('[Updater] Download progress:', progressObj.percent);
  const mainWindow = BrowserWindow.getAllWindows()[0];
  if (mainWindow) {
    mainWindow.webContents.send('download-progress', { percent: progressObj.percent });
  }
});

// Listen for update error event
autoUpdater.on("error", (message) => {
  console.error('[Updater] Update error:', message);
  const mainWindow = BrowserWindow.getAllWindows()[0];
  if (mainWindow) {
    mainWindow.webContents.send('download-error', message.message || message);
  }
});

// Listen for update available event
autoUpdater.on("update-available", () => {
  console.log("[Updater] Update Available");
});

// Listen for update not available event
autoUpdater.on("update-not-available", () => {
  console.log("[Updater] No updates available");
});
