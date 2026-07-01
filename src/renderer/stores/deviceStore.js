import { defineStore } from "pinia";
import { deviceList } from "../deviceList/index.js";

export const useDeviceStore = defineStore("device", {
  state: () => ({
    deviceTypes: deviceList,
    selectedDeviceType: undefined,
    slaveAddress: 1,
    baudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: "none",
    receivedData: [],
    checks: [],
    operates: [],
    portPath: "",
    sendInterval: null,
    isSendingConfig: false,
    isDiscovering: false,
    discoveredSlaveAddress: null,
    discoveryIndex: 1,
    currentResolveFn: null,
    slaveAddressStatus: false,
    configStatus: false,
    // Conflict control state
    isSendingManual: false, // Manual operation lock (config/slave address)
    commandQueue: [], // Manual command queue
    manualCommandTimeout: 1000, // Manual command timeout (ms)
    // Historical data related state
    historyData: [], // Loaded historical data
    selectedTimeRange: [], // User selected time range [start, end]
    isHistoryMode: false, // Whether in historical data mode
    historyDataBuffer: [], // Real-time data buffer (for batch save)
    historySaveTimer: null, // Batch save timer
  }),
  actions: {
    // Device type selection
    setSelectedDeviceType(index) {
      this.selectedDeviceType = index;
      const device = this.deviceTypes[index];
      this.slaveAddress = device.defaultSlaveAddress;
      this.checks = [...device.defaultChecks];
      this.operates = [...(device.defaultOperates || [])];
      this.baudRate = device.defaultBaudRate;
      this.dataBits = device.defaultDataBits;
      this.stopBits = device.defaultStopBits;
      this.parity = device.defaultParity;
    },
    setPort(path) {
      this.portPath = path;
    },
    async openSerialPort() {
      if (!this.portPath) return;
      try {
        await window.electronAPI.createSerialPort(this.portPath, {
          baudRate: this.baudRate,
          dataBits: this.dataBits,
          stopBits: this.stopBits,
          parity: this.parity,
        });
        // Use 200ms idle timeout to accommodate large frames (e.g. WS8: 158 bytes @ 9600 baud ≈ 165ms)
        window.electronAPI.onData(
          this.portPath,
          (data) => this.handleReceivedData(data),
          { timeout: 200 },
        );
      } catch (error) {
        console.error("Failed to open serial port:", error);
        throw error;
      }
    },
    stopOperation() {
      this.resetInterval(); // Clear send interval
      this.closeSerialPort(); // Close serial port
      this.resolveFn = null;
      // Clear historical data save timer
      if (this.historySaveTimer) {
        clearTimeout(this.historySaveTimer);
        this.historySaveTimer = null;
      }
    },
    async closeSerialPort() {
      if (!this.portPath) return;
      try {
        await window.electronAPI.closeSerialPort(this.portPath);
        console.log("close");
        // this.portPath = "";
      } catch (error) {
        console.error("fail:", error);
      }
    },
    // Send manual command general handler
    async sendManualCommand(executeFn) {
      console.log(executeFn, "executeFn");
      return new Promise((resolve, reject) => {
        this.commandQueue.push({ executeFn, resolve, reject });
        if (!this.isSendingManual && this.commandQueue.length === 1) {
          this.executeNextManualCommand();
        }
      });
    },

    // Execute manual command from queue
    async executeNextManualCommand() {
      const currentCmd = this.commandQueue[0];
      if (!currentCmd || this.isSendingManual) return;
      const { executeFn, resolve, reject } = currentCmd;
      const device = this.deviceTypes[this.selectedDeviceType];
      try {
        this.isSendingManual = true;
        this.resetInterval(); // Pause auto reading

        // Get command config (includes resolveFn)
        const { cmd, resolveFn, timeout } = executeFn();
        this.currentResolveFn = resolveFn;

        await window.electronAPI.sendData(
          this.portPath,
          window.electronAPI.hexToBuffer(cmd),
        );

        // Set timeout (use device-defined timeout or default)
        const timer = setTimeout(() => {
          this.currentResolveFn = null;
          this.isSendingManual = false;
          this.commandQueue.shift();
          reject(
            new Error(
              `Operation timed out (${timeout || this.manualCommandTimeout}ms)`,
            ),
          );
          this.executeNextManualCommand(); // Process next queued command
          this.resumeAutoReading(); // Resume auto reading
        }, timeout || this.manualCommandTimeout);

        // Wait for data processing (triggered by handleReceivedData)
        const onDataHandler = (data) => {
          clearTimeout(timer);
          const result = this.currentResolveFn(this.binaryToHex(data));
          this.currentResolveFn = null;
          this.isSendingManual = false;
          this.commandQueue.shift();
          resolve(result);
          this.executeNextManualCommand(); // Process next queued command
          this.resumeAutoReading(); // Resume auto reading
        };

        window.electronAPI.onData(this.portPath, onDataHandler);
      } catch (error) {
        this.isSendingManual = false;
        this.commandQueue.shift();
        reject(error);
        this.resumeAutoReading(); // Resume auto reading
      }
    },

    // Send slave address command (keep original function call style)
    async sendSlaveAddressCommand(newAddr) {
      if (!this.portPath) return;
      const device = this.deviceTypes[this.selectedDeviceType];
      return this.sendManualCommand(() =>
        device.slaveAddressFunction(this.slaveAddress, newAddr),
      );
    },

    // Send config command
    async sendConfigCommand(detail) {
      if (!this.portPath) return;
      const device = this.deviceTypes[this.selectedDeviceType];
      return this.sendManualCommand(() => device.configFunction(detail));
    },

    // Auto read
    async sendReadCommand() {
      this.loopSend();
      if (!this.sendInterval) {
        if (this.isSendingManual || !this.portPath) return;
        this.sendInterval = setInterval(() => this.loopSend(), 10000);
      }
    },

    // Resume auto reading
    resumeAutoReading() {
      // Check if there are manual commands executing
      if (!this.isSendingManual && this.commandQueue.length === 0) {
        // Only resume auto reading when no manual commands are executing
        // Call loopSend() directly instead of sendReadCommand() to avoid creating duplicate timers
        if (!this.sendInterval && this.portPath) {
          window.electronAPI.onData(this.portPath, (data) =>
            this.handleReceivedData(data),
          );
          this.loopSend();
          this.sendInterval = setInterval(() => this.loopSend(), 10000);
        }
      }
    },

    // Auto read loop
    async loopSend() {
      if (this.isSendingManual || !this.portPath) return;
      const device = this.deviceTypes[this.selectedDeviceType];
      const { cmd, resolveFn } = device.readFunction(this.slaveAddress);
      const commands = Array.isArray(cmd) ? cmd : cmd.split(",");
      for (const singleCmd of commands) {
        if (this.isSendingManual) break;
        this.currentResolveFn = resolveFn; // Set auto read resolve function
        try {
          await window.electronAPI.sendData(
            this.portPath,
            window.electronAPI.hexToBuffer(singleCmd),
          );
          await new Promise((resolve) => setTimeout(resolve, 500));
        } catch (error) {
          this.stopOperation();
          throw error;
        }
      }
    },

    // Data reception handling + historical data save
    handleReceivedData(data) {
      console.log("Received data:", this.binaryToHex(data));
      console.log("currentResolveFn:", this.currentResolveFn);
      if (!this.currentResolveFn) {
        console.log("No resolve function, skipping data handling");
        return;
      } // Ignore if no resolve function

      const result = this.currentResolveFn(this.binaryToHex(data));
      console.log("Resolve result:", result);
      if (result?.type === "read") {
        if (this.isDiscovering) {
          this.discoveredSlaveAddress = this.slaveAddress;
          console.log(`Device found at address: ${this.slaveAddress}`);
        }
        // Handle auto read result
        if (result.data.checks) {
          this.checks = this.checks.map((check) => {
            const matched = result.data.checks.find(
              (c) => c.check === check.check,
            );
            return matched ? { ...check, value: matched.value } : check;
          });
          this.receivedData.push(...result.data.checks);

          // Always save to historical data buffer when receiving data
          const historyItem = {
            timestamp: Date.now(),
            checks: result.data.checks.map((c) => ({
              check: c.check,
              value: c.value,
              time: c.time instanceof Date ? c.time.toISOString() : c.time,
            })),
          };
          this.historyDataBuffer.push(historyItem);
          console.log("History buffer length:", this.historyDataBuffer.length);

          // Save each record immediately
          const device = this.deviceTypes[this.selectedDeviceType];
          const deviceTypeName = device.name;

          // Ensure data is plain JSON object (no Date instances)
          const plainItem = {
            timestamp: typeof historyItem.timestamp === 'number' ? historyItem.timestamp : Date.now(),
            checks: historyItem.checks.map((c) => ({
              check: c.check,
              value: c.value,
              time: typeof c.time === 'string' ? c.time : new Date().toISOString(),
            })),
          };
          console.log("Saving history data immediately:", plainItem);
          window.electronAPI.saveHistoryData(deviceTypeName, plainItem);
        } else {
          console.log("No checks data in result");
        }
        if (result.data.operates) {
          this.operates = this.operates.map((operates) => {
            return operates.map((operate) => {
              const value =
                result.data.operates[operate.check] != undefined
                  ? result.data.operates[operate.check]
                  : operate.value;
              return { ...operate, value };
            });
          });
        }
      } else if (result?.type === "slave") {
        // Handle slave address modification response
        this.slaveAddressStatus = result.data;
      } else if (result?.type === "config") {
        // Handle config modification response
        this.configStatus = result.data;
      } else {
        console.log("Unknown result type or null:", result);
      }

      this.currentResolveFn = null; // Reset resolve function
    },

    // Batch save historical data to file
    flushHistoryData() {
      if (this.historyDataBuffer.length === 0) return;

      if (
        this.selectedDeviceType === undefined ||
        this.selectedDeviceType === null
      ) {
        console.error("Failed to save history data: No device type selected");
        this.historyDataBuffer = [];
        return;
      }

      const device = this.deviceTypes[this.selectedDeviceType];
      const deviceTypeName = device.name;

      console.log(
        "Batch saving history data:",
        deviceTypeName,
        "Records:",
        this.historyDataBuffer.length,
      );

      // Batch save data
      this.historyDataBuffer.forEach((item) => {
        // Ensure data is plain JSON object (no Date instances)
        const plainItem = {
          timestamp:
            typeof item.timestamp === "number" ? item.timestamp : Date.now(),
          checks: item.checks.map((c) => ({
            check: c.check,
            value: c.value,
            time:
              typeof c.time === "string" ? c.time : new Date().toISOString(),
          })),
        };
        window.electronAPI.saveHistoryData(deviceTypeName, plainItem);
      });

      this.historyDataBuffer = [];
      if (this.historySaveTimer) {
        clearTimeout(this.historySaveTimer);
        this.historySaveTimer = null;
      }
    },

    resetInterval() {
      if (this.sendInterval) {
        clearInterval(this.sendInterval);
        this.sendInterval = null;
      }
      // Clear historical data save timer
      if (this.historySaveTimer) {
        clearTimeout(this.historySaveTimer);
        this.historySaveTimer = null;
      }
    },

    // Load historical data
    async loadHistoryData(startTime, endTime) {
      const device = this.deviceTypes[this.selectedDeviceType];
      const deviceTypeName = device.name;

      try {
        const data = await window.electronAPI.getHistoryData(
          deviceTypeName,
          startTime,
          endTime,
        );

        this.historyData = data;
        this.selectedTimeRange = [startTime, endTime];
        // this.isHistoryMode = true;

        // Update chart data
        this.updateChecksFromHistory(data);

        return { success: true, data };
      } catch (error) {
        console.error("Failed to load history data:", error);
        return { success: false, error: error.message };
      }
    },

    // Update checks from historical data
    updateChecksFromHistory(historyData) {
      if (!historyData || historyData.length === 0) return;

      // Get the latest data entry
      const latestData = historyData[historyData.length - 1];
      if (latestData.checks) {
        this.checks = this.checks.map((check) => {
          const matched = latestData.checks.find(
            (c) => c.check === check.check,
          );
          return matched ? { ...check, value: matched.value } : check;
        });

        // Clear and add historical data to receivedData
        this.receivedData = [...latestData.checks];
      }
    },

    // Switch back to realtime mode
    switchToRealtimeMode() {
      this.isHistoryMode = false;
      this.historyData = [];
      this.selectedTimeRange = [];
      this.receivedData = [];
    },

    // Export historical data to Excel
    async exportHistoryData(checks, filePath) {
      try {
        const device = this.deviceTypes[this.selectedDeviceType];
        const deviceTypeName = device.name;

        // Get historical data (use loaded time range)
        const [startTime, endTime] = this.selectedTimeRange;
        const historyData = await window.electronAPI.getHistoryData(
          deviceTypeName,
          startTime,
          endTime,
        );

        if (historyData.length === 0) {
          return { success: false, error: "No data to export" };
        }

        // Export Excel
        await window.electronAPI.exportToExcel(historyData, checks, filePath);

        return { success: true };
      } catch (error) {
        console.error("Failed to export Excel:", error);
        return { success: false, error: error.message };
      }
    },

    // Export using chart data (for exporting currently displayed history + realtime data)
    async exportHistoryDataWithChartData(checks, filePath, startTime, endTime) {
      try {
        const device = this.deviceTypes[this.selectedDeviceType];
        const deviceTypeName = device.name;

        console.log("Starting export:", deviceTypeName, startTime, endTime);

        // Only transfer serializable data
        const serializableChecks = checks.map((c) => ({
          check: c.check,
          name: c.name,
        }));

        // Export CSV (main process will read history data automatically)
        const result = await window.electronAPI.exportToExcel(
          deviceTypeName,
          serializableChecks,
          filePath,
          startTime,
          endTime,
        );

        console.log("Export result:", result);

        return { success: true };
      } catch (error) {
        console.error("Failed to export:", error);
        return { success: false, error: error.message };
      }
    },

    async discoverDevices() {
      this.isDiscovering = true;
      this.discoveredSlaveAddress = null;
      this.discoveryIndex = 1; // Reset discovery index
      const device = this.deviceTypes[this.selectedDeviceType];

      try {
        // Open serial port
        await this.openSerialPort();

        for (let i = this.discoveryIndex; i <= 255; i++) {
          this.slaveAddress = i;
          console.log(`Trying slave address: ${i}`);

          const { cmd, resolveFn, timeout } = device.readFunction(
            this.slaveAddress,
          );
          const command = Array.isArray(cmd) ? cmd : cmd.split(",");
          this.currentResolveFn = resolveFn;

          // Send command with timeout (relies on preload sendData timeout)
          await window.electronAPI.sendData(
            this.portPath,
            window.electronAPI.hexToBuffer(command[0]),
          );
          // Wait for response (max 2 seconds, controlled by preload sendData)
          // If timeout, sendData throws error and enters catch
          // Simulate short wait for response (actually triggered by onData discoveredSlaveAddress)
          await new Promise((resolve) => setTimeout(resolve, 200));
          if (this.discoveredSlaveAddress !== null) {
            return { success: true, address: this.discoveredSlaveAddress };
          }
        }
        return { success: false, error: "No valid slave address found" };
      } catch (error) {
        // Capture timeout or other errors
        this.isDiscovering = false;
        console.error("Timeout or error in finding slave address:", error);
        // Stop operation and close serial port
        await this.closeSerialPort();
        throw new Error(error.message); // Pass to frontend
      } finally {
        this.isDiscovering = false;
      }
    },
    binaryToHex(binaryData) {
      return window.electronAPI.binaryToHex(binaryData);
    },
    resetDiscovery() {
      this.discoveredSlaveAddress = null;
      this.discoveryIndex = 1; // Reset discovery index
      this.stopOperation();
    },
  },
});
