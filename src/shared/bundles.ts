export interface BundleManifest {
  formatVersion: number;
  exportedAt: number;
  appVersion: string;
  profile: {
    name: string;
    note?: string;
    startUrl?: string;
    startUrls?: string[];
    bookmarks?: unknown;
    storage?: unknown;
    extensions?: unknown;
    icon?: string;
    flags?: string;
    sourceBrowser?: string;
    sourceOs?: string;
  };
  fingerprint?: any;
  proxy?: {
    label: string;
    type: "http" | "https" | "socks4" | "socks5";
    host: string;
    port: number;
    username?: string;
    password?: string;
  };
  cookieCount: number;
  hasCredentials: boolean;
}

export interface BundleMeta {
  checksums: {
    manifest: string;
    cookies: string;
  };
}

export interface BundleExportOptions {
  includeCookies: boolean;
  includeProxyCredentials: boolean;
  passphrase?: string;
}

export interface BundleImportResult {
  manifest: BundleManifest;
  cookies: any[];
  meta: BundleMeta;
  valid: boolean;
  errors: string[];
}
