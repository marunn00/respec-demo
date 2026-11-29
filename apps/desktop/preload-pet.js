const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel, callback) {
  if (typeof callback !== "function") return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld("respecPet", {
  getInitialState: () => ipcRenderer.invoke("pet:get-initial-state"),
  refresh: () => ipcRenderer.invoke("pet:refresh"),
  completeTask: (taskId) => ipcRenderer.invoke("pet:complete-task", { taskId }),
  sendChat: (message) => ipcRenderer.invoke("pet:send-chat", { message }),
  openMain: () => ipcRenderer.invoke("pet:open-main"),
  recallPet: () => ipcRenderer.invoke("pet:recall"),
  setIgnoreMouseEvents: (ignore) =>
    ipcRenderer.send("pet:set-ignore-mouse", Boolean(ignore)),
  setHover: (hovered) => ipcRenderer.send("pet:set-hover", Boolean(hovered)),
  setTalking: (talking) => ipcRenderer.send("pet:set-talking", Boolean(talking)),
  dragStart: (pos) => ipcRenderer.send("pet:drag-start", pos),
  dragMove: (pos) => ipcRenderer.send("pet:drag-move", pos),
  dragEnd: () => ipcRenderer.send("pet:drag-end"),
  onDataUpdate: (cb) => subscribe("pet:data-update", cb),
  onFsmState: (cb) => subscribe("pet:fsm-state", cb),
  onServerEvent: (cb) => subscribe("pet:server-event", cb),
});
