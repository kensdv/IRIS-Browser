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

/** Read Firefox's intl.accept_languages / general.useragent.locale prefs. */
export function localeFromFirefoxPrefs(
  text: string | undefined
): { locale: string; languages: string } | undefined {
  if (!text) return undefined;
  const languagesMatch = text.match(/user_pref\("intl\.accept_languages",\s*"([^"]*)"\)/);
  const localeMatch = text.match(/user_pref\("general\.useragent\.locale",\s*"([^"]*)"\)/);
  const languages = languagesMatch?.[1];
  const locale = firstLanguage(localeMatch?.[1]) || firstLanguage(languages);
  if (!locale) return undefined;
  return { locale, languages: languages || locale };
}

/**
 * Default locale for a UTC offset. Used only when the harvest has no browser
 * Preferences (Firefox with an empty prefs.js, old v2.0 zips). Picking a
 * random locale here was how a US profile ended up reporting ja-JP/zh-CN.
 */
const OFFSET_LOCALES: Record<number, string> = {
  [-600]: "en-US",
  [-540]: "en-US",
  [-480]: "en-US",
  [-420]: "en-US",
  [-360]: "en-US",
  [-300]: "en-US",
  [-240]: "en-US",
  [-180]: "pt-BR",
  0: "en-GB",
  60: "fr-FR",
  120: "de-DE",
  180: "ru-RU",
  240: "en-AE",
  270: "en-AE",
  330: "en-IN",
  345: "en-IN",
  360: "en-US",
  420: "th-TH",
  480: "zh-CN",
  540: "ja-JP",
  570: "en-AU",
  600: "en-AU",
  660: "en-NZ",
  720: "en-NZ"
};

export function localeForOffset(minutes?: number): string | undefined {
  if (typeof minutes !== "number" || !Number.isFinite(minutes)) return undefined;
  const rounded = Math.round(minutes / 15) * 15;
  return OFFSET_LOCALES[rounded] || OFFSET_LOCALES[Math.round(minutes / 60) * 60];
}

const TIMEZONE_LOCALES: Array<[RegExp, string]> = [
  [/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Honolulu|Detroit|Indiana|Boise|Juneau|Nome|Sitka|Adak|Yakutat|Metlakatla)/i, "en-US"],
  [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Whitehorse|Yellowknife|Moncton|Goose_Bay|Glace_Bay|Thunder_Bay|Iqaluit|Coral_Harbour|Atikokan|Rainy_River|Resolute|Rankin_Inlet|Cambridge_Bay|Dawson_Creek|Fort_Nelson|Creston|Inuvik|Fort_Wayne|Kentucky|Louisville|Montreal|Nipigon|Pangnirtung|Swift_Current)/i, "en-CA"],
  [/^America\/(Mexico_City|Cancun|Merida|Monterrey|Matamoros|Chihuahua|Ojinaga|Mazatlan|Bahia_Banderas|Hermosillo|Tijuana)/i, "es-MX"],
  [/^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Maceio|Belem|Cuiaba|Campo_Grande|Manaus|Porto_Velho|Boa_Vista|Rio_Branco|Eirunepe|Araguaina|Santarem|Macapa|Noronha)/i, "pt-BR"],
  [/^America\/(Argentina|Buenos_Aires|Cordoba|Mendoza|Rosario|Catamarca|Jujuy|La_Rioja|Rio_Gallegos|Salta|San_Juan|San_Luis|Tucuman|Ushuaia)/i, "es-AR"],
  [/^America\/(Santiago|Punta_Arenas)/i, "es-CL"],
  [/^America\/(Bogota|Lima|Guayaquil|Caracas|La_Paz|Asuncion|Montevideo)/i, "es-CO"],
  [/^Europe\/(London|Belfast|Guernsey|Isle_of_Man|Jersey)/i, "en-GB"],
  [/^Europe\/(Dublin)/i, "en-IE"],
  [/^Europe\/(Paris|Monaco)/i, "fr-FR"],
  [/^Europe\/(Berlin|Busingen|Vienna|Zurich|Amsterdam|Brussels|Luxembourg)/i, "de-DE"],
  [/^Europe\/(Copenhagen)/i, "da-DK"],
  [/^Europe\/(Oslo)/i, "nb-NO"],
  [/^Europe\/(Stockholm)/i, "sv-SE"],
  [/^Europe\/(Prague|Bratislava)/i, "cs-CZ"],
  [/^Europe\/(Budapest)/i, "hu-HU"],
  [/^Europe\/(Warsaw)/i, "pl-PL"],
  [/^Europe\/(Ljubljana|Zagreb|Sarajevo|Belgrade|Podgorica|Skopje|Tirane)/i, "en-GB"],
  [/^Europe\/(Andorra|Vaduz|San_Marino|Vatican)/i, "it-IT"],
  [/^Europe\/(Madrid|Canary|Ceuta|Melilla)/i, "es-ES"],
  [/^Europe\/(Rome|Malta)/i, "it-IT"],
  [/^Europe\/(Lisbon|Azores|Madeira)/i, "pt-PT"],
  [/^Europe\/(Athens|Bucharest|Sofia|Helsinki|Tallinn|Riga|Vilnius|Kyiv|Kiev|Chisinau|Istanbul|Nicosia)/i, "en-GB"],
  [/^Europe\/(Moscow|Volgograd|Kirov|Samara|Saratov|Astrakhan|Ulyanovsk|Kaliningrad|Minsk|Simferopol)/i, "ru-RU"],
  [/^Asia\/(Tokyo|Seoul|Pyongyang)/i, "ja-JP"],
  [/^Asia\/(Shanghai|Chongqing|Harbin|Urumqi|Hong_Kong|Macau|Taipei)/i, "zh-CN"],
  [/^Asia\/(Kolkata|Calcutta|Dhaka|Karachi|Kathmandu|Colombo|Yangon|Bangkok|Ho_Chi_Minh|Phnom_Penh|Vientiane|Jakarta|Pontianak|Makassar|Jayapura|Kuala_Lumpur|Kuching|Manila|Singapore|Brunei|Dili)/i, "en-IN"],
  [/^Asia\/(Dubai|Muscat|Riyadh|Kuwait|Qatar|Bahrain|Baghdad|Tehran|Jerusalem|Beirut|Amman|Damascus|Aden)/i, "en-AE"],
  [/^Australia\/(Sydney|Melbourne|Brisbane|Adelaide|Perth|Hobart|Darwin|Eucla|Lord_Howe)/i, "en-AU"],
  [/^Pacific\/(Auckland|Chatham)/i, "en-NZ"],
  [/^Africa\/(Johannesburg|Cairo|Lagos|Nairobi|Accra|Abidjan|Casablanca|Tunis|Algiers|Tripoli|Khartoum|Addis_Ababa|Dar_es_Salaam|Kampala|Kigali|Harare|Lusaka|Maputo|Windhoek|Gaborone|Maseru|Mbabane|Port_Louis|Antananarivo|Djibouti|Mogadishu)/i, "en-ZA"]
];

export function localeForTimezone(timezone?: string): string | undefined {
  if (!timezone) return undefined;
  for (const [pattern, locale] of TIMEZONE_LOCALES) {
    if (pattern.test(timezone)) return locale;
  }
  return undefined;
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
