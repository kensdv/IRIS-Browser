import admZip from "adm-zip";
import crypto from "crypto";
import path from "path";
import type {
  IrisportManifest,
  IrisportMeta,
  IrisportCookie,
  IrisportLocalStorage,
  IrisportFingerprint,
  IrisportProxy,
  IrisportEgress,
  IrisportImportResult
} from "@shared/irisport";

export class IrisportService {
  private static readonly CURRENT_FORMAT_VERSION = "1.0";

  static async import(zipPath: string, passphrase?: string): Promise<IrisportImportResult> {
    try {
      const zip = new admZip(zipPath);
      
      // Read manifest
      const manifestEntry = zip.getEntry("manifest.json");
      if (!manifestEntry) {
        return {
          valid: false,
          errors: ["manifest.json not found in bundle"]
        };
      }
      const manifestData = manifestEntry.getData().toString("utf-8");
      const manifest: IrisportManifest = JSON.parse(manifestData);

      // Validate format version
      if (manifest.formatVersion !== this.CURRENT_FORMAT_VERSION) {
        return {
          valid: false,
          errors: [`Unsupported format version: ${manifest.formatVersion} (expected ${this.CURRENT_FORMAT_VERSION})`]
        };
      }

      // Read cookies (decrypt if needed)
      const cookiesEntry = zip.getEntry("cookies.json");
      let cookies: IrisportCookie[] = [];
      if (cookiesEntry) {
        let cookiesData = cookiesEntry.getData().toString("utf-8");
        if (manifest.isEncrypted) {
          if (!passphrase) {
            return {
              valid: false,
              errors: ["Bundle is encrypted but no passphrase provided"]
            };
          }
          try {
            cookiesData = this.decryptAES256GCM(cookiesData, passphrase);
          } catch (error) {
            return {
              valid: false,
              errors: ["Failed to decrypt cookies: invalid passphrase"]
            };
          }
        }
        cookies = JSON.parse(cookiesData);
      }

      // Read localStorage
      const localStorageEntry = zip.getEntry("localstorage.json");
      let localStorage: IrisportLocalStorage[] = [];
      if (localStorageEntry) {
        const localStorageData = localStorageEntry.getData().toString("utf-8");
        localStorage = JSON.parse(localStorageData);
      }

      // Read fingerprint
      const fingerprintEntry = zip.getEntry("fingerprint.json");
      let fingerprint: IrisportFingerprint | undefined = undefined;
      if (fingerprintEntry) {
        const fingerprintData = fingerprintEntry.getData().toString("utf-8");
        fingerprint = JSON.parse(fingerprintData);
      }

      // Read optional proxy
      const proxyEntry = zip.getEntry("proxy.json");
      let proxy: IrisportProxy | undefined = undefined;
      if (proxyEntry) {
        const proxyData = proxyEntry.getData().toString("utf-8");
        proxy = JSON.parse(proxyData);
      }

      // Read egress
      const egressEntry = zip.getEntry("egress.json");
      let egress: IrisportEgress | undefined = undefined;
      if (egressEntry) {
        const egressData = egressEntry.getData().toString("utf-8");
        egress = JSON.parse(egressData);
      }

      // Verify checksums
      const metaEntry = zip.getEntry("meta.json");
      if (metaEntry) {
        const meta: IrisportMeta = JSON.parse(metaEntry.getData().toString("utf-8"));
        
        if (cookiesEntry) {
          const cookiesChecksum = this.sha256(cookiesEntry.getData());
          if (cookiesChecksum !== meta.cookiesChecksum) {
            return {
              valid: false,
              errors: ["Cookies checksum mismatch"]
            };
          }
        }
      }

      return {
        valid: true,
        manifest,
        cookies,
        localStorage,
        fingerprint,
        proxy,
        egress
      };
    } catch (error) {
      return {
        valid: false,
        errors: [`Failed to parse bundle: ${(error as Error).message}`]
      };
    }
  }

  private static decryptAES256GCM(ciphertext: string, passphrase: string): string {
    // Derive key from passphrase using SHA-256
    const key = crypto.createHash("sha256").update(passphrase).digest();
    
    const buffer = Buffer.from(ciphertext, "base64");
    const nonce = buffer.slice(0, 12);
    const authTag = buffer.slice(-16);
    const encrypted = buffer.slice(12, -16);

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAuthTag(authTag);
    
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final()
    ]);
    
    return decrypted.toString("utf-8");
  }

  private static sha256(data: Buffer): string {
    return crypto.createHash("sha256").update(data).digest("hex");
  }

  static calculateFingerprintCompleteness(fingerprint: IrisportFingerprint): number {
    let score = 0;
    const maxScore = 100;

    // Required fields
    if (fingerprint.platform) score += 20;
    if (fingerprint.userAgent) score += 20;
    if (fingerprint.screenWidth > 0 && fingerprint.screenHeight > 0) score += 15;
    if (fingerprint.timezone) score += 10;
    if (fingerprint.language) score += 10;
    if (fingerprint.webglVendor) score += 10;
    if (fingerprint.webglRenderer) score += 10;
    if (fingerprint.fonts && fingerprint.fonts.length > 0) score += 5;

    return Math.min(score, maxScore);
  }

  static generateConsistentPreset(sourceOS: string, sourceBrowser: string): any {
    // Generate a preset that's consistent with the source OS and browser
    const presets: Record<string, any> = {
      "Windows-Chrome": {
        name: "Windows 11 + Chrome 131 (Reconstructed)",
        platform: "Win32",
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        vendor: "Google Inc.",
        language: "en-US",
        languages: ["en-US", "en"],
        timezone: "America/New_York",
        locale: "en-US",
        screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
        hardware: { hardwareConcurrency: 8, deviceMemory: 8 },
        webgl: { vendor: "Google Inc. (NVIDIA)", renderer: "ANGLE (NVIDIA GeForce RTX 3060 Ti/PCIe/SSE2)" },
        canvasNoiseSeed: 0,
        audioNoiseSeed: 0,
        fonts: ["Arial", "Times New Roman", "Courier New", "Verdana", "Georgia"],
        webrtcMode: "proxy"
      },
      "macOS-Chrome": {
        name: "macOS Sonoma + Chrome 131 (Reconstructed)",
        platform: "MacIntel",
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        vendor: "Google Inc.",
        language: "en-US",
        languages: ["en-US", "en"],
        timezone: "America/Los_Angeles",
        locale: "en-US",
        screen: { width: 2560, height: 1440, availWidth: 2560, availHeight: 1400, colorDepth: 24, pixelRatio: 2 },
        hardware: { hardwareConcurrency: 8, deviceMemory: 16 },
        webgl: { vendor: "Apple Inc.", renderer: "Apple GPU" },
        canvasNoiseSeed: 0,
        audioNoiseSeed: 0,
        fonts: ["SF Pro Display", "Helvetica Neue", "Arial", "Times New Roman"],
        webrtcMode: "proxy"
      },
      "Linux-Chrome": {
        name: "Ubuntu 22.04 + Chrome 130 (Reconstructed)",
        platform: "Linux x86_64",
        userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
        vendor: "Google Inc.",
        language: "en-US",
        languages: ["en-US", "en"],
        timezone: "America/New_York",
        locale: "en-US",
        screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1080, colorDepth: 24, pixelRatio: 1 },
        hardware: { hardwareConcurrency: 4, deviceMemory: 8 },
        webgl: { vendor: "Mesa", renderer: "ANGLE (AMD Radeon RX 580)" },
        canvasNoiseSeed: 0,
        audioNoiseSeed: 0,
        fonts: ["Ubuntu", "DejaVu Sans", "Liberation Sans"],
        webrtcMode: "proxy"
      }
    };

    const key = `${sourceOS}-${sourceBrowser}`;
    return presets[key] || presets["Windows-Chrome"];
  }
}
