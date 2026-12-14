// Database entity types

export interface StorageSettings {
  cookies: boolean;
  passwords: boolean;
  extensions: boolean;
  localStorage: boolean;
  history: boolean;
  bookmarks: boolean;
  serviceWorkers: boolean;
}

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
  egress_warning_disabled?: 0 | 1;

  /* Octo-parity fields */
  icon?: string;
  start_urls_json?: string;
  bookmarks_json?: string;
  storage_json?: string;
  dns?: string;
  flags?: string;
  disable_images_kb?: number;
  local_cache?: 0 | 1;
  protect_api_delete?: 0 | 1;
  password_hash?: string;
  password_protected?: 0 | 1;
  pinned_tag_id?: string;
  template_id?: string;
  deleted_at?: number;
  deleted_by?: string;
  launch_count?: number;
  work_time_ms?: number;
  last_ip?: string;
  last_ip_geo?: string;
  extensions_json?: string;
}

export interface Folder {
  id: string;
  name: string;
  color: string;
  sort_order: number;
  allow_move_without_access?: 0 | 1;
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
  type: "http" | "https" | "socks4" | "socks5" | "ssh";
  host: string;
  port: number;
  username?: string;
  password?: string;
  last_checked_at?: number;
  last_status: "unknown" | "working" | "not_working";

  /* Octo-parity fields */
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
  user?: string;
  entity?: string;
}

export interface Setting {
  key: string;
  value: string;
}

export interface Template {
  id: string;
  name: string;
  note?: string;
  icon?: string;
  os?: string;
  os_version?: string;
  screen?: string;
  fingerprint_mode: "preset" | "random" | "manual";
  fingerprint_preset_id?: string;
  fingerprint_json?: string;
  proxy_id?: string;
  proxy_ids_json?: string;
  folder_id?: string;
  tag_ids_json?: string;
  start_urls_json?: string;
  bookmarks_json?: string;
  storage_json?: string;
  dns?: string;
  flags?: string;
  disable_images_kb?: number;
  local_cache?: 0 | 1;
  protect_api_delete?: 0 | 1;
  password_hash?: string;
  extensions_json?: string;
  active: 0 | 1;
  sort_order?: number;
  created_at: number;
  updated_at: number;
}

export interface ProfileTask {
  id: string;
  profile_id: string;
  name: string;
  description?: string;
  due_at: number;
  status: "upcoming" | "triggered" | "resolved";
  created_at: number;
  resolved_at?: number;
}

export interface Extension {
  id: string;
  name: string;
  version?: string;
  description?: string;
  icon_url?: string;
  source: "webstore" | "file" | "folder";
  url?: string;
  path?: string;
  auto_update: 0 | 1;
  created_at: number;
}

export interface ExtensionAssignment {
  extension_id: string;
  profile_id: string;
  enabled: 0 | 1;
}

export interface ApiToken {
  id: string;
  name: string;
  token: string;
  permissions_json?: string;
  last_used_at?: number;
  created_at: number;
}

export interface TeamMember {
  id: string;
  email: string;
  role: "master" | "member";
  status: "active" | "invited" | "disabled";
  folder_ids_json?: string;
  permissions_json?: string;
  created_at: number;
  joined_at?: number;
}

export interface Workspace {
  id: string;
  email: string;
  label: string;
  active: 0 | 1;
  created_at: number;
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
  egress_warning_disabled?: 0 | 1;
  icon?: string;
  start_urls_json?: string;
  bookmarks_json?: string;
  storage_json?: string;
  dns?: string;
  flags?: string;
  disable_images_kb?: number;
  local_cache?: 0 | 1;
  protect_api_delete?: 0 | 1;
  password_hash?: string;
  password_protected?: 0 | 1;
  template_id?: string;
  pinned_tag_id?: string;
  extensions_json?: string;
}

export interface UpdateProfile extends Partial<CreateProfile> {}

export interface CreateFolder {
  name: string;
  color?: string;
  sort_order?: number;
  allow_move_without_access?: 0 | 1;
}

export interface UpdateFolder {
  name?: string;
  color?: string;
  sort_order?: number;
  allow_move_without_access?: 0 | 1;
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

export interface CreateTemplate {
  name: string;
  note?: string;
  icon?: string;
  os?: string;
  os_version?: string;
  screen?: string;
  fingerprint_mode?: "preset" | "random" | "manual";
  fingerprint_preset_id?: string;
  fingerprint_json?: string;
  proxy_id?: string;
  proxy_ids_json?: string;
  folder_id?: string;
  tag_ids_json?: string;
  start_urls_json?: string;
  bookmarks_json?: string;
  storage_json?: string;
  dns?: string;
  flags?: string;
  disable_images_kb?: number;
  local_cache?: 0 | 1;
  protect_api_delete?: 0 | 1;
  password_hash?: string;
  extensions_json?: string;
  active?: 0 | 1;
  sort_order?: number;
}

export interface CreateTask {
  profile_id: string;
  name: string;
  description?: string;
  due_at: number;
}

export interface CreateExtension {
  name: string;
  version?: string;
  description?: string;
  icon_url?: string;
  source: "webstore" | "file" | "folder";
  url?: string;
  path?: string;
  auto_update?: 0 | 1;
}

export interface CreateApiToken {
  name: string;
  permissions_json?: string;
}
