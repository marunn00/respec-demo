const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("respecDesktop", {
  popOutPet: (nickname, petId) =>
    ipcRenderer.invoke("desktop:pop-out-pet", { nickname, petId }),
  // petId is optional; without it the desktop follows the SSE desktop_toggled event.
  recallPet: (petId) => ipcRenderer.invoke("desktop:recall-pet", { petId }),
  getServerUrl: () => ipcRenderer.invoke("desktop:get-server-url"),
  setServerUrl: (url) => ipcRenderer.invoke("desktop:set-server-url", url),
  retryConnection: () => ipcRenderer.invoke("desktop:retry-connection"),
  getConnectionInfo: () => ipcRenderer.invoke("desktop:get-connection-info"),
});
