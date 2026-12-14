export interface ParsedCookie {
  domain: string;
  name: string;
  value: string;
  path: string;
  expires?: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "strict" | "lax" | "none";
}

export interface ImportResult {
  cookies: ParsedCookie[];
  format: string;
  skipped: number;
  conflicts: number;
}

/** Platforms we can recognise from a cookie set or its filename. */
export type CookiePlatform =
  | "facebook"
  | "tiktok"
  | "instagram"
  | "twitter"
  | "google"
  | "youtube"
  | "linkedin"
  | "reddit"
  | "discord"
  | "snapchat"
  | "telegram"
  | "spotify"
  | "netflix"
  | "amazon"
  | "github"
  | "microsoft"
  | "apple"
  | "pinterest"
  | "twitch"
  | "whatsapp"
  | "unknown";

export interface CookieLogImportOptions {
  /** Folders and/or .zip files to scan. */
  sources: string[];
  /** Test each cookie set against the platform (slower, only valid sessions import). */
  validate?: boolean;
  /** Safety cap for the number of files/zip entries read. */
  maxFiles?: number;
  /** Safety cap for online tests. 0 means no cap. */
  maxNetworkTests?: number;
  /** Parallel online tests. */
  concurrency?: number;
  /** Optional platform allow-list. */
  platforms?: CookiePlatform[];
  /** Scan and test without creating profiles. */
  dryRun?: boolean;
  /** Receives throttled progress while the import runs. */
  onProgress?: (event: CookieLogProgress) => void;
}

export interface CookieLogProgress {
  phase: "scan" | "validate" | "import" | "done";
  scanned: number;
  candidates: number;
  tested: number;
  valid: number;
  imported: number;
  skipped: number;
  current?: string;
  message?: string;
}

export interface CookieLogProfileResult {
  id: string;
  name: string;
  platform: CookiePlatform;
  account?: string;
  country?: string;
  timezone?: string;
  locale?: string;
  cookieCount: number;
  source: string;
  icon: string;
}

export interface CookieLogImportResult {
  scannedFiles: number;
  parsedSets: number;
  candidates: number;
  tested: number;
  valid: number;
  imported: number;
  skipped: number;
  duplicates: number;
  profiles: CookieLogProfileResult[];
  errors: string[];
  aborted?: boolean;
}

/** A parsed, de-duplicated cookie set ready to become a profile. */
export interface CookieLogCandidateSummary {
  platform: CookiePlatform;
  account?: string;
  displayName: string;
  country?: string;
  cookieCount: number;
  source: string;
  expiresAt?: number;
  requiredPresent: boolean;
}
