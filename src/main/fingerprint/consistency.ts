import type { Fingerprint } from "@shared/fingerprint";

export interface ConsistencyIssue {
  field: string;
  severity: "error" | "warning";
  message: string;
}

export class ConsistencyEngine {
  validateFingerprint(fp: Fingerprint): ConsistencyIssue[] {
    const issues: ConsistencyIssue[] = [];

    // UA vs platform consistency
    const uaPlatform = this.extractPlatformFromUA(fp.userAgent);
    if (uaPlatform && uaPlatform !== fp.platform) {
      issues.push({
        field: "platform",
        severity: "error",
        message: `UserAgent indicates ${uaPlatform} but platform is ${fp.platform}`
      });
    }

    // Vendor consistency
    if (fp.userAgent.includes("Chrome") && fp.vendor !== "Google Inc.") {
      issues.push({
        field: "vendor",
        severity: "error",
        message: `Chrome UA requires vendor "Google Inc.", got "${fp.vendor}"`
      });
    }

    // Screen size consistency
    const screenMargin = fp.screen.height - fp.screen.availHeight;
    if (screenMargin < 20 || screenMargin > 300) {
      issues.push({
        field: "screen",
        severity: "warning",
        message: `Screen margin (${screenMargin}px) is implausible (expected 20-300px)`
      });
    }

    if (fp.screen.width < fp.screen.availWidth) {
      issues.push({
        field: "screen",
        severity: "error",
        message: `availWidth (${fp.screen.availWidth}) cannot exceed width (${fp.screen.width})`
      });
    }

    if (fp.screen.height < fp.screen.availHeight) {
      issues.push({
        field: "screen",
        severity: "error",
        message: `availHeight (${fp.screen.availHeight}) cannot exceed height (${fp.screen.height})`
      });
    }

    // Hardware consistency
    if (fp.hardware.hardwareConcurrency < 2 || fp.hardware.hardwareConcurrency > 32) {
      issues.push({
        field: "hardwareConcurrency",
        severity: "warning",
        message: `hardwareConcurrency (${fp.hardware.hardwareConcurrency}) is outside typical range (2-32)`
      });
    }

    if (fp.hardware.deviceMemory < 2 || fp.hardware.deviceMemory > 64) {
      issues.push({
        field: "deviceMemory",
        severity: "warning",
        message: `deviceMemory (${fp.hardware.deviceMemory}) is outside typical range (2-64GB)`
      });
    }

    // WebGL renderer vs platform
    if (fp.webgl.renderer.includes("Apple") && fp.platform !== "MacIntel") {
      issues.push({
        field: "webgl.renderer",
        severity: "error",
        message: `Apple GPU detected but platform is ${fp.platform}`
      });
    }

    if (fp.webgl.renderer.includes("NVIDIA") || fp.webgl.renderer.includes("AMD") || fp.webgl.renderer.includes("Intel")) {
      if (fp.platform === "MacIntel") {
        issues.push({
          field: "webgl.renderer",
          severity: "warning",
          message: `Desktop GPU detected on macOS platform (unusual but possible)`
        });
      }
    }

    // Timezone vs language consistency
    const timezoneLanguage = this.extractLanguageFromTimezone(fp.timezone);
    if (timezoneLanguage && !fp.languages.some(l => l.startsWith(timezoneLanguage))) {
      issues.push({
        field: "timezone",
        severity: "warning",
        message: `Timezone ${fp.timezone} suggests language ${timezoneLanguage} but languages are ${fp.languages.join(", ")}`
      });
    }

    // Font set vs platform consistency
    const macOSFonts = ["San Francisco", "Geneva", "Helvetica Neue"];
    const windowsFonts = ["Segoe UI", "Tahoma", "MS Sans Serif"];
    const linuxFonts = ["Ubuntu", "DejaVu Sans", "Liberation Sans", "FreeSans"];
    const androidFonts = ["Roboto", "Noto Sans", "Droid Sans"];

    const hasMacOSFont = fp.fonts.some(f => macOSFonts.includes(f));
    const hasWindowsFont = fp.fonts.some(f => windowsFonts.includes(f));
    const hasLinuxFont = fp.fonts.some(f => linuxFonts.includes(f));
    const hasAndroidFont = fp.fonts.some(f => androidFonts.includes(f));

    if (fp.platform === "Win32" && hasMacOSFont) {
      issues.push({
        field: "fonts",
        severity: "error",
        message: `macOS-specific fonts (${macOSFonts.filter(f => fp.fonts.includes(f)).join(", ")}) on Windows platform`
      });
    }

    if (fp.platform === "MacIntel" && hasWindowsFont) {
      issues.push({
        field: "fonts",
        severity: "error",
        message: `Windows-specific fonts (${windowsFonts.filter(f => fp.fonts.includes(f)).join(", ")}) on macOS platform`
      });
    }

    if (fp.platform === "Linux x86_64" && hasMacOSFont) {
      issues.push({
        field: "fonts",
        severity: "error",
        message: `macOS-specific fonts (${macOSFonts.filter(f => fp.fonts.includes(f)).join(", ")}) on Linux platform`
      });
    }

    if (fp.platform === "Linux armv8l" && !hasAndroidFont) {
      issues.push({
        field: "fonts",
        severity: "warning",
        message: `Android platform missing typical Android fonts (Roboto, Noto Sans, Droid Sans)`
      });
    }

    // Pixel ratio vs platform
    if (fp.screen.pixelRatio === 2 && fp.platform === "Win32") {
      issues.push({
        field: "pixelRatio",
        severity: "warning",
        message: `Pixel ratio 2 on Windows (unusual, typically 1)`
      });
    }

    if (fp.screen.pixelRatio === 1 && fp.platform === "MacIntel") {
      issues.push({
        field: "pixelRatio",
        severity: "warning",
        message: `Pixel ratio 1 on macOS (unusual, typically 2)`
      });
    }

    if (fp.screen.pixelRatio === 3 && fp.platform !== "Linux armv8l") {
      issues.push({
        field: "pixelRatio",
        severity: "warning",
        message: `Pixel ratio 3 on non-mobile platform (unusual)`
      });
    }

    // Locale vs language
    if (!fp.languages.includes(fp.locale)) {
      issues.push({
        field: "locale",
        severity: "warning",
        message: `Locale ${fp.locale} not in languages list ${fp.languages.join(", ")}`
      });
    }

    return issues;
  }

  private extractPlatformFromUA(ua: string): string | null {
    if (ua.includes("Windows")) return "Win32";
    if (ua.includes("Macintosh") || ua.includes("Mac OS X")) return "MacIntel";
    if (ua.includes("Linux") && ua.includes("Android")) return "Linux armv8l";
    if (ua.includes("Linux")) return "Linux x86_64";
    return null;
  }

  private extractLanguageFromTimezone(timezone: string): string | null {
    const timezoneMap: Record<string, string> = {
      "America/New_York": "en",
      "America/Chicago": "en",
      "America/Denver": "en",
      "America/Los_Angeles": "en",
      "Europe/London": "en",
      "Europe/Paris": "fr",
      "Europe/Berlin": "de",
      "Asia/Tokyo": "ja",
      "Asia/Shanghai": "zh",
      "Australia/Sydney": "en"
    };
    return timezoneMap[timezone] || null;
  }

  calculateScore(issues: ConsistencyIssue[]): number {
    if (issues.length === 0) return 100;
    
    const errorWeight = 20;
    const warningWeight = 5;
    
    let deductions = 0;
    for (const issue of issues) {
      if (issue.severity === "error") {
        deductions += errorWeight;
      } else {
        deductions += warningWeight;
      }
    }
    
    return Math.max(0, 100 - deductions);
  }
}
