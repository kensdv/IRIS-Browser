import { app } from "electron";
import path from "path";
import fs from "fs";
import { execSync } from "child_process";
import { BrowserBinaryResolver } from "./BrowserBinaryResolver";

export interface ChromiumCapabilities {
  patchVersion: string;
  kernelLevelSpoofing: boolean;
  webglSpoofing: boolean;
  canvasSpoofing: boolean;
  audioSpoofing: boolean;
  fontSpoofing: boolean;
  webrtcControl: boolean;
  userAgentSuffix?: string;
}

export class BundledChromiumResolver implements BrowserBinaryResolver {
  private capabilities: ChromiumCapabilities | null = null;
  private verified: boolean = false;
  private version: string | null = null;

  getName(): string {
    return "Bundled Chromium (Patched)";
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

    // Verify the binary
    this.verifyBinary(executablePath, chromiumPath);

    return executablePath;
  }

  verifyBinary(executablePath: string, chromiumPath: string): void {
    if (this.verified) return;

    try {
      // Get version
      this.version = this.getVersion(executablePath);
      console.log(`[IRIS] Bundled Chromium version: ${this.version}`);

      // Load capabilities manifest
      const manifestPath = path.join(chromiumPath, "patched-chromium.capabilities.json");
      if (!fs.existsSync(manifestPath)) {
        throw new Error(`Capabilities manifest not found at ${manifestPath}`);
      }

      const manifestContent = fs.readFileSync(manifestPath, "utf-8");
      this.capabilities = JSON.parse(manifestContent) as ChromiumCapabilities;

      // Validate patch marker
      this.validatePatchMarker(executablePath, this.capabilities);

      this.verified = true;
      console.log(`[IRIS] Bundled Chromium verified: patch version ${this.capabilities.patchVersion}`);
    } catch (error) {
      console.error(`[IRIS] Bundled Chromium verification failed: ${(error as Error).message}`);
      throw new Error(`Bundled Chromium verification failed: ${(error as Error).message}`);
    }
  }

  getVersion(executablePath: string): string {
    try {
      const output = execSync(`"${executablePath}" --version`, { encoding: "utf-8" });
      return output.trim();
    } catch (error) {
      throw new Error(`Failed to get Chromium version: ${(error as Error).message}`);
    }
  }

  validatePatchMarker(executablePath: string, capabilities: ChromiumCapabilities): void {
    // If capabilities specify a user-agent suffix, we can verify by checking the binary
    // For now, we'll trust the manifest if it exists and has the required fields
    if (!capabilities.patchVersion) {
      throw new Error("Capabilities manifest missing patchVersion");
    }

    // Additional validation could check for specific build flags or binary signatures
    // This is a placeholder for more sophisticated validation
  }

  getCapabilities(): ChromiumCapabilities | null {
    return this.capabilities;
  }

  getVersionString(): string | null {
    return this.version;
  }

  isVerified(): boolean {
    return this.verified;
  }

  static isAvailable(): boolean {
    const resourcesPath = process.resourcesPath;
    const chromiumPath = path.join(resourcesPath, "chromium");
    const platform = process.platform;
    let executableName = "chrome";

    if (platform === "win32") {
      executableName = "chrome.exe";
    } else if (platform === "darwin") {
      executableName = "Chromium.app/Contents/MacOS/Chromium";
    }

    const executablePath = path.join(chromiumPath, executableName);
    return fs.existsSync(executablePath);
  }
}
