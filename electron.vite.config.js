import { defineConfig } from "electron-vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  main: {
    entry: "src/main/index.js",
  },
  preload: {
    entry: "src/preload/index.js",
  },
  renderer: {
    base: "./",
    plugins: [
      vue(),
    ],
    server: {
      port: 5176,
    },
    build: {
      rollupOptions: {
        input: {
          main: "src/renderer/index.html",
        },
      },
    },
    watch: {
      include: ["src/renderer/**"],
    },
  },
});
