<template>
  <div id="app">
    <!-- Device configuration module -->
    <device-config></device-config>

    <!-- Display module -->
    <checks-display></checks-display>

    <!-- Update dialog -->
    <el-dialog
      v-model="updateDialogVisible"
      title=""
      width="500px"
      :close-on-click-modal="false"
      :show-close="!downloading"
      class="update-dialog"
    >
      <div class="update-content">
        <!-- Icon -->
        <div class="update-icon-wrapper">
          <div class="update-icon">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM12 20C7.59 20 4 16.41 4 12C4 7.59 7.59 4 12 4C16.41 4 20 7.59 20 12C20 16.41 16.41 20 12 20Z"
                fill="#39db96"
              />
              <path
                d="M12 7V12L15 14.5"
                stroke="#39db96"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </div>
          <div class="icon-ring"></div>
          <div class="icon-ring ring2"></div>
        </div>

        <!-- Title -->
        <h2 class="update-title">New Version Available!</h2>

        <!-- Version info -->
        <div class="version-card">
          <div class="version-row">
            <span class="version-label">New Version</span>
            <span class="version-value new">{{
              updateInfo?.version || "Latest"
            }}</span>
          </div>
          <div class="version-row">
            <span class="version-label">Current</span>
            <span class="version-value current">{{ currentVersion }}</span>
          </div>
        </div>

        <!-- Download button -->
        <el-button
          v-if="!downloading && !downloadComplete"
          class="download-btn"
          @click="downloadUpdate"
          size="large"
        >
          <span class="btn-text">Download Now</span>
        </el-button>

        <!-- Progress section -->
        <div v-if="downloading || downloadComplete" class="progress-section">
          <div class="progress-wrapper">
            <div class="progress-track">
              <div
                class="progress-fill"
                :style="{ width: downloadProgress + '%' }"
              ></div>
            </div>
            <span class="progress-percentage">{{ downloadProgress }}%</span>
          </div>
          <p class="progress-text" :class="{ success: downloadComplete }">
            <span class="status-icon" v-if="downloadComplete">✓</span>
            <span v-if="downloadComplete"
              >Download complete! Restarting...</span
            >
            <span v-else>Downloading update...</span>
          </p>
        </div>
      </div>

      <template #footer>
        <span class="dialog-footer">
          <el-button
            v-if="!downloading && !downloadComplete"
            @click="updateDialogVisible = false"
            class="later-btn"
          >
            Maybe Later
          </el-button>
        </span>
      </template>
    </el-dialog>

    <!-- Update button with red dot indicator (bottom right) -->
    <div class="update-float-btn">
      <!-- Red dot indicator -->
      <div class="red-dot-wrapper" v-if="hasUpdate && !updateDialogVisible">
        <div class="red-dot"></div>
      </div>

      <el-button
        type="primary"
        @click="checkForUpdates"
        :loading="checking"
        size="small"
        class="check-btn"
      >
        {{ checking ? "Checking..." : "Check Update" }}
      </el-button>

      <!-- Mini progress bar -->
      <div v-if="downloading" class="mini-progress-wrapper">
        <div class="mini-progress-track">
          <div
            class="mini-progress-fill"
            :style="{ width: downloadProgress + '%' }"
          ></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import DeviceConfig from "./components/deviceConfig.vue";
import ChecksDisplay from "./components/checkDisplay.vue";
import { ref, onMounted } from "vue";
import { ElMessage } from "element-plus";

const checking = ref(false);
const downloading = ref(false);
const downloadComplete = ref(false);
const downloadProgress = ref(0);
const downloadStatus = ref(null);
const hasUpdate = ref(false);
const updateDialogVisible = ref(false);
const updateInfo = ref(null);
const currentVersion = ref("1.0.6");

const checkForUpdates = async () => {
  checking.value = true;
  hasUpdate.value = false;
  downloadStatus.value = null;
  downloadComplete.value = false;

  try {
    const result = await window.electronAPI?.checkForUpdates?.();
    console.log("Update check result:", result);
    if (
      result?.success &&
      result?.info &&
      result.info.version != currentVersion.value
    ) {
      updateInfo.value = result.info;
      hasUpdate.value = true;
      updateDialogVisible.value = true;
      ElMessage.info(`Update available: ${result.info.version}`);
    } else {
      // ElMessage.success("You are using the latest version");
    }
  } catch (error) {
    console.error("Check update error:", error);
    ElMessage.error(
      "Check update failed: " + (error?.message || "Unknown error"),
    );
  } finally {
    checking.value = false;
  }
};

const downloadUpdate = async () => {
  downloading.value = true;
  downloadProgress.value = 0;
  downloadStatus.value = null;
  downloadComplete.value = false;

  try {
    await window.electronAPI?.downloadUpdate?.();
  } catch (error) {
    console.error("Download error:", error);
    ElMessage.error("Download failed: " + (error?.message || "Unknown error"));
    downloading.value = false;
  }
};

// Listen for update events from main process
onMounted(() => {
  // Auto check for updates on app start
  setTimeout(() => {
    checkForUpdates();
  }, 1000);

  // Listen for download progress
  window.electronAPI?.onDownloadProgress?.((percent) => {
    console.log("Download progress:", percent);
    downloadProgress.value = Math.round(percent);
  });

  // Listen for update downloaded
  window.electronAPI?.onUpdateDownloaded?.((info) => {
    console.log("Update downloaded:", info);
    downloading.value = false;
    downloadStatus.value = "success";
    downloadComplete.value = true;
    ElMessage.success("Update downloaded! Restarting...");

    // Auto restart after 1.5 seconds
    setTimeout(() => {
      window.electronAPI?.restartApp?.();
    }, 1500);
  });

  // Listen for download error
  window.electronAPI?.onDownloadError?.((error) => {
    console.log("Download error:", error);
    downloading.value = false;
    downloadStatus.value = "exception";
    ElMessage.error("Download error: " + error);
  });
});
</script>

<style scoped>
/* ===== Update Dialog Styles ===== */
.update-dialog :deep(.el-dialog) {
  border-radius: 24px;
  overflow: hidden;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
}

.update-dialog :deep(.el-dialog__header) {
  padding: 0;
  border-bottom: none;
  background: linear-gradient(135deg, #39db96 0%, #2ec486 100%);
  height: 8px;
}

.update-dialog :deep(.el-dialog__body) {
  padding: 35px 30px;
}

.update-dialog :deep(.el-dialog__footer) {
  padding: 0 30px 25px;
  border-top: 1px solid #f0f0f0;
}

.update-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

/* ===== Icon with Ripple Effect ===== */
.update-icon-wrapper {
  position: relative;
  width: 90px;
  height: 90px;
  margin-bottom: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.update-icon {
  width: 70px;
  height: 70px;
  background: #fff;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 25px rgba(57, 219, 150, 0.3);
  z-index: 2;
}

.update-icon svg {
  width: 40px;
  height: 40px;
}

.icon-ring {
  position: absolute;
  width: 70px;
  height: 70px;
  border-radius: 50%;
  border: 2px solid #39db96;
  animation: ripple 2s ease-out infinite;
  z-index: 1;
}

.icon-ring.ring2 {
  animation-delay: 1s;
}

@keyframes ripple {
  0% {
    transform: scale(1);
    opacity: 1;
  }
  100% {
    transform: scale(1.6);
    opacity: 0;
  }
}

/* ===== Title ===== */
.update-title {
  font-size: 22px;
  font-weight: 700;
  color: #333;
  margin: 0 0 20px 0;
  letter-spacing: -0.3px;
}

/* ===== Version Card ===== */
.version-card {
  width: 80%;
  background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
  border-radius: 16px;
  padding: 18px 24px;
  margin-bottom: 25px;
  box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.05);
}

.version-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
}

.version-row:first-child {
  border-bottom: 1px solid #dee2e6;
}

.version-label {
  font-size: 13px;
  color: #6c757d;
  font-weight: 500;
}

.version-value {
  font-size: 18px;
  font-weight: 700;
}

.version-value.new {
  color: #39db96;
}

.version-value.current {
  color: #adb5bd;
}

.arrow {
  font-size: 16px;
  color: #dee2e6;
}

/* ===== Download Button ===== */
.download-btn {
  width: 200px;
  height: 48px;
  font-size: 16px;
  font-weight: 600;
  border-radius: 24px;
  background: linear-gradient(135deg, #39db96 0%, #2ec486 100%) !important;
  border: none !important;
  box-shadow: 0 8px 20px rgba(57, 219, 150, 0.35);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.download-btn:hover {
  transform: translateY(-3px);
  box-shadow: 0 12px 28px rgba(57, 219, 150, 0.45);
}

.download-btn:active {
  transform: translateY(-1px);
}

/* ===== Progress Section ===== */
.progress-section {
  width: 80%;
  padding: 15px 10px;
}

.progress-wrapper {
  display: flex;
  align-items: center;
}

.progress-track {
  flex: 1;
  height: 12px;
  background: #e9ecef;
  border-radius: 6px;
  overflow: hidden;
  box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.08);
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #39db96 0%, #2ec486 100%);
  border-radius: 6px;
  transition: width 0.3s ease;
  box-shadow: 0 0 10px rgba(57, 219, 150, 0.3);
}

.progress-percentage {
  font-size: 18px;
  font-weight: 700;
  color: #39db96;
  min-width: 50px;
  text-align: right;
}

.progress-text {
  margin-top: 14px;
  font-size: 14px;
  color: #6c757d;
  transition: all 0.3s ease;
}

.progress-text.success {
  color: #39db96;
  font-weight: 600;
}

.status-icon {
  display: inline-block;
  margin-right: 6px;
  font-weight: 700;
}

/* ===== Later Button ===== */
.later-btn {
  color: #adb5bd;
  border: none;
  font-size: 14px;
  font-weight: 500;
  padding: 8px 20px;
  border-radius: 20px;
  transition: all 0.3s ease;
}

.later-btn:hover {
  color: #6c757d;
  background: #f8f9fa !important;
}

/* ===== Float Button (bottom right) ===== */
.update-float-btn {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
}

/* Red Dot */
.red-dot-wrapper {
  position: absolute;
  top: -3px;
  right: -3px;
  z-index: 10;
}

.red-dot {
  width: 8px;
  height: 8px;
  background: linear-gradient(135deg, #ff4757 0%, #ff3838 100%);
  border-radius: 50%;
  box-shadow:
    0 0 0 2px #fff,
    0 4px 10px rgba(255, 71, 87, 0.4);
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%,
  100% {
    transform: scale(1);
    opacity: 1;
  }
  50% {
    transform: scale(1.15);
    opacity: 0.85;
  }
}

/* Check Button */
.check-btn {
  background: linear-gradient(135deg, #39db96 0%, #2ec486 100%) !important;
  border: none !important;
  border-radius: 22px;
  padding: 12px 24px;
  font-weight: 600;
  font-size: 14px;
  box-shadow: 0 6px 20px rgba(57, 219, 150, 0.35);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.check-btn:hover {
  transform: translateY(-3px);
  box-shadow: 0 10px 28px rgba(57, 219, 150, 0.45);
}

/* Mini Progress */
.mini-progress-wrapper {
  width: 160px;
  padding: 6px 8px;
  background: #fff;
  border-radius: 10px;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1);
}

.mini-progress-track {
  height: 8px;
  background: #e9ecef;
  border-radius: 4px;
  overflow: hidden;
}

.mini-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #39db96 0%, #2ec486 100%);
  border-radius: 4px;
  transition: width 0.3s ease;
}
</style>
