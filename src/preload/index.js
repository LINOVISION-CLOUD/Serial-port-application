const { contextBridge, ipcRenderer } = require("electron");
const { SerialPort } = require("serialport");
const { Buffer } = require("buffer");

// Expose Buffer to renderer process
contextBridge.exposeInMainWorld("Buffer", Buffer);

// Store open serial port instances (path -> instance)
const openPorts = new Map();
// Store data buffer for each port (path -> buffer)
const dataBuffers = new Map();
// Store timer for each port (path -> timer ID)
const timers = new Map();
// Store event listeners for each port (path -> listeners array)
const dataListeners = new Map();

contextBridge.exposeInMainWorld("electronAPI", {
  // Get available serial ports list
  getSerialPorts: () => SerialPort.list(),

  // Create serial port (auto handle old port close)
  createSerialPort: (path, options) => {
    return new Promise((resolve, reject) => {
      // Close existing port at same path and remove listeners
      if (openPorts.has(path)) {
        openPorts.get(path).close();
        removeAllListeners(path);
      }
      console.log(options);

      const port = new SerialPort({ path, ...options });
      port.on("open", () => {
        openPorts.set(path, port);
        // Initialize data buffer and listeners storage for this port
        dataBuffers.set(path, Buffer.alloc(0));
        dataListeners.set(path, []);
        console.log("Serial port opened:", path);
        resolve();
      });
      port.on("error", (error) => {
        openPorts.delete(path);
        dataBuffers.delete(path);
        timers.delete(path);
        removeAllListeners(path);
        console.error("Failed to create serial port:", error);
        reject(new Error("Open failed, the target serial port is occupied"));
      });
    });
  },

  // Send data (support hex string)
  sendData: (path, data) => {
    return new Promise((resolve, reject) => {
      const port = openPorts.get(path);
      if (!port || !port.isOpen) {
        reject(new Error("Serial port is not open or invalid"));
        return;
      }

      // If hex string, convert to Buffer
      const buffer = typeof data === "string" ? Buffer.from(data, "hex") : data;

      // Add timeout control (2 seconds)
      const timeout = setTimeout(() => {
        reject(new Error("Serial port unknown exception: Timeout"));
      }, 2000);

      port.write(buffer, (err) => {
        clearTimeout(timeout); // Clear timeout timer on success/failure
        if (err) {
          console.error("Data sending failed:", err);
          reject(err);
        } else {
          resolve();
        }
      });
    });
  },

  // Get buffer data
  getDataBuffer: (path) => {
    return dataBuffers.get(path) || Buffer.alloc(0);
  },

  // Clear buffer data
  clearDataBuffer: (path) => {
    dataBuffers.set(path, Buffer.alloc(0));
  },

  // Bind data receive event (replace old listeners)
  onData: (path, callback) => {
    const port = openPorts.get(path);
    if (port && port.isOpen) {
      // Remove all old listeners for this path
      removeAllListeners(path);

      // Create new listener
      const dataListener = (chunk) => {
        const buffer = dataBuffers.get(path);
        const newBuffer = Buffer.concat([buffer, chunk]);
        dataBuffers.set(path, newBuffer);

        // Clear previous timer
        const prevTimer = timers.get(path);
        if (prevTimer) {
          clearTimeout(prevTimer);
        }

        // Calculate one character transmission time (in milliseconds)
        const baudRate = port.settings.baudRate;
        const dataBits = port.settings.dataBits;
        const stopBits = port.settings.stopBits;
        const hasParity = port.settings.parity !== "none";
        const charTime =
          (1 / baudRate) *
          1000 *
          (1 + dataBits + (hasParity ? 1 : 0) + stopBits);

        // Calculate 3.5 character transmission time (in milliseconds)
        const idleTime = 20 * charTime;
        // Start new timer
        const newTimer = setTimeout(() => {
          const completeMessage = dataBuffers.get(path);
          callback(completeMessage);
          dataBuffers.set(path, Buffer.alloc(0));
        }, idleTime);

        timers.set(path, newTimer);
      };

      // Register new listener and save reference
      port.on("data", dataListener);
      dataListeners.get(path).push(dataListener);
    } else {
      console.error("Data event binding failed: serial port not open", path);
    }
  },

  // Remove data receive event listener
  offData: (path) => {
    removeAllListeners(path);
  },

  // Close serial port
  closeSerialPort: (path) => {
    return new Promise((resolve, reject) => {
      const port = openPorts.get(path);
      if (!port) {
        resolve(); // Resolve directly if no instance
        return;
      }

      // Remove listeners and timers
      removeAllListeners(path);
      const timer = timers.get(path);
      if (timer) {
        clearTimeout(timer);
        timers.delete(path);
      }

      port.close((err) => {
        if (err) reject(err);
        else {
          openPorts.delete(path);
          dataBuffers.delete(path);
          resolve();
        }
      });
    });
  },

  // ========== Historical Data Related API ==========

  // Save historical data
  saveHistoryData: (deviceType, data) => {
    return ipcRenderer.invoke("save-history-data", deviceType, data);
  },

  // Get historical data
  getHistoryData: (deviceType, startTime, endTime) => {
    return ipcRenderer.invoke(
      "get-history-data",
      deviceType,
      startTime,
      endTime,
    );
  },

  // Export Excel (only pass parameters, data read directly by main process)
  exportToExcel: (deviceType, checks, filePath, startTime, endTime) => {
    // Only transfer serializable data
    const serializableChecks = checks.map((c) => ({
      check: c.check,
      name: c.name,
    }));
    return ipcRenderer.invoke(
      "export-to-excel",
      deviceType,
      serializableChecks,
      filePath,
      startTime,
      endTime,
    );
  },

  // Show save file dialog
  showSaveDialog: (options) => {
    return ipcRenderer.invoke("show-save-dialog", options);
  },

  hexToBuffer: (hexString) => {
    return Buffer.from(hexString, "hex");
  },

  // Convert binary to hex (for renderer process use)
  binaryToHex: (binaryData) => {
    return Buffer.from(binaryData).toString("hex").toUpperCase();
  },

  // Check for updates (exposed for testing)
  checkForUpdates: () => {
    return ipcRenderer.invoke("check-for-updates");
  },

  // Download update
  downloadUpdate: () => {
    return ipcRenderer.invoke("download-update");
  },

  // Restart app
  restartApp: () => {
    return ipcRenderer.invoke("restart-app");
  },

  // Listen for download progress
  onDownloadProgress: (callback) => {
    ipcRenderer.on("download-progress", (_event, progressObj) => {
      if (progressObj && typeof progressObj.percent === 'number') {
        callback(progressObj.percent);
      }
    });
  },

  // Listen for update downloaded
  onUpdateDownloaded: (callback) => {
    ipcRenderer.on("update-downloaded", (_event, info) => callback(info));
  },

  // Listen for download error
  onDownloadError: (callback) => {
    ipcRenderer.on("download-error", (_event, error) => callback(error));
  },

  // Listen for update available
  onUpdateAvailable: (callback) => {
    ipcRenderer.on("update-available", (_event, info) => callback(info));
  },

  // Get app packaged status
  isPackaged: false,
});

// Helper function: remove all listeners for specified path
function removeAllListeners(path) {
  const port = openPorts.get(path);
  if (port && dataListeners.has(path)) {
    const listeners = dataListeners.get(path);
    listeners.forEach((listener) => {
      port.off("data", listener);
    });
    dataListeners.get(path).length = 0; // Clear array
  }
}
