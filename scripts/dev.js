const { spawn } = require("child_process");
const path = require("path");

const electronPath = path.join(__dirname, "../node_modules/electron/cli.js");
const appPath = path.resolve(__dirname, "..");

const env = { ...process.env, NODE_ENV: "development" };

// Use electron CLI which properly sets up the Electron runtime
const child = spawn(process.execPath, [electronPath, appPath], {
  env,
  stdio: "inherit",
  windowsHide: false
});

child.on("close", (code) => {
  process.exit(code);
});
