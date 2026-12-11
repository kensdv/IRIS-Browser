export const migration001 = `
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  note TEXT,
  folder_id TEXT,
  status TEXT DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_launched_at INTEGER,
  fingerprint_json TEXT,
  proxy_id TEXT,
  start_url TEXT,
  archived INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#8B2E3E',
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#D4AF37'
);

CREATE TABLE IF NOT EXISTS profile_tags (
  profile_id TEXT NOT NULL,
  tag_id TEXT NOT NULL,
  PRIMARY KEY (profile_id, tag_id),
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS proxies (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  type TEXT NOT NULL,
  host TEXT NOT NULL,
  port INTEGER NOT NULL,
  username TEXT,
  password TEXT,
  last_checked_at INTEGER,
  last_status TEXT DEFAULT 'unknown'
);

CREATE TABLE IF NOT EXISTS cookies (
  profile_id TEXT NOT NULL,
  domain TEXT NOT NULL,
  name TEXT NOT NULL,
  value TEXT,
  path TEXT DEFAULT '/',
  expires REAL,
  http_only INTEGER DEFAULT 0,
  secure INTEGER DEFAULT 0,
  same_site TEXT DEFAULT 'lax',
  PRIMARY KEY (profile_id, domain, name, path)
);

CREATE TABLE IF NOT EXISTS action_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  profile_id TEXT,
  action TEXT NOT NULL,
  detail TEXT,
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_profiles_folder ON profiles(folder_id);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON profiles(status);
CREATE INDEX IF NOT EXISTS idx_profiles_archived ON profiles(archived);
CREATE INDEX IF NOT EXISTS idx_proxies_type ON proxies(type);
CREATE INDEX IF NOT EXISTS idx_action_log_ts ON action_log(ts);
CREATE INDEX IF NOT EXISTS idx_action_log_profile ON action_log(profile_id);
`;
