import { app } from "electron";
import path from "path";
import fs from "fs";
import { BrowserBinaryResolver } from "./BrowserBinaryResolver";

export class SystemChromiumResolver implements BrowserBinaryResolver {
  getName(): string {
    return "System Chromium";
  }

  resolve(): string {
    const platform = process.platform;
    const possiblePaths: string[] = [];

    if (platform === "win32") {
      // Windows paths
      const programFiles = process.env["PROGRAMFILES"] || "C:\\Program Files";
      const programFilesX86 = process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
      const localAppData = process.env["LOCALAPPDATA"] || path.join(process.env["USERPROFILE"] || "", "AppData", "Local");

      possiblePaths.push(
        path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
        path.join(localAppData, "Microsoft", "Edge", "Application", "msedge.exe"),
        path.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
        path.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
        path.join(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
        path.join(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe")
      );
    } else if (platform === "darwin") {
      // macOS paths
      possiblePaths.push(
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/Applications/Chromium.app/Contents/MacOS/Chromium"
      );
    } else if (platform === "linux") {
      // Linux paths
      possiblePaths.push(
        "/usr/bin/google-chrome",
        "/usr/bin/google-chrome-stable",
        "/usr/bin/chromium-browser",
        "/usr/bin/chromium",
        "/usr/bin/microsoft-edge",
        "/usr/bin/microsoft-edge-stable",
        "/opt/google/chrome/google-chrome",
        "/opt/microsoft/msedge/msedge"
      );
    }

    // Check each path for existence
    for (const possiblePath of possiblePaths) {
      if (fs.existsSync(possiblePath)) {
        return possiblePath;
      }
    }

    // Fallback: try 'chrome' or 'chromium' in PATH
    const fallbacks = platform === "win32" ? ["chrome", "msedge"] : ["google-chrome", "chromium", "chrome"];
    for (const fallback of fallbacks) {
      try {
        const result = require("child_process").spawnSync("which", [fallback], { stdio: "ignore" });
        if (result.status === 0) {
          return fallback;
        }
      } catch {
        // Continue to next fallback
      }
    }

    throw new Error("No Chromium-based browser found. Please install Chrome, Edge, or Chromium.");
  }
}
