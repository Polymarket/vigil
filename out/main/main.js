"use strict";
const electron = require("electron");
const browser = require("convex/browser");
const server = require("convex/server");
const path = require("path");
const fs = require("fs");
const api = server.anyApi;
server.componentsGeneric();
const CONVEX_URL = process.env.CONVEX_URL ?? "https://next-pika-124.convex.cloud";
const SESSION_FILE = path.join(electron.app.getPath("userData"), "session.enc");
let mainWindow = null;
function readStoredToken() {
  try {
    if (!fs.existsSync(SESSION_FILE)) return null;
    const encrypted = fs.readFileSync(SESSION_FILE);
    if (!electron.safeStorage.isEncryptionAvailable()) return null;
    return electron.safeStorage.decryptString(encrypted);
  } catch {
    return null;
  }
}
function storeToken(token) {
  if (!electron.safeStorage.isEncryptionAvailable()) {
    throw new Error("Encryption not available");
  }
  const encrypted = electron.safeStorage.encryptString(token);
  fs.writeFileSync(SESSION_FILE, encrypted);
}
function clearToken() {
  try {
    fs.unlinkSync(SESSION_FILE);
  } catch {
  }
}
electron.ipcMain.handle("store-session", (_event, token) => {
  storeToken(token);
  startNotificationSubscription(token);
});
electron.ipcMain.handle("get-session", () => {
  return readStoredToken();
});
electron.ipcMain.handle("clear-session", () => {
  clearToken();
  stopNotificationSubscription();
});
electron.ipcMain.handle("open-external", (_event, url) => {
  electron.shell.openExternal(url);
});
let notifClient = null;
let lastSeenTimestamp = Date.now();
function startNotificationSubscription(sessionToken) {
  stopNotificationSubscription();
  lastSeenTimestamp = Date.now();
  let isFirstUpdate = true;
  notifClient = new browser.ConvexClient(CONVEX_URL);
  notifClient.onUpdate(
    api.queries.getUnreadNotifications,
    { sessionToken },
    (notifications) => {
      if (!notifications) return;
      if (isFirstUpdate) {
        isFirstUpdate = false;
        if (notifications.length > 0) {
          lastSeenTimestamp = Math.max(...notifications.map((n) => n.timestamp));
        }
        return;
      }
      for (const n of notifications) {
        if (n.timestamp > lastSeenTimestamp) {
          const notif = new electron.Notification({ title: n.title, body: n.body ?? "" });
          notif.show();
        }
      }
      if (notifications.length > 0) {
        const maxTs = Math.max(...notifications.map((n) => n.timestamp));
        if (maxTs > lastSeenTimestamp) {
          lastSeenTimestamp = maxTs;
        }
      }
    }
  );
}
function stopNotificationSubscription() {
  if (notifClient) {
    notifClient.close();
    notifClient = null;
  }
}
function createWindow() {
  mainWindow = new electron.BrowserWindow({
    width: 1200,
    height: 800,
    backgroundColor: "#09090b",
    titleBarStyle: "hiddenInset",
    icon: path.join(__dirname, "../../resources/glass-icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}
electron.app.whenReady().then(() => {
  if (process.platform === "darwin") {
    electron.app.dock.setIcon(path.join(__dirname, "../../resources/glass-icon.png"));
  }
  createWindow();
  const token = readStoredToken();
  if (token) {
    startNotificationSubscription(token);
  }
  electron.app.on("activate", () => {
    if (electron.BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});
electron.app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    electron.app.quit();
  }
});
electron.app.on("before-quit", () => {
  stopNotificationSubscription();
});
