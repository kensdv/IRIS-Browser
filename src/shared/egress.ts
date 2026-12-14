/** Shared egress / IP-geography shapes used by the main process and the UI. */
export interface EgressGeo {
  ip: string;
  /** Full country name, e.g. "Nigeria". */
  country: string;
  /** ISO 3166-1 alpha-2 code, e.g. "NG". */
  countryCode?: string;
  region?: string;
  city?: string;
  asn?: string;
  ipType?: "residential" | "isp" | "datacenter" | "vpn" | string;
  timezone?: string;
}

export interface EgressCheckResult {
  passed: boolean;
  actual: EgressGeo;
  expected: EgressGeo | null;
  mismatches: string[];
  warnings: string[];
}

export interface EgressLaunchOptions {
  /** Launch even when the IP does not match the profile's expected geography. */
  skipEgressCheck?: boolean;
  /** Override the profile's egress mode for this launch only. */
  egressMode?: "proxy" | "vpn" | "direct";
  /** Explicit proxy for this launch; null means direct. */
  proxyId?: string | null;
}
