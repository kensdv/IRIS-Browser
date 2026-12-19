import fs from "fs";
import path from "path";
import type { Fingerprint, FingerprintPreset, FingerprintMode, FingerprintGeo } from "@shared/fingerprint";
import { fingerprintPresets } from "./presets";

/** Shape accepted by CDP Network.setUserAgentOverride. */
export interface UserAgentOverride {
  userAgent: string;
  acceptLanguage: string;
  platform: string;
  userAgentMetadata: {
    brands: Array<{ brand: string; version: string }>;
    fullVersionList: Array<{ brand: string; version: string }>;
    fullVersion?: string;
    platform: string;
    platformVersion: string;
    architecture: string;
    model: string;
    mobile: boolean;
    bitness: string;
    wow64: boolean;
    formFactors?: string[];
  };
}

export class FingerprintGenerator {
  private templatePath: string;

  constructor() {
    this.templatePath = path.join(__dirname, "inject.template.js");
  }

  generate(
    mode: FingerprintMode,
    presetId?: string,
    manualFingerprint?: Fingerprint,
    geo?: FingerprintGeo
  ): Fingerprint {
    if (mode === "preset" && presetId) {
      const preset = fingerprintPresets.find((p) => p.id === presetId);
      if (!preset) {
        throw new Error(`Preset ${presetId} not found`);
      }
      return this.applyGeo(JSON.parse(JSON.stringify(preset.fingerprint)), geo);
    }

    if (mode === "random") {
      // A Quick Profile generates its fingerprint once and stores it. Reuse
      // that stored identity on every launch; regenerating here would throw
      // away the country/timezone the user picked and hand the profile a new
      // machine identity each time, which is itself a flag.
      if (manualFingerprint) {
        return this.applyGeo(JSON.parse(JSON.stringify(manualFingerprint)), geo);
      }
      return this.applyGeo(this.generateRandom(), geo);
    }

    // Imported profiles (.irisport) use "remote" with the fingerprint stored
    // in the profile row. Treat it like a manual fingerprint so the imported
    // machine identity is preserved instead of failing to launch.
    if ((mode === "manual" || mode === "remote") && manualFingerprint) {
      return this.applyGeo(JSON.parse(JSON.stringify(manualFingerprint)), geo);
    }

    if (mode === "remote") {
      return this.applyGeo(this.generateRandom(), geo);
    }

    throw new Error("Invalid fingerprint mode");
  }

  /**
   * A single realistic desktop machine (Windows Chrome), used for imported
   * cookie sessions.
   *
   * Cookie logs were minted on someone's real device. A random OS draw (Linux
   * on a session created on Windows, Android UA with a desktop screen) reads as
   * "new device" to Facebook and friends, which then refuses the session. One
   * stable, coherent device per profile — with the cookie's country pinned —
   * looks like the machine that created the cookies.
   */
  generatePinned(geo?: FingerprintGeo): Fingerprint {
    const base: Fingerprint = {
      fingerprintVersion: 2,
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      platform: "Win32",
      appVersion: "5.0 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      vendor: "Google Inc.",
      language: "en-US",
      languages: ["en-US", "en"],
      timezone: "America/New_York",
      locale: "en-US",
      screen: {
        width: 1920,
        height: 1080,
        availWidth: 1920,
        availHeight: 1040,
        colorDepth: 24,
        pixelRatio: 1
      },
      hardware: {
        hardwareConcurrency: 8,
        deviceMemory: 8
      },
      webgl: {
        vendor: "Google Inc.",
        renderer: "ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0)"
      },
      canvasNoiseSeed: Math.floor(Math.random() * 100000),
      audioNoiseSeed: Math.floor(Math.random() * 100000),
      fonts: ["Arial", "Times New Roman", "Calibri", "Verdana"],
      webrtcMode: "proxy",
      mediaDevices: {
        audioInput: 1,
        audioOutput: 1,
        videoInput: 1
      }
    };
    return this.applyGeo(base, geo);
  }

  /**
   * Pin the fingerprint to the user's chosen country/timezone. Locale drives
   * language, locale and the languages list together so analyzers never see a
   * "en-US navigator, de-DE Intl" mismatch.
   */
  private applyGeo(fingerprint: Fingerprint, geo?: FingerprintGeo): Fingerprint {
    if (!geo) return fingerprint;
    if (geo.timezone) fingerprint.timezone = geo.timezone;
    if (geo.locale) {
      fingerprint.language = geo.locale;
      fingerprint.locale = geo.locale;
      const base = geo.locale.split("-")[0];
      fingerprint.languages = [geo.locale, base].filter(Boolean);
    }
    return fingerprint;
  }

  private generateRandom(): Fingerprint {
    // Pick one coherent machine rather than drawing OS, locale, timezone,
    // GPU, fonts and screen independently. Independent draws produced
    // impossible combinations (German locale in Tokyo, Apple GPU on Win32,
    // 1366x1440 screens) that fingerprinters flag immediately.
    const machines: Array<{
      platform: string;
      timezone: string;
      language: string;
      width: number;
      height: number;
      pixelRatio: number;
      vendor: string;
      renderer: string;
      fonts: string[];
    }> = [
      {
        platform: "Win32",
        timezone: "America/New_York",
        language: "en-US",
        width: 1920,
        height: 1080,
        pixelRatio: 1,
        vendor: "Google Inc.",
        renderer: "ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0)",
        fonts: ["Arial", "Times New Roman", "Calibri", "Verdana", "Segoe UI"]
      },
      {
        platform: "Win32",
        timezone: "Europe/Berlin",
        language: "de-DE",
        width: 2560,
        height: 1440,
        pixelRatio: 1,
        vendor: "Google Inc.",
        renderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)",
        fonts: ["Arial", "Times New Roman", "Calibri", "Verdana", "Segoe UI"]
      },
      {
        platform: "Win32",
        timezone: "Europe/London",
        language: "en-GB",
        width: 1920,
        height: 1080,
        pixelRatio: 1,
        vendor: "Google Inc.",
        renderer: "ANGLE (AMD, AMD Radeon RX 580 Direct3D11 vs_5_0 ps_5_0)",
        fonts: ["Arial", "Times New Roman", "Calibri", "Verdana", "Segoe UI"]
      },
      {
        platform: "MacIntel",
        timezone: "America/Los_Angeles",
        language: "en-US",
        width: 2560,
        height: 1440,
        pixelRatio: 2,
        vendor: "Apple Inc.",
        renderer: "Apple GPU",
        fonts: ["SF Pro Display", "Helvetica Neue", "Arial", "Times New Roman"]
      },
      {
        platform: "MacIntel",
        timezone: "Europe/Paris",
        language: "fr-FR",
        width: 1440,
        height: 900,
        pixelRatio: 2,
        vendor: "Apple Inc.",
        renderer: "Apple GPU",
        fonts: ["SF Pro Display", "Helvetica Neue", "Arial", "Times New Roman"]
      },
      {
        platform: "Linux x86_64",
        timezone: "Europe/Paris",
        language: "fr-FR",
        width: 1920,
        height: 1080,
        pixelRatio: 1,
        vendor: "Mesa",
        renderer: "ANGLE (AMD Radeon RX 580)",
        fonts: ["Ubuntu", "DejaVu Sans", "Liberation Sans"]
      },
      {
        platform: "Linux x86_64",
        timezone: "Asia/Tokyo",
        language: "ja-JP",
        width: 1920,
        height: 1080,
        pixelRatio: 1,
        vendor: "Google Inc.",
        renderer: "ANGLE (Intel, Mesa Intel(R) UHD Graphics 620)",
        fonts: ["Noto Sans CJK JP", "DejaVu Sans", "Liberation Sans"]
      },
      {
        platform: "Linux armv8l",
        timezone: "America/New_York",
        language: "en-US",
        width: 1920,
        height: 1080,
        pixelRatio: 1,
        vendor: "Mesa",
        renderer: "ANGLE (ARM, Mali-G78)",
        fonts: ["Ubuntu", "DejaVu Sans", "Liberation Sans"]
      }
    ];

    const machine = machines[Math.floor(Math.random() * machines.length)];
    const { platform, timezone, language } = machine;
    const hardwareConcurrency = [4, 6, 8, 12, 16][Math.floor(Math.random() * 5)];
    const deviceMemory = platform === "MacIntel"
      ? [8, 16][Math.floor(Math.random() * 2)]
      : [4, 8, 16, 32][Math.floor(Math.random() * 4)];

    const width = machine.width;
    const height = machine.height;
    const pixelRatio = machine.pixelRatio;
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
        availHeight: height - (platform === "MacIntel" ? 25 : 40),
        colorDepth: 24,
        pixelRatio
      },
      hardware: {
        hardwareConcurrency,
        deviceMemory
      },
      webgl: {
        vendor: machine.vendor,
        renderer: machine.renderer
      },
      canvasNoiseSeed: canvasSeed,
      audioNoiseSeed: audioSeed,
      fonts: machine.fonts,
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
      return `${base} (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
    }

    return `${base} (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
  }

  /**
   * Make a fingerprint internally consistent before it reaches the browser.
   *
   * Stored profiles can carry mismatched language/locale values, an empty
   * languages array, or a Chrome version that no longer matches the engine.
   * Those disagreements are visible to analyzers, so normalize them here.
   */
  normalize(fingerprint: Fingerprint, engineVersion?: string): Fingerprint {
    const next = JSON.parse(JSON.stringify(fingerprint)) as Fingerprint;

    let language = (next.language || "").trim();
    let languages = Array.isArray(next.languages)
      ? next.languages.map((value) => (value || "").trim()).filter(Boolean)
      : [];

    if (!language && languages.length > 0) language = languages[0];
    if (!language) language = (next.locale || "en-US").trim() || "en-US";
    if (languages.length === 0) {
      languages = [language, language.split("-")[0]].filter(Boolean);
    }
    if (!languages.includes(language)) {
      languages = [language, ...languages];
    }
    // A language list with duplicates (e.g. ["en-US", "en-US"]) is itself a
    // signal; keep the first occurrence of each tag.
    languages = languages.filter((tag, index) => languages.indexOf(tag) === index);

    next.language = language;
    next.languages = languages;
    next.locale = language;

    if (engineVersion) {
      const major = engineVersion.split(".")[0];
      if (major) {
        next.engineVersion = engineVersion;
        next.userAgent = next.userAgent.replace(/Chrome\/[\d.]+/g, `Chrome/${major}.0.0.0`);
        next.appVersion = next.appVersion.replace(/Chrome\/[\d.]+/g, `Chrome/${major}.0.0.0`);
      }
    }

    return next;
  }

  /**
   * Build the CDP user-agent override that keeps HTTP headers, Client Hints
   * and the JS navigator values describing the same machine.
   */
  buildUserAgentOverride(fingerprint: Fingerprint, engineVersion?: string): UserAgentOverride {
    const platform = fingerprint.platform || "Win32";
    const isMac = platform === "MacIntel";
    const isAndroid = platform === "Linux armv8l";
    const isLinux = !isMac && !isAndroid && platform.startsWith("Linux");

    const platformName = isMac ? "macOS" : isAndroid ? "Android" : isLinux ? "Linux" : "Windows";
    const platformVersion = isMac ? "14.0.0" : isAndroid ? "14.0.0" : isLinux ? "6.5.0" : "10.0.0";
    const architecture = isMac || isAndroid ? "arm" : "x86";
    const mobile = isAndroid;

    const uaVersion = (fingerprint.userAgent.match(/Chrome\/(\d+)/) || [])[1] || "131";
    const fullVersion = engineVersion || `${uaVersion}.0.0.0`;

    const brands = [
      { brand: "Chromium", version: uaVersion },
      { brand: "Not.A/Brand", version: "24" },
      { brand: "Google Chrome", version: uaVersion }
    ];
    const fullVersionList = brands.map((brand) => ({
      brand: brand.brand,
      version: brand.brand === "Not.A/Brand" ? "24.0.0.0" : fullVersion
    }));

    return {
      userAgent: fingerprint.userAgent,
      acceptLanguage: fingerprint.languages.join(","),
      platform: platformName,
      userAgentMetadata: {
        brands,
        fullVersionList,
        fullVersion,
        platform: platformName,
        platformVersion,
        architecture,
        model: "",
        mobile,
        bitness: "64",
        wow64: false,
        formFactors: mobile ? ["Mobile"] : ["Desktop"]
      }
    };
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
