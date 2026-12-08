const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel, callback) {
  if (typeof callback !== "function") return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

// Shared by pet windows (renderer/pet.html) and the chat popover
// (renderer/chat.html). The main process tells them apart by sender.
contextBridge.exposeInMainWorld("respecPet", {
  getInitialState: () => ipcRenderer.invoke("pet:get-initial-state"),
  refresh: () => ipcRenderer.invoke("pet:refresh"),
  completeTask: (taskId) => ipcRenderer.invoke("pet:complete-task", { taskId }),
  sendChat: (message) => ipcRenderer.invoke("pet:send-chat", { message }),
  sendChatAction: (payload) => ipcRenderer.invoke("pet:send-chat-action", payload),
  getChatHome: () => ipcRenderer.invoke("pet:get-chat-home"),
  searchFoods: (query) => ipcRenderer.invoke("pet:search-foods", { query }),
  openSheet: (context) => ipcRenderer.invoke("pet:open-sheet", { context }),
  openChat: () => ipcRenderer.invoke("pet:open-chat"),
  closeChat: () => ipcRenderer.invoke("pet:close-chat"),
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
  onChatContext: (cb) => subscribe("chat:context", cb),
  onChatHomeUpdate: (cb) => subscribe("chat:home-update", cb),
});
