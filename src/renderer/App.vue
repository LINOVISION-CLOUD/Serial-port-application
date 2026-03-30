<template>
  <div id="app">
    <!-- Device configuration module -->
    <device-config></device-config>

    <!-- Display module -->
    <checks-display></checks-display>
  </div>
</template>

<script setup>
import DeviceConfig from "./components/deviceConfig.vue";
import ChecksDisplay from "./components/checkDisplay.vue";
</script>
