import fs from "fs";
import path from "path";
import type { Fingerprint, FingerprintPreset, FingerprintMode } from "@shared/fingerprint";
import { fingerprintPresets } from "./presets";

export class FingerprintGenerator {
  private templatePath: string;

  constructor() {
    this.templatePath = path.join(__dirname, "inject.template.js");
  }

  generate(mode: FingerprintMode, presetId?: string, manualFingerprint?: Fingerprint): Fingerprint {
    if (mode === "preset" && presetId) {
      const preset = fingerprintPresets.find((p) => p.id === presetId);
      if (!preset) {
        throw new Error(`Preset ${presetId} not found`);
      }
      return JSON.parse(JSON.stringify(preset.fingerprint));
    }

    if (mode === "random") {
      return this.generateRandom();
    }

    // Imported profiles (.irisport) use "remote" with the fingerprint stored
    // in the profile row. Treat it like a manual fingerprint so the imported
    // machine identity is preserved instead of failing to launch.
    if ((mode === "manual" || mode === "remote") && manualFingerprint) {
      return JSON.parse(JSON.stringify(manualFingerprint));
    }

    if (mode === "remote") {
      return this.generateRandom();
    }

    throw new Error("Invalid fingerprint mode");
  }

  private generateRandom(): Fingerprint {
    const platforms = ["Win32", "MacIntel", "Linux x86_64", "Linux armv8l"];
    const timezones = ["America/New_York", "America/Chicago", "America/Los_Angeles", "Europe/London", "Europe/Paris", "Asia/Tokyo", "Asia/Shanghai"];
    const languages = ["en-US", "en-GB", "de-DE", "fr-FR", "es-ES", "ja-JP", "zh-CN"];

    const platform = platforms[Math.floor(Math.random() * platforms.length)];
    const timezone = timezones[Math.floor(Math.random() * timezones.length)];
    const language = languages[Math.floor(Math.random() * languages.length)];

    const hardwareConcurrency = [4, 6, 8, 12, 16][Math.floor(Math.random() * 5)];
    const deviceMemory = [4, 8, 16, 32][Math.floor(Math.random() * 4)];

    const width = [1920, 2560, 1440, 1366][Math.floor(Math.random() * 4)];
    const height = [1080, 1440, 900, 768][Math.floor(Math.random() * 4)];
    const pixelRatio = platform === "MacIntel" ? 2 : 1;

    const canvasSeed = Math.floor(Math.random() * 100000);
    const audioSeed = Math.floor(Math.random() * 100000);

    return {
      fingerprintVersion: 2,
      userAgent: this.generateUserAgent(platform),
      platform,
      appVersion: "5.0 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      vendor: "Google Inc.",
      language,
      languages: [language, language.split("-")[0]],
      timezone,
      locale: language,
      screen: {
        width,
        height,
        availWidth: width,
        availHeight: height - 40,
        colorDepth: 24,
        pixelRatio
      },
      hardware: {
        hardwareConcurrency,
        deviceMemory
      },
      webgl: {
        vendor: platform === "MacIntel" ? "Apple Inc." : "Google Inc.",
        renderer: platform === "MacIntel" ? "Apple GPU" : "ANGLE"
      },
      canvasNoiseSeed: canvasSeed,
      audioNoiseSeed: audioSeed,
      fonts: platform === "MacIntel" 
        ? ["Arial", "Helvetica", "San Francisco", "Geneva"]
        : platform === "Linux x86_64"
        ? ["Ubuntu", "Arial", "DejaVu Sans", "Liberation Sans"]
        : ["Arial", "Times New Roman", "Calibri", "Verdana"],
      webrtcMode: "proxy",
      mediaDevices: {
        audioInput: Math.floor(Math.random() * 2) + 1,
        audioOutput: Math.floor(Math.random() * 2) + 1,
        videoInput: Math.floor(Math.random() * 2) + 1
      }
    };
  }

  private generateUserAgent(platform: string): string {
    const base = "Mozilla/5.0";
    const chromeVersion = "131.0.0.0";

    if (platform === "Win32") {
      return `${base} (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
    }
    if (platform === "MacIntel") {
      return `${base} (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
    }
    if (platform === "Linux x86_64") {
      return `${base} (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
    }
    if (platform === "Linux armv8l") {
      return `${base} (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Mobile Safari/537.36`;
    }

    return `${base} (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
  }

  generateInjectionScript(fingerprint: Fingerprint): string {
    const template = fs.readFileSync(this.templatePath, "utf-8");
    const fingerprintJson = JSON.stringify(fingerprint);
    // The template contains: const FINGERPRINT = /*{{{FINGERPRINT}}}*/ {};
    // Replace that exact declaration regardless of surrounding whitespace.
    const marker = /const FINGERPRINT = \/\*\{\{\{FINGERPRINT\}\}\}\*\/\s*\{\};/;
    if (!marker.test(template)) {
      throw new Error("Fingerprint injection template is missing the FINGERPRINT marker");
    }
    return template.replace(marker, `const FINGERPRINT = ${fingerprintJson};`);
  }

  getPresets(): FingerprintPreset[] {
    return fingerprintPresets;
  }
}
