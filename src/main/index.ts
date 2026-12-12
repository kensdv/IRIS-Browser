import { app, BrowserWindow, ipcMain } from "electron";
import path from "path";
import fs from "fs";
import { setUserDataPath } from "./db";
import { settingsRepository } from "./db/repositories";
import {
  registerIpcHandlers,
  runStartupTasks,
  getBrowserService,
  stopAllBrowsers
} from "./ipc-handlers";
import { ApiServer } from "./api";

const IS_SMOKE_TEST = process.argv.includes("--smoke-test");
const IS_DEV = process.env.IRIS_DEV === "1";
const SMOKE_TIMEOUT_MS = 20000;

let mainWindow: BrowserWindow | null = null;
let apiServer: ApiServer | null = null;
let logFilePath: string | null = null;
let smokeTimeout: NodeJS.Timeout | null = null;
let smokeFinished = false;

function formatArg(arg: unknown): string {
  if (arg instanceof Error) {
    return arg.stack || arg.message;
  }
  if (typeof arg === "string") {
    return arg;
  }
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

function writeLog(level: "info" | "warn" | "error", ...args: unknown[]): void {
  const line = `[${new Date().toISOString()}] [${level}] ${args.map(formatArg).join(" ")}`;
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }

  if (logFilePath) {
    try {
      fs.appendFileSync(logFilePath, line + "\n");
    } catch {
      // Logging must never crash the app.
    }
  }
}

function setupLogging(userDataPath: string): void {
  try {
    const logsDir = path.join(userDataPath, "logs");
    fs.mkdirSync(logsDir, { recursive: true });
    logFilePath = path.join(logsDir, "main.log");
  } catch (error) {
    console.error("[IRIS] Could not set up file logging:", error);
  }
}

function registerWindowIpc(): void {
  ipcMain.handle("get-version", () => app.getVersion());

  ipcMain.handle("window-is-maximized", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    return win ? win.isMaximized() : false;
  });

  ipcMain.on("window-minimize", (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  });

  ipcMain.on("window-maximize", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });

  ipcMain.on("window-close", (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close();
  });
}

function finishSmokeTest(code: number, message: string): void {
  if (smokeFinished) return;
  smokeFinished = true;
  if (smokeTimeout) {
    clearTimeout(smokeTimeout);
    smokeTimeout = null;
  }
  if (code === 0) {
    console.log(message);
  } else {
    console.error(message);
  }
  app.exit(code);
}

function attachSmokeTest(win: BrowserWindow): void {
  const wc = win.webContents;

  wc.on("console-message", (...args: any[]) => {
    const details = args[1];
    if (details && typeof details === "object" && "message" in details) {
      console.log(`[renderer:${details.level}] ${details.message}`);
    } else {
      console.log(`[renderer:${args[1]}] ${args[2]}`);
    }
  });

  wc.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    finishSmokeTest(
      1,
      `SMOKE FAIL: did-fail-load ${errorCode} ${errorDescription} (${validatedURL})`
    );
  });

  wc.once("did-finish-load", async () => {
    try {
      const result = await wc.executeJavaScript(
        `(() => {
          const root = document.querySelector("#root");
          return {
            hasRoot: !!root,
            childCount: root ? root.children.length : 0,
            hasIris: typeof window.iris !== "undefined"
          };
        })()`,
        true
      );

      if (result && result.hasRoot && result.childCount > 0 && result.hasIris) {
        finishSmokeTest(0, "SMOKE OK");
      } else {
        finishSmokeTest(
          1,
          `SMOKE FAIL: root=${!!(result && result.hasRoot)} children=${
            result ? result.childCount : 0
          } iris=${!!(result && result.hasIris)}`
        );
      }
    } catch (error) {
      finishSmokeTest(1, `SMOKE FAIL: ${(error as Error).message}`);
    }
  });

  smokeTimeout = setTimeout(() => {
    finishSmokeTest(1, `SMOKE FAIL: timeout after ${SMOKE_TIMEOUT_MS}ms`);
  }, SMOKE_TIMEOUT_MS);
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1040,
    minHeight: 680,
    frame: false,
    backgroundColor: "#1A0820",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow = win;

  win.once("ready-to-show", () => {
    win.show();
  });

  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  if (IS_SMOKE_TEST) {
    attachSmokeTest(win);
  }

  win.loadFile(path.join(__dirname, "../renderer/index.html"));

  if (IS_DEV) {
    win.webContents.openDevTools({ mode: "detach" });
  }

  return win;
}

function bootstrap(): void {
  // Must happen before any database access.
  const userDataPath = app.getPath("userData");
  setUserDataPath(userDataPath);
  setupLogging(userDataPath);

  writeLog("info", "[IRIS] Main process starting...");

  registerWindowIpc();

  try {
    registerIpcHandlers();
  } catch (error) {
    writeLog("error", "[IRIS] registerIpcHandlers failed:", error);
  }

  try {
    runStartupTasks();
  } catch (error) {
    writeLog("error", "[IRIS] runStartupTasks failed:", error);
  }

  createWindow();

  try {
    if (settingsRepository.isApiEnabled()) {
      const port = settingsRepository.getApiPort();
      const token = settingsRepository.getOrCreateApiToken();
      apiServer = new ApiServer(port, token, getBrowserService());
      apiServer.start();
      writeLog("info", `[IRIS] API server started on port ${port}`);
    }
  } catch (error) {
    writeLog("error", "[IRIS] API server startup failed:", error);
  }
}

app.setAppUserModelId("com.iris.browser");

process.on("uncaughtException", (error) => {
  writeLog("error", "[IRIS] Uncaught exception:", error);
});

process.on("unhandledRejection", (reason) => {
  writeLog("error", "[IRIS] Unhandled rejection:", reason);
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    try {
      bootstrap();
    } catch (error) {
      writeLog("error", "[IRIS] Bootstrap failed:", error);
      if (IS_SMOKE_TEST) {
        finishSmokeTest(1, `SMOKE FAIL: bootstrap error: ${(error as Error).message}`);
      }
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });

  app.on("before-quit", () => {
    try {
      apiServer?.stop();
      apiServer = null;
    } catch (error) {
      writeLog("error", "[IRIS] Failed to stop API server:", error);
    }

    try {
      stopAllBrowsers();
    } catch (error) {
      writeLog("error", "[IRIS] Failed to stop browsers:", error);
    }
  });
}
