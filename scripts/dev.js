const { spawn } = require("child_process");
const path = require("path");

const electronPath = path.join(__dirname, "../node_modules/electron/dist/electron.exe");
const appPath = path.resolve(__dirname, "..");

const env = { ...process.env, NODE_ENV: "development" };

// Spawn electron with app directory (Electron will read package.json main)
const child = spawn(electronPath, [appPath], {
  env,
  stdio: "inherit",
  windowsHide: false
});

child.on("close", (code) => {
  process.exit(code);
});
