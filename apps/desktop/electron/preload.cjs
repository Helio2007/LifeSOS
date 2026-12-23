const { contextBridge, ipcRenderer } = require("electron");

const config = ipcRenderer.sendSync("lifesos:config") || {
  apiBase: "http://127.0.0.1:8080",
  kiosk: false,
  fullscreen: false,
};

contextBridge.exposeInMainWorld("lifesos", {
  platform: process.platform,
  mockMode: false,
  apiBase: String(config.apiBase || "http://127.0.0.1:8080").replace(/\/$/, ""),
  kiosk: Boolean(config.kiosk),
  fullscreen: Boolean(config.fullscreen),
});
