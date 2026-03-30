import { app } from "electron";
import fs from "fs";
import path from "path";

// Historical data root directory
const historyDir = path.join(app.getPath("userData"), "history-data");

// Ensure device directory exists
function ensureDir(deviceType) {
  const dir = path.join(historyDir, deviceType);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Get month key (YYYY-MM)
function getMonthKey() {
  return new Date().toISOString().slice(0, 7);
}

// Save historical data (batch append)
export function saveHistoryData(deviceType, data) {
  try {
    console.log("Saving history data:", deviceType, data);
    const dir = ensureDir(deviceType);
    const month = getMonthKey();
    const filePath = path.join(dir, `${month}.json`);

    console.log("Save path:", filePath);

    // Read existing data
    let existing = [];
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, "utf-8");
      if (content.trim()) {
        existing = JSON.parse(content);
      }
    }

    console.log("Existing records:", existing.length);

    // Append new data
    existing.push(data);

    console.log("Records after save:", existing.length);

    // Write back to file
    fs.writeFileSync(filePath, JSON.stringify(existing, null, 2), "utf-8");
    console.log("Save successful");
  } catch (error) {
    console.error("Failed to save history data:", error);
  }
}

// Read historical data for specified time period
export function getHistoryData(deviceType, startTime, endTime) {
  try {
    console.log(
      "Reading history data:",
      deviceType,
      new Date(startTime),
      new Date(endTime),
    );
    const dir = path.join(historyDir, deviceType);
    if (!fs.existsSync(dir)) {
      console.log("Directory does not exist:", dir);
      return [];
    }

    console.log("Directory exists:", dir);

    const startDate = new Date(startTime);
    const endDate = new Date(endTime);

    // Calculate month range to read
    const startMonth = startDate.toISOString().slice(0, 7);
    const endMonth = endDate.toISOString().slice(0, 7);

    console.log("Month range:", startMonth, "-", endMonth);

    const allData = [];

    // Get all JSON files in directory
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
    console.log("Files found:", files);

    for (const file of files) {
      const monthKey = file.replace(".json", "");
      // Only read month files within time range
      if (monthKey >= startMonth && monthKey <= endMonth) {
        const filePath = path.join(dir, file);
        const content = fs.readFileSync(filePath, "utf-8");
        if (content.trim()) {
          const monthData = JSON.parse(content);
          console.log(`Records in file ${file}:`, monthData.length);
          // Filter data within exact time range
          const filtered = monthData.filter((item) => {
            const itemTime = new Date(item.timestamp);
            return itemTime >= startDate && itemTime <= endDate;
          });
          console.log(`Records after filter:`, filtered.length);
          allData.push(...filtered);
        }
      }
    }

    // Sort by timestamp
    allData.sort((a, b) => a.timestamp - b.timestamp);

    console.log("Total records:", allData.length);

    return allData;
  } catch (error) {
    console.error("Failed to read history data:", error);
    return [];
  }
}

// Export Excel (multi-column format: timestamp + check columns)
// Using dynamic import to avoid build issues
export async function exportToExcel(
  deviceType,
  checks,
  filePath,
  startTime,
  endTime,
) {
  try {
    console.log("Exporting Excel:", deviceType, startTime, endTime);

    // Read data from history data files first
    const historyData = getHistoryData(deviceType, startTime, endTime);

    if (!historyData || historyData.length === 0) {
      throw new Error("No data to export");
    }

    console.log("Records to export:", historyData.length);

    // Build CSV content
    const checkKeys = checks.map((c) => c.check);
    const checkNames = checks.map((c) => c.name);

    console.log("Check keys:", checkKeys);
    console.log("Check names:", checkNames);

    // CSV header
    let csv = "Timestamp," + checkNames.join(",") + "\n";

    console.log("CSV header:", csv.trim());

    // CSV data rows
    for (const item of historyData) {
      const checksObj = {};
      item.checks.forEach((c) => {
        checksObj[c.check] = c.value;
      });

      const timestamp = new Date(item.timestamp).toISOString();
      const values = checkKeys.map((key) => {
        const val = checksObj[key] !== undefined ? checksObj[key] : "";
        // Handle special characters
        return typeof val === "string" && val.includes(",") ? `"${val}"` : val;
      });

      const row = `${timestamp},${values.join(",")}`;
      console.log("Data row:", row);
      csv += row + "\n";
    }

    // Write CSV file
    fs.writeFileSync(filePath, csv, "utf-8");

    console.log("Export successful:", filePath);

    return true;
  } catch (error) {
    console.error("Failed to export file:", error);
    throw error;
  }
}

// Get device type list (those with history data)
export function getAvailableDeviceTypes() {
  try {
    if (!fs.existsSync(historyDir)) {
      return [];
    }
    return fs.readdirSync(historyDir).filter((item) => {
      const itemPath = path.join(historyDir, item);
      return fs.statSync(itemPath).isDirectory();
    });
  } catch (error) {
    console.error("Failed to get device type list:", error);
    return [];
  }
}
