export interface Proxy {
  id: string;
  label: string;
  type: "http" | "https" | "socks4" | "socks5";
  host: string;
  port: number;
  username?: string;
  password?: string; // encrypted
  last_checked_at?: number;
  last_status: "unknown" | "working" | "not_working";
}

export interface CreateProxy {
  label: string;
  type: Proxy["type"];
  host: string;
  port: number;
  username?: string;
  password?: string;
}

export interface UpdateProxy {
  label?: string;
  type?: Proxy["type"];
  host?: string;
  port?: number;
  username?: string;
  password?: string;
}

export interface ProxyCheckResult {
  proxyId: string;
  success: boolean;
  error?: string;
  responseTime?: number;
}
