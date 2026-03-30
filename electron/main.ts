import { app, BrowserWindow, ipcMain, safeStorage, Notification, shell, nativeImage } from "electron";
import { ConvexClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import path from "path";
import fs from "fs";

const CONVEX_URL = process.env.CONVEX_URL ?? "https://next-pika-124.convex.cloud";
const SESSION_FILE = path.join(app.getPath("userData"), "session.enc");

let mainWindow: BrowserWindow | null = null;

// ── Session token storage (encrypted at rest) ──

function readStoredToken(): string | null {
  try {
    if (!fs.existsSync(SESSION_FILE)) return null;
    const encrypted = fs.readFileSync(SESSION_FILE);
    if (!safeStorage.isEncryptionAvailable()) return null;
    return safeStorage.decryptString(encrypted);
  } catch {
    return null;
  }
}

function storeToken(token: string): void {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("Encryption not available");
  }
  const encrypted = safeStorage.encryptString(token);
  fs.writeFileSync(SESSION_FILE, encrypted);
}

function clearToken(): void {
  try {
    fs.unlinkSync(SESSION_FILE);
  } catch {
    // file may not exist
  }
}

// ── IPC handlers ──

ipcMain.handle("store-session", (_event, token: string) => {
  storeToken(token);
  startNotificationSubscription(token);
});

ipcMain.handle("get-session", () => {
  return readStoredToken();
});

ipcMain.handle("clear-session", () => {
  clearToken();
  stopNotificationSubscription();
});

ipcMain.handle("open-external", (_event, url: string) => {
  shell.openExternal(url);
});

// ── Native notification bridge ──

let notifClient: ConvexClient | null = null;
let lastSeenTimestamp = Date.now();

function startNotificationSubscription(sessionToken: string) {
  stopNotificationSubscription();

  // Set baseline to now so we only fire for truly new notifications
  lastSeenTimestamp = Date.now();
  let isFirstUpdate = true;

  notifClient = new ConvexClient(CONVEX_URL);
  notifClient.onUpdate(
    api.queries.getUnreadNotifications,
    { sessionToken },
    (notifications: Array<{ title: string; body: string; timestamp: number }>) => {
      if (!notifications) return;

      // Skip the initial snapshot — only fire for subsequent updates
      if (isFirstUpdate) {
        isFirstUpdate = false;
        if (notifications.length > 0) {
          lastSeenTimestamp = Math.max(...notifications.map((n) => n.timestamp));
        }
        return;
      }

      for (const n of notifications) {
        if (n.timestamp > lastSeenTimestamp) {
          const notif = new Notification({ title: n.title, body: n.body ?? "" });
          notif.show();
        }
      }
      if (notifications.length > 0) {
        const maxTs = Math.max(...notifications.map((n) => n.timestamp));
        if (maxTs > lastSeenTimestamp) {
          lastSeenTimestamp = maxTs;
        }
      }
    },
  );
}

function stopNotificationSubscription() {
  if (notifClient) {
    notifClient.close();
    notifClient = null;
  }
}

// ── Window creation ──

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    backgroundColor: "#09090b",
    titleBarStyle: "hiddenInset",
    icon: path.join(__dirname, "../../resources/glass-icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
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

app.whenReady().then(() => {
  if (process.platform === "darwin") {
    app.dock.setIcon(path.join(__dirname, "../../resources/glass-icon.png"));
  }
  createWindow();

  // Start notification subscription if we have a stored session
  const token = readStoredToken();
  if (token) {
    startNotificationSubscription(token);
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  stopNotificationSubscription();
});
