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
    autoUpdater.checkForUpdatesAndNotify();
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

  app.on("activate", function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", function () {
  if (process.platform !== "darwin") app.quit();
});

// Listen for update download complete event
autoUpdater.on("update-downloaded", (info) => {
  const dialogOpts = {
    type: "info",
    buttons: ["Restart", "Later"],
    title: "App Updates",
    message:
      "A new version has been found. Do you want to restart the app immediately to complete the update?",
    detail: `New version content:${info.releaseNotes}`,
  };
  dialog.showMessageBox(dialogOpts).then((returnValue) => {
    if (returnValue.response === 0) autoUpdater.quitAndInstall();
  });
});

// Listen for update error event
autoUpdater.on("error", (message) => {
  console.error("Update error:", message);
});

// Listen for update available event
autoUpdater.on("update-available", () => {
  console.log("Update Available");
});

// Listen for update not available event
autoUpdater.on("update-not-available", () => {
  console.log("No updates available");
});
