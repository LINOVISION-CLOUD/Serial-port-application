<template>
  <div class="checks-display">
    <!-- Time range picker and export button -->
    <div class="toolbar" style="margin-bottom: 20px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
      <el-date-picker
        v-model="timeRange"
        type="datetimerange"
        range-separator="to"
        start-placeholder="Start time"
        end-placeholder="End time"
        :default-time="[defaultStartTime, defaultEndTime]"
        @change="onTimeRangeChange"
        style="width: 500px;"
        :clearable="true"
        :disabled="deviceStore.selectedDeviceType === undefined || deviceStore.selectedDeviceType === null"
      />
      <el-button
        type="primary"
        @click="loadHistoryData"
        :loading="loadingHistory"
        :disabled="isButtonsDisabled"
      >
        Load/Refresh
      </el-button>
      <el-button
        type="success"
        @click="showExportDialog"
        :disabled="isButtonsDisabled"
      >
        Export CSV
      </el-button>
    </div>

    <el-row style="width: 100%" :gutter="20">
      <el-col :span="8" v-for="(checkItem, index) in checks" :key="index">
        <div class="check-item">
          <div class="check-info">
            <h6 class="check-name">{{ checkItem.name }}</h6>
            <div class="current-value">
              Current: {{ checkItem.value }}
              <span v-if="checkItem.company">({{ checkItem.company }})</span>
            </div>
          </div>
          <div
            :ref="
              (el) => {
                if (el) {
                  chartRefs[checkItem.check] = el;
                }
              }
            "
            class="chart-container"
            style="width: 100%; height: 200px"
          ></div>
        </div>
      </el-col>
    </el-row>

    <!-- Export dialog -->
    <el-dialog v-model="exportDialogVisible" title="Export Data" width="500px">
      <div style="margin-bottom: 15px;">
        <p style="margin: 0 0 10px 0;">Select items to export:</p>
        <el-checkbox-group v-model="selectedChecksForExport">
          <div v-for="check in checks" :key="check.check" style="margin-bottom: 8px;">
            <el-checkbox :label="check.check">{{ check.name }}</el-checkbox>
          </div>
        </el-checkbox-group>
      </div>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="exportDialogVisible = false">Cancel</el-button>
          <el-button type="primary" @click="confirmExport" :loading="exporting">Export</el-button>
        </span>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, watch, ref, nextTick } from "vue";
import * as echarts from "echarts";
import { useDeviceStore } from "../stores/deviceStore.js";
import moment from "moment-timezone";
import { ElMessage } from "element-plus";

const deviceStore = useDeviceStore();
const checks = computed(() => deviceStore.checks);
const receivedData = computed(() => deviceStore.receivedData);

const chartInstances = ref({});
const chartDataMap = ref({});
const chartRefs = ref({});

// Time range related
const timeRange = ref(null);
const loadingHistory = ref(false);
const defaultStartTime = new Date(new Date().setHours(0, 0, 0, 0));
const defaultEndTime = new Date();

// Data merging related
const allChartData = ref({}); // Stores all data (historical + real-time)

// Export related
const exportDialogVisible = ref(false);
const selectedChecksForExport = ref([]);
const exporting = ref(false);

// Internal time range (used for actual data loading, UI shows empty)
const internalTimeRange = ref(null);

// Button disabled state calculation
const isButtonsDisabled = computed(() => {
  const noDevice = deviceStore.selectedDeviceType === undefined || deviceStore.selectedDeviceType === null;
  const noTimeRange = !timeRange.value || !timeRange.value[0] || !timeRange.value[1];
  const noInternalTimeRange = !internalTimeRange.value || !internalTimeRange.value[0] || !internalTimeRange.value[1];
  return noDevice || (noTimeRange && noInternalTimeRange);
});

// Generate xAxis axisLabel config
const getAxisLabelConfig = (check) => {
  return {
    interval: function (index, value) {
      const data = chartDataMap.value[check] || allChartData.value[check] || [];
      if (data.length <= 5) {
        return true;
      }
      const step = Math.floor(data.length / 5);
      return index % step === 0;
    },
  };
};

// Generate chart option config
const getChartOption = (check, checkDetail) => {
  const data = chartDataMap.value[check] || allChartData.value[check] || [];
  return {
    tooltip: {
      trigger: "item",
      axisPointer: {
        type: "shadow",
      },
      formatter: (params) => {
        const d = params.data;
        if (!d || d.length < 3) return '';
        const time = moment(d[2]).format("YYYY-MM-DD HH:mm:ss");
        return `${time}<br/>Value: ${d[1].toFixed(2)} ${
          checkDetail.company || ""
        }`;
      },
      backgroundColor: "rgba(0, 0, 0, 0.7)",
      textStyle: {
        color: "#fff",
      },
      extraCssText: "box-shadow: 0 0 3px rgba(0, 0, 0, 0.3);",
    },
    calculable: true,
    xAxis: [
      {
        type: "category",
        splitLine: {
          show: false,
        },
        axisTick: {
          show: false,
        },
        axisLabel: getAxisLabelConfig(check),
        textStyle: {
          fontSize: "12",
        },
      },
    ],
    yAxis: {
      type: "value",
      splitLine: {
        show: false,
      },
      axisLine: {
        show: true,
      },
    },
    series: [
      {
        name: checkDetail.name,
        type: checkDetail.type,
        data: data.map((item) => [
          moment(item.x).format("HH:mm:ss"),
          item.y,
          item.x,
        ]),
        itemStyle: { color: "#409EFF" },
        triggerLineEvent: true,
        lineStyle: {
          width: 2,
        },
      },
    ],
  };
};

// Initialize chart function
const initCharts = () => {
  checks.value.forEach((check) => {
    if (!allChartData.value[check.check]) {
      allChartData.value[check.check] = [];
    }
    if (!chartDataMap.value[check.check]) {
      chartDataMap.value[check.check] = [];
    }
    const chartDom = chartRefs.value[check.check];
    if (!chartDom) {
      console.error(`Chart container not found: ${check.check}`);
      return;
    }
    if (!chartInstances.value[check.check]) {
      chartInstances.value[check.check] = echarts.init(chartDom);
    }
    const checkDetail = queryCheck(check.check);
    chartInstances.value[check.check].setOption(
      getChartOption(check.check, checkDetail)
    );
  });
};

// Initialize on onMounted, do not set time range, wait for user to select device
onMounted(() => {
  // Do not set default time, let time picker show empty
  timeRange.value = null;

  if (checks.value.length > 0) {
    nextTick(() => {
      initCharts();
    });
  }
});

function queryCheck(checkKey) {
  if (!checks.value) {
    return {};
  }
  const checkDetail = checks.value.find((item) => checkKey === item.check);
  return checkDetail || {};
}

// Listen for selectedDeviceType changes, load today's data after device changes
watch(
  () => deviceStore.selectedDeviceType,
  async (newType) => {
    // Use === undefined check, because 0 is a valid device index
    if (newType === undefined || newType === null) {
      // No device selected, clear time range
      timeRange.value = null;
      internalTimeRange.value = null;
      return;
    }

    // After selecting device, UI time picker shows empty, but internal time range is set for loading today's data
    const now = new Date();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    internalTimeRange.value = [today, now];
    timeRange.value = null; // UI shows empty

    // Wait a bit for UI to update
    await nextTick();
    // Load today's data using internal time range
    loadHistoryDataWithTimeRange(internalTimeRange.value);
  },
  { immediate: true }
);

// Listen for checks changes, update charts
watch(
  () => checks.value,
  async (newChecks) => {
    if (!newChecks || newChecks.length === 0) return;

    await nextTick();

    newChecks.forEach((check) => {
      if (!allChartData.value[check.check]) {
        allChartData.value[check.check] = [];
      }
      if (!chartDataMap.value[check.check]) {
        chartDataMap.value[check.check] = [];
      }
    });

    initCharts();
  },
  { immediate: true }
);

// Listen for receivedData changes (real-time data update) - append to existing data
watch(
  () => receivedData.value,
  async (newData) => {
    console.log("Received new data:", newData);
    if (!newData || !newData.length) return;

    // Store chart keys to update
    const chartsToUpdate = new Set();

    // Process new data - append instead of clearing
    newData.forEach((dataPoint) => {
      const checkKey = dataPoint.check;
      if (!allChartData.value[checkKey]) {
        allChartData.value[checkKey] = [];
      }

      if (!dataPoint.time || dataPoint.value === undefined) return;

      const pushData = {
        x: new Date(dataPoint.time).getTime(),
        y: dataPoint.value,
      };

      // Check if data for this timestamp already exists to avoid duplicates
      const existingIndex = allChartData.value[checkKey].findIndex(
        item => Math.abs(item.x - pushData.x) < 1000 // Data within 1 second is considered the same
      );

      if (existingIndex === -1) {
        allChartData.value[checkKey].push(pushData);
        // Sort to maintain time order
        allChartData.value[checkKey].sort((a, b) => a.x - b.x);
      }

      // Sync to chartDataMap
      chartDataMap.value[checkKey] = [...allChartData.value[checkKey]];

      chartsToUpdate.add(checkKey);
    });

    // Update charts
    await nextTick();
    chartsToUpdate.forEach((checkKey) => {
      const checkDetail = queryCheck(checkKey);
      if (chartInstances.value[checkKey]) {
        chartInstances.value[checkKey].setOption(
          getChartOption(checkKey, checkDetail)
        );
      }
    });
  },
  { deep: true }
);

// Load historical data (does not interrupt real-time data) - use UI time range or internal time range
const loadHistoryData = async () => {
  // Determine which time range to use
  const effectiveTimeRange = timeRange.value || internalTimeRange.value;

  if (!effectiveTimeRange || !effectiveTimeRange[0] || !effectiveTimeRange[1]) {
    ElMessage.warning("Please select time range");
    return;
  }

  loadingHistory.value = true;
  try {
    const startTime = effectiveTimeRange[0].getTime();
    const endTime = effectiveTimeRange[1].getTime();

    await loadAndProcessData(startTime, endTime);
  } catch (error) {
    console.error("Failed to load data:", error);
    ElMessage.error("Failed to load data: " + error.message);
  } finally {
    loadingHistory.value = false;
  }
};

// Load data using internal time range (used when UI time range is empty)
const loadHistoryDataWithTimeRange = async (timeRangeValue) => {
  if (!timeRangeValue || !timeRangeValue[0] || !timeRangeValue[1]) {
    return;
  }

  loadingHistory.value = true;
  try {
    const startTime = timeRangeValue[0].getTime();
    const endTime = timeRangeValue[1].getTime();

    await loadAndProcessData(startTime, endTime);
  } catch (error) {
    console.error("Failed to load data:", error);
    ElMessage.error("Failed to load data: " + error.message);
  } finally {
    loadingHistory.value = false;
  }
};

// Common function for loading and processing data
const loadAndProcessData = async (startTime, endTime) => {
  // Check if time range includes future time, adjust to current time if so
  const now = Date.now();
  if (endTime > now) {
    if (timeRange.value && timeRange.value[1]) {
      timeRange.value[1] = new Date(now);
    }
  }

  const result = await deviceStore.loadHistoryData(startTime, endTime);

  if (result.success) {
    ElMessage.success(`Loaded ${result.data.length} records`);

    // Update all chart data (historical data)
    allChartData.value = {};
    checks.value.forEach((check) => {
      allChartData.value[check.check] = [];
    });

    // Fill historical data
    result.data.forEach(item => {
      if (item.checks) {
        item.checks.forEach(check => {
          if (allChartData.value[check.check]) {
            allChartData.value[check.check].push({
              x: new Date(item.timestamp).getTime(),
              y: check.value,
            });
          }
        });
      }
    });

    // Sort
    checks.value.forEach((check) => {
      if (allChartData.value[check.check]) {
        allChartData.value[check.check].sort((a, b) => a.x - b.x);
      }
    });

    // Sync to chartDataMap
    checks.value.forEach((check) => {
      chartDataMap.value[check.check] = [...(allChartData.value[check.check] || [])];
    });

    // Update charts
    await nextTick();
    checks.value.forEach((check) => {
      const checkDetail = queryCheck(check.check);
      if (chartInstances.value[check.check]) {
        chartInstances.value[check.check].setOption(
          getChartOption(check.check, checkDetail)
        );
      }
    });
  } else {
    ElMessage.info("No data available for this time period");
  }
};

// Time range change
const onTimeRangeChange = (value) => {
  console.log("Time range changed:", value);
  // Load data when time changes
  if (value && value[0] && value[1]) {
    loadHistoryData();
  } else {
    // User cleared time picker, clear internal time range
    internalTimeRange.value = null;
  }
};

// Show export dialog
const showExportDialog = () => {
  selectedChecksForExport.value = checks.value.map(c => c.check);
  exportDialogVisible.value = true;
};

// Confirm export
const confirmExport = async () => {
  if (selectedChecksForExport.value.length === 0) {
    ElMessage.warning("Please select at least one item");
    return;
  }

  exporting.value = true;
  try {
    // Set default filename - use UI time range or internal time range
    const device = deviceStore.deviceTypes[deviceStore.selectedDeviceType];
    const deviceName = device ? device.name.replace(/[\/\\:*?"<>|]/g, '_') : 'device';

    // Determine which time range to use
    const exportTimeRange = timeRange.value || internalTimeRange.value;
    if (!exportTimeRange || !exportTimeRange[0] || !exportTimeRange[1]) {
      ElMessage.warning("Please select time range");
      exporting.value = false;
      return;
    }

    const startTime = moment(exportTimeRange[0]).format('YYYYMMDD');
    const endTime = moment(exportTimeRange[1]).format('MMDD');
    const defaultFileName = `${deviceName}_${startTime}-${endTime}.csv`;

    // Show save dialog
    const result = await window.electronAPI.showSaveDialog({
      defaultPath: defaultFileName,
      filters: [
        { name: 'CSV Files', extensions: ['csv'] }
      ],
    });

    console.log('Save dialog result:', result);

    if (result.canceled || !result.filePath) {
      exporting.value = false;
      return;
    }

    // Get selected check details
    const selectedChecks = checks.value.filter(c =>
      selectedChecksForExport.value.includes(c.check)
    );

    // Export using current chart data
    const exportResult = await deviceStore.exportHistoryDataWithChartData(
      selectedChecks,
      result.filePath,
      exportTimeRange[0].getTime(),
      exportTimeRange[1].getTime()
    );

    console.log('Export result:', exportResult);

    if (exportResult.success) {
      ElMessage.success("Export successful");
      exportDialogVisible.value = false;
    } else {
      ElMessage.error("Export failed: " + (exportResult.error || "Unknown error"));
    }
  } catch (error) {
    console.error("Export failed:", error);
    ElMessage.error("Export failed: " + error.message);
  } finally {
    exporting.value = false;
  }
};
</script>

<style scoped>
.checks-display {
  padding: 20px;
}

.check-item {
  margin-bottom: 10px;
}

.check-info {
  width: 300px;
}

.check-name {
  margin-bottom: 5px;
  font-size: 1em;
  color: #333;
}

.current-value {
  font-size: 0.725em;
  color: #666;
}

.chart-container {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}

.toolbar {
  flex-wrap: wrap;
}
</style>
