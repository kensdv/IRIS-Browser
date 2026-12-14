import type { Fingerprint } from "@shared/fingerprint";

/** First tag of an Accept-Language style list, e.g. "en-US,en" -> "en-US". */
export function firstLanguage(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const first = value.split(",")[0]?.trim();
  if (!first) return undefined;
  // Chrome sometimes stores a q-weight: "en-US,en;q=0.9".
  const tag = first.split(";")[0]?.trim();
  return tag || undefined;
}

/**
 * Read the victim's UI language from a Chromium Preferences object.
 * `accept_languages` is what navigator.language reports; `app_locale` is the
 * UI language and is used as a fallback for older profiles.
 */
export function localeFromPreferences(
  preferences: any
): { locale: string; languages: string } | undefined {
  const intl = preferences?.intl;
  if (!intl) return undefined;
  const locale =
    firstLanguage(intl.accept_languages) ||
    firstLanguage(intl.selected_languages) ||
    firstLanguage(intl.app_locale);
  if (!locale) return undefined;
  const list =
    (typeof intl.accept_languages === "string" && intl.accept_languages) ||
    (typeof intl.selected_languages === "string" && intl.selected_languages) ||
    locale;
  return { locale, languages: list };
}

/** Keep the victim's full Accept-Language list, in the same order. */
export function applyLanguageList(fingerprint: Fingerprint, value?: string): Fingerprint {
  if (!value) return fingerprint;
  const tags = value
    .split(",")
    .map((tag) => tag.split(";")[0]?.trim())
    .filter(Boolean);
  if (tags.length === 0) return fingerprint;
  fingerprint.language = tags[0];
  fingerprint.locale = tags[0];
  fingerprint.languages = tags.filter((tag, index) => tags.indexOf(tag) === index);
  return fingerprint;
}

/** True when a Google session carries Chrome's device-bound (DBSC) cookie. */
export function isBoundGoogleSession(cookies: any[]): boolean {
  return cookies.some(
    (cookie) =>
      cookie &&
      /^__Secure-[13]PSIDRTS$/i.test(String(cookie.name || "")) &&
      /(^|\.)google\.com$/i.test(String(cookie.domain || cookie.host || ""))
  );
}

// Fallback when the harvest has no IANA timezone: pick a representative zone
// for the victim's UTC offset. DST shifts are close enough for a profile whose
// language/country already match.
const OFFSET_TIMEZONES: Record<number, string> = {
  [-600]: "Pacific/Honolulu",
  [-540]: "America/Anchorage",
  [-480]: "America/Los_Angeles",
  [-420]: "America/Denver",
  [-360]: "America/Chicago",
  [-300]: "America/New_York",
  [-240]: "America/Halifax",
  [-180]: "America/Sao_Paulo",
  [0]: "Europe/London",
  [60]: "Europe/Paris",
  [120]: "Europe/Athens",
  [180]: "Europe/Moscow",
  [240]: "Asia/Dubai",
  [270]: "Asia/Kabul",
  [330]: "Asia/Kolkata",
  [345]: "Asia/Kathmandu",
  [360]: "Asia/Dhaka",
  [420]: "Asia/Bangkok",
  [480]: "Asia/Shanghai",
  [540]: "Asia/Tokyo",
  [570]: "Australia/Adelaide",
  [600]: "Australia/Sydney",
  [660]: "Pacific/Noumea",
  [720]: "Pacific/Auckland"
};

export function timezoneForOffset(minutes?: number): string | undefined {
  if (typeof minutes !== "number" || !Number.isFinite(minutes)) return undefined;
  const rounded = Math.round(minutes / 15) * 15;
  return OFFSET_TIMEZONES[rounded] || OFFSET_TIMEZONES[Math.round(minutes / 60) * 60];
}

/** Keep the generated machine coherent with the victim's operating system. */
export function applySourceOs(fingerprint: Fingerprint, os?: string): Fingerprint {
  const name = (os || "windows").toLowerCase();
  if (name === "macos") {
    fingerprint.platform = "MacIntel";
    fingerprint.userAgent =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    fingerprint.appVersion =
      "5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    fingerprint.screen.pixelRatio = 2;
    fingerprint.webgl = { vendor: "Apple Inc.", renderer: "Apple GPU" };
    fingerprint.fonts = ["Arial", "Helvetica", "San Francisco", "Geneva"];
  } else if (name === "linux") {
    fingerprint.platform = "Linux x86_64";
    fingerprint.userAgent =
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    fingerprint.appVersion =
      "5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    fingerprint.webgl = {
      vendor: "Google Inc.",
      renderer: "ANGLE (Mesa, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)"
    };
    fingerprint.fonts = ["Ubuntu", "Arial", "DejaVu Sans", "Liberation Sans"];
  } else {
    fingerprint.platform = "Win32";
    fingerprint.userAgent =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    fingerprint.appVersion =
      "5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    fingerprint.screen.pixelRatio = 1;
    fingerprint.webgl = {
      vendor: "Google Inc.",
      renderer: "ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0)"
    };
    fingerprint.fonts = ["Arial", "Times New Roman", "Calibri", "Verdana"];
  }
  return fingerprint;
}
