"use strict";
const electron = require("electron");
electron.contextBridge.exposeInMainWorld("electronAPI", {
  storeSession: (token) => electron.ipcRenderer.invoke("store-session", token),
  getSession: () => electron.ipcRenderer.invoke("get-session"),
  clearSession: () => electron.ipcRenderer.invoke("clear-session"),
  openExternal: (url) => electron.ipcRenderer.invoke("open-external", url)
});
