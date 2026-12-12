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
}

export interface BrowserDataCatalog {
  zipPath: string;
  zipName: string;
  hostname?: string;
  collectedAt?: string;
  profiles: BrowserDataProfile[];
}

export interface BrowserDataImportOptions {
  zipPath: string;
  folder: string;
  profileId: string;
  copyHistory?: boolean;
  copyBookmarks?: boolean;
  copyAutofill?: boolean;
  copyExtensions?: boolean;
  copyStorage?: boolean;
  importCookies?: boolean;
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
  warnings: string[];
}
