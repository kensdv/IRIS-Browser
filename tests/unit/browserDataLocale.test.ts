import { describe, it, expect } from "vitest";
import {
  applyLanguageList,
  applySourceOs,
  firstLanguage,
  isBoundGoogleSession,
  localeForOffset,
  localeForTimezone,
  localeFromFirefoxPrefs,
  localeFromPreferences,
  timezoneForOffset
} from "../../src/main/browserData/locale";
import type { Fingerprint } from "../../src/shared/fingerprint";

function fingerprint(): Fingerprint {
  return {
    fingerprintVersion: 2,
    userAgent: "",
    platform: "Win32",
    appVersion: "",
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
    hardware: { hardwareConcurrency: 8, deviceMemory: 8 },
    webgl: { vendor: "", renderer: "" },
    canvasNoiseSeed: 1,
    audioNoiseSeed: 2,
    fonts: [],
    webrtcMode: "proxy",
    mediaDevices: { audioInput: 1, audioOutput: 1, videoInput: 1 }
  };
}

describe("browser data locale import", () => {
  it("takes the first Accept-Language tag", () => {
    expect(firstLanguage("de-DE,de;q=0.9,en;q=0.8")).toBe("de-DE");
    expect(firstLanguage("fr-FR")).toBe("fr-FR");
    expect(firstLanguage("")).toBeUndefined();
    expect(firstLanguage(undefined)).toBeUndefined();
  });

  it("reads the victim's language from Preferences", () => {
    expect(localeFromPreferences({ intl: { accept_languages: "pt-BR,pt,en" } })).toEqual({
      locale: "pt-BR",
      languages: "pt-BR,pt,en"
    });
    expect(localeFromPreferences({ intl: { selected_languages: "ja-JP,ja" } })).toEqual({
      locale: "ja-JP",
      languages: "ja-JP,ja"
    });
    // Older Chrome profiles only have app_locale.
    expect(localeFromPreferences({ intl: { app_locale: "de-DE" } })).toEqual({
      locale: "de-DE",
      languages: "de-DE"
    });
    expect(localeFromPreferences({})).toBeUndefined();
    expect(localeFromPreferences(null)).toBeUndefined();
  });

  it("detects a device-bound Google session", () => {
    expect(
      isBoundGoogleSession([
        { name: "__Secure-1PSIDRTS", domain: ".google.com" },
        { name: "SID", domain: ".google.com" }
      ])
    ).toBe(true);
    expect(
      isBoundGoogleSession([{ name: "__Secure-3PSIDRTS", host: "accounts.google.com" }])
    ).toBe(true);
    expect(isBoundGoogleSession([{ name: "__Secure-1PSIDTS", domain: ".google.com" }])).toBe(false);
    expect(isBoundGoogleSession([{ name: "__Secure-1PSIDRTS", domain: ".example.com" }])).toBe(false);
  });

  it("maps a UTC offset to a representative timezone", () => {
    expect(timezoneForOffset(-300)).toBe("America/New_York");
    expect(timezoneForOffset(-480)).toBe("America/Los_Angeles");
    expect(timezoneForOffset(330)).toBe("Asia/Kolkata");
    expect(timezoneForOffset(0)).toBe("Europe/London");
    expect(timezoneForOffset(undefined)).toBeUndefined();
  });

  it("reads Firefox locale prefs and falls back to the harvest offset", () => {
    const prefs = [
      'user_pref("intl.accept_languages", "pt-BR, pt, en-US");',
      'user_pref("general.useragent.locale", "pt-BR");'
    ].join("\n");
    expect(localeFromFirefoxPrefs(prefs)).toEqual({
      locale: "pt-BR",
      languages: "pt-BR, pt, en-US"
    });
    expect(localeFromFirefoxPrefs("")).toBeUndefined();
    expect(localeFromFirefoxPrefs('user_pref("intl.accept_languages", "de-DE, de");')).toEqual({
      locale: "de-DE",
      languages: "de-DE, de"
    });

    expect(localeForOffset(-480)).toBe("en-US");
    expect(localeForOffset(540)).toBe("ja-JP");
    expect(localeForOffset(undefined)).toBeUndefined();
    expect(localeForTimezone("America/Los_Angeles")).toBe("en-US");
    expect(localeForTimezone("Europe/Berlin")).toBe("de-DE");
    expect(localeForTimezone("Unknown/Zone")).toBeUndefined();
  });

  it("keeps the victim's language list in order", () => {
    const fp = applyLanguageList(fingerprint(), "pt-BR,pt;q=0.9,en");
    expect(fp.language).toBe("pt-BR");
    expect(fp.locale).toBe("pt-BR");
    expect(fp.languages).toEqual(["pt-BR", "pt", "en"]);
  });

  it("aligns the generated machine with the victim OS", () => {
    const mac = applySourceOs(fingerprint(), "macos");
    expect(mac.platform).toBe("MacIntel");
    expect(mac.userAgent).toContain("Macintosh");
    expect(mac.screen.pixelRatio).toBe(2);

    const linux = applySourceOs(fingerprint(), "linux");
    expect(linux.platform).toBe("Linux x86_64");
    expect(linux.userAgent).toContain("X11; Linux x86_64");

    const windows = applySourceOs(fingerprint(), "windows");
    expect(windows.platform).toBe("Win32");
    expect(windows.userAgent).toContain("Windows NT 10.0");
  });
});
