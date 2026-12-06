const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  /** 返回 { idleSeconds, focused, locked } */
  sense: () => ipcRenderer.invoke("sense"),
  platform: process.platform
});
