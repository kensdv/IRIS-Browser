export interface IrisportManifest {
  formatVersion: string;
  exportedAt: number;
  sourceBrowser: string;
  sourceOS: string;
  sourceProfileName: string;
  machineHostname: string;
  cookieCount: number;
  isEncrypted: boolean;
}

export interface IrisportMeta {
  cookiesChecksum: string;
  localStorageChecksum: string;
  fingerprintChecksum: string;
}

export interface IrisportProxy {
  label: string;
  type: "http" | "https" | "socks4" | "socks5";
  host: string;
  port: number;
  username?: string;
  password?: string;
}

export interface IrisportEgress {
  observedPublicIp: string;
  country: string;
  region: string;
  city: string;
  asn: string;
  ipType: "residential" | "isp" | "datacenter" | "vpn";
  timezone: string;
  sourceVpnDetected: boolean;
}

export interface IrisportCookie {
  domain: string;
  name: string;
  value: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
}

export interface IrisportLocalStorage {
  origin: string;
  data: Record<string, any>;
}

export interface IrisportFingerprint {
  platform: string;
  userAgent: string;
  screenWidth: number;
  screenHeight: number;
  timezone: string;
  language: string;
  webglVendor: string;
  webglRenderer: string;
  fonts: string[];
}

export interface IrisportImportResult {
  valid: boolean;
  manifest?: IrisportManifest;
  cookies?: IrisportCookie[];
  localStorage?: IrisportLocalStorage[];
  fingerprint?: IrisportFingerprint;
  proxy?: IrisportProxy;
  egress?: IrisportEgress;
  errors?: string[];
}
