export interface Proxy {
  id: string;
  label: string;
  type: "http" | "https" | "socks4" | "socks5" | "ssh";
  host: string;
  port: number;
  username?: string;
  password?: string; // decrypted for renderer
  last_checked_at?: number;
  last_status: "unknown" | "working" | "not_working";
  kind?: "proxy" | "vpn";
  ip?: string;
  country?: string;
  country_code?: string;
  city?: string;
  isp?: string;
  connection_type?: string;
  timezone?: string;
  network_fingerprint?: string;
  udp?: 0 | 1;
  ip_change_url?: string;
  vpn_protocol?: string;
  vpn_config?: string;
  network_os?: string;
}

export interface CreateProxy {
  label: string;
  type: Proxy["type"];
  host: string;
  port: number;
  username?: string;
  password?: string;
  kind?: "proxy" | "vpn";
  ip?: string;
  country?: string;
  country_code?: string;
  city?: string;
  isp?: string;
  connection_type?: string;
  timezone?: string;
  network_fingerprint?: string;
  udp?: 0 | 1;
  ip_change_url?: string;
  vpn_protocol?: string;
  vpn_config?: string;
  network_os?: string;
}

export interface UpdateProxy extends Partial<CreateProxy> {}

export interface ProxyCheckResult {
  proxyId: string;
  success: boolean;
  error?: string;
  responseTime?: number;
  ip?: string;
  country?: string;
  country_code?: string;
  city?: string;
  isp?: string;
  connection_type?: string;
  timezone?: string;
  network_fingerprint?: string;
  udp?: boolean;
}
