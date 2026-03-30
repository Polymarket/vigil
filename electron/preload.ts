import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  storeSession: (token: string) => ipcRenderer.invoke("store-session", token),
  getSession: () => ipcRenderer.invoke("get-session") as Promise<string | null>,
  clearSession: () => ipcRenderer.invoke("clear-session"),
  openExternal: (url: string) => ipcRenderer.invoke("open-external", url),
});
