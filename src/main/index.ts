import { app, BrowserWindow } from "electron";
import path from "path";

console.log("[IRIS] Main process starting...");

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  console.log("[IRIS] Creating window...");
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadURL("data:text/html,<h1>IRIS Browser - Test</h1>");
  console.log("[IRIS] Window created");
}

app.whenReady().then(() => {
  console.log("[IRIS] App is ready");
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
