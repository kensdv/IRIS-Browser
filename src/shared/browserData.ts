/** One browser profile found inside an IRIS harvest zip. */
export interface BrowserDataProfile {
  /** Folder inside the zip, e.g. "Chrome/Default". */
  folder: string;
  browser: string;
  profile: string;
  cookies: number;
  history: number;
  bookmarks: number;
  downloads: number;
  autofill: number;
  cards: number;
  addresses: number;
  extensions: number;
  passwords: number;
  /** True when the profile has a data/ directory IRIS can copy natively. */
  hasData: boolean;
  /** Victim UI locale, e.g. "en-US", read from the browser Preferences. */
  locale?: string;
  /** Full Accept-Language list, e.g. "en-US,en". */
  languages?: string;
  /** IANA timezone when the harvest supplied one. */
  timezone?: string;
  /** UTC offset of the victim machine at harvest time. */
  utcOffsetMinutes?: number;
  /** True when the Google session is device-bound (Chrome 146+ DBSC). */
  boundSession?: boolean;
  /** Browser profile display name from Preferences (e.g. "Person 1"). */
  displayName?: string;
  /** Signed-in Google account name, when the profile has one. */
  accountName?: string;
}

export interface BrowserDataCatalog {
  zipPath: string;
  zipName: string;
  hostname?: string;
  os?: string;
  collectedAt?: string;
  profiles: BrowserDataProfile[];
  /** True when the archive is encrypted and no password was supplied yet. */
  locked?: boolean;
}

export interface BrowserDataImportOptions {
  zipPath: string;
  folder: string;
  profileId: string;
  /** Password for an encrypted harvest zip; used for this import only. */
  password?: string;
  copyHistory?: boolean;
  copyBookmarks?: boolean;
  copyAutofill?: boolean;
  copyExtensions?: boolean;
  copyStorage?: boolean;
  importCookies?: boolean;
}

export interface BrowserDataBulkImportOptions {
  zipPath: string;
  /** Password for an encrypted harvest zip; used for this import only. */
  password?: string;
  /** Import every profile in the zip unless a subset of folders is given. */
  folders?: string[];
  /** Folder/group label; defaults to the manifest hostname or the zip name. */
  groupName?: string;
  copyHistory?: boolean;
  copyBookmarks?: boolean;
  copyAutofill?: boolean;
  copyExtensions?: boolean;
  copyStorage?: boolean;
  importCookies?: boolean;
}

export interface BrowserDataBulkProfileResult {
  profileId: string;
  name: string;
  folder: string;
  browser: string;
  profile: string;
  imported: BrowserDataImportResult;
}

export interface BrowserDataBulkImportResult {
  groupName: string;
  profiles: BrowserDataBulkProfileResult[];
  warnings: string[];
}

/** Picked while creating a profile, imported right after it is saved. */
export interface StagedBrowserData {
  zipPath: string;
  folder: string;
  browser: string;
  profile: string;
  cookies: number;
  history: number;
  bookmarks: number;
  extensions: number;
}

export interface BrowserDataImportResult {
  filesCopied: number;
  bytesCopied: number;
  cookiesAdded: number;
  cookiesUpdated: number;
  cookiesSkipped: number;
  extensionsImported: number;
  history: number;
  bookmarks: number;
  autofill: number;
  cards: number;
  addresses: number;
  passwords: number;
  /** Wallet extensions whose vault/storage was imported (locked, password needed). */
  wallets: string[];
  warnings: string[];
}
