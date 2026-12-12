import { app, BrowserWindow, ipcMain } from "electron";
import path from "path";
import { closeDatabase, setUserDataPath } from "./db";
import { registerIpcHandlers, stopAllBrowsers, runStartupTasks } from "./ipc-handlers";
import { ApiServer } from "./api/apiServer";
import { settingsRepository } from "./db/repositories/settings";

let mainWindow: BrowserWindow | null = null;
let apiServer: ApiServer | null = null;

function createWindow(): void {
  const settings = settingsRepository.get();
  const startMinimized = settings.startMinimized === true;

  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    frame: false,
    titleBarStyle: "hidden",
    show: !startMinimized,
    icon: path.join(__dirname, "../../../assets/branding/icons/icon-256x256.ico"),
    webPreferences: {
      preload: path.join(__dirname, "../../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    },
    backgroundColor: "#1A0820"
  });

  if (process.env.NODE_ENV === "development") {
    mainWindow.loadFile(path.join(__dirname, "../../../dist/renderer/index.html"));
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, "../../../dist/renderer/index.html"));
  }

  if (startMinimized) {
    mainWindow.minimize();
  }
}

app.whenReady().then(() => {
  setUserDataPath(app.getPath("userData"));
  runStartupTasks();
  registerIpcHandlers();

  if (settingsRepository.isApiEnabled()) {
    const apiToken = settingsRepository.getOrCreateApiToken();
    const apiPort = settingsRepository.getApiPort();
    apiServer = new ApiServer(apiPort, apiToken);
    apiServer.start();
  }

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    stopAllBrowsers();
    closeDatabase();
    app.quit();
  }
});

app.on("before-quit", () => {
  stopAllBrowsers();
  if (apiServer) {
    apiServer.stop();
  }
});

ipcMain.handle("get-version", () => app.getVersion());

ipcMain.on("window-minimize", () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on("window-maximize", () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on("window-close", () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.handle("window-is-maximized", () => {
  return mainWindow?.isMaximized() ?? false;
});
