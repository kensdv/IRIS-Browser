import { app } from "electron";
import path from "path";
import fs from "fs";
import { BrowserBinaryResolver } from "./BrowserBinaryResolver";

export class BundledChromiumResolver implements BrowserBinaryResolver {
  getName(): string {
    return "Bundled Chromium";
  }

  resolve(): string {
    const resourcesPath = process.resourcesPath;
    const chromiumPath = path.join(resourcesPath, "chromium");

    // Platform-specific executable name
    const platform = process.platform;
    let executableName = "chrome";

    if (platform === "win32") {
      executableName = "chrome.exe";
    } else if (platform === "darwin") {
      executableName = "Chromium.app/Contents/MacOS/Chromium";
    }

    const executablePath = path.join(chromiumPath, executableName);

    if (!fs.existsSync(executablePath)) {
      throw new Error(`Bundled Chromium not found at ${executablePath}`);
    }

    return executablePath;
  }
}
