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
  /** Folders, .zip files, or .rar/.7z archives (via 7-Zip) to scan. */
  sources: string[];
  /**
   * Password for encrypted .zip archives. Passed through for one run only;
   * never stored in settings, the profile note, the database or the result.
   */
  password?: string;
  /** Test each cookie set against the platform (slower, only valid sessions import). */
  validate?: boolean;
  /**
   * Import only sets the platform answered as logged in. Requires validate.
   * Structural checks and untested sets are dropped, so a run over sites the
   * validators cannot reach imports nothing.
   */
  requireVerified?: boolean;
  /** Safety cap for the number of files/zip entries read. */
  maxFiles?: number;
  /** Safety cap for online tests. 0 means no cap. */
  maxNetworkTests?: number;
  /** Parallel online tests. */
  concurrency?: number;
  /** Only read files/archives modified after this epoch ms. */
  modifiedAfter?: number;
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
  /** Sets that will be tested online (network platforms, intact sessions). */
  toTest?: number;
  tested: number;
  valid: number;
  imported: number;
  skipped: number;
  /** Wall-clock time since the run started, for an ETA. */
  elapsedMs?: number;
  current?: string;
  message?: string;
}

/** Answer to "can this folder/zip be read, and does it need a password?". */
export interface CookieLogInspectResult {
  sources: Array<{
    source: string;
    kind: "folder" | "zip" | "archive" | "file" | "missing";
    /** Archives inside this source that are encrypted. */
    lockedArchives: string[];
  }>;
  needsPassword: boolean;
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
  /** The short description written onto the profile. */
  note?: string;
  /**
   * True only when the site itself answered as logged in. Structural checks
   * (cookie count, expiry) never set this: a set can pass them and still be
   * dead or behind a security checkpoint.
   */
  verified?: boolean;
}

export interface CookieLogImportResult {
  scannedFiles: number;
  parsedSets: number;
  candidates: number;
  tested: number;
  valid: number;
  /** Of `valid`, the ones the platform actually answered as logged in. */
  verified?: number;
  imported: number;
  skipped: number;
  duplicates: number;
  profiles: CookieLogProfileResult[];
  /** First few hundred de-duplicated sets, for diagnostics and previews. */
  candidatesSummary: CookieLogCandidateSummary[];
  errors: string[];
  /** Archives that could not be read because a password was missing or wrong. */
  needsPassword?: string[];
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
  valid?: boolean;
  /** True only when the platform answered as logged in (not a checkpoint). */
  verified?: boolean;
  reason?: string;
}
