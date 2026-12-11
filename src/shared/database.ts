// Database entity types

export interface Profile {
  id: string;
  name: string;
  note?: string;
  folder_id?: string;
  status: "active" | "stopped" | "error" | "draft";
  created_at: number;
  updated_at: number;
  last_launched_at?: number;
  fingerprint_json?: string;
  fingerprint_mode?: "preset" | "random" | "manual" | "remote";
  fingerprint_preset_id?: string;
  proxy_id?: string;
  start_url?: string;
  archived: 0 | 1;
  source_browser?: string;
  source_os?: string;
  machine_hostname?: string;
  imported_at?: number;
  egress_mode?: "proxy" | "vpn" | "direct";
  expected_geo_json?: string;
}

export interface Folder {
  id: string;
  name: string;
  color: string;
  sort_order: number;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface ProfileTag {
  profile_id: string;
  tag_id: string;
}

export interface Proxy {
  id: string;
  label: string;
  type: "http" | "https" | "socks4" | "socks5";
  host: string;
  port: number;
  username?: string;
  password?: string;
  last_checked_at?: number;
  last_status: "unknown" | "working" | "not_working";
}

export interface Cookie {
  id: string;
  profile_id: string;
  domain: string;
  name: string;
  value?: string;
  path: string;
  expires?: number;
  http_only: 0 | 1;
  secure: 0 | 1;
  same_site: "strict" | "lax" | "none";
}

export interface ActionLog {
  id: number;
  ts: number;
  profile_id?: string;
  action: string;
  detail?: string;
}

export interface Setting {
  key: string;
  value: string;
}

// DTOs for create/update operations
export interface CreateProfile {
  name: string;
  note?: string;
  folder_id?: string;
  status?: "active" | "stopped" | "error" | "draft";
  fingerprint_mode?: "preset" | "random" | "manual" | "remote";
  fingerprint_preset_id?: string;
  fingerprint_json?: string;
  proxy_id?: string;
  start_url?: string;
  source_browser?: string;
  source_os?: string;
  machine_hostname?: string;
  imported_at?: number;
  egress_mode?: "proxy" | "vpn" | "direct";
  expected_geo_json?: string;
}

export interface UpdateProfile {
  name?: string;
  note?: string;
  folder_id?: string;
  fingerprint_mode?: "preset" | "random" | "manual";
  fingerprint_preset_id?: string;
  fingerprint_json?: string;
  proxy_id?: string;
  start_url?: string;
}

export interface CreateFolder {
  name: string;
  color?: string;
  sort_order?: number;
}

export interface UpdateFolder {
  name?: string;
  color?: string;
  sort_order?: number;
}

export interface CreateTag {
  name: string;
  color?: string;
}

export interface UpdateTag {
  name?: string;
  color?: string;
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
