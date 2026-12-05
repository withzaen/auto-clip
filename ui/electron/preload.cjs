const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  pickVideo: () => ipcRenderer.invoke("pick-video"),
  pickFont: () => ipcRenderer.invoke("pick-font"),
  pickFolder: () => ipcRenderer.invoke("pick-folder"),
  saveVideo: (defaultPath) => ipcRenderer.invoke("save-video", defaultPath),
  getApiPort: () => ipcRenderer.invoke("get-api-port"),
  savePixabayKey: (apiKey) =>
    ipcRenderer.invoke("secrets:save-pixabay-key", apiKey),
  renderRetentionClip: (payload) =>
    ipcRenderer.invoke("remotion:render-clip", payload),
});
