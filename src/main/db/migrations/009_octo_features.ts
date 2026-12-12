import type Database from "better-sqlite3";

function addColumn(db: Database.Database, table: string, column: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export const migration = {
  up(db: Database.Database) {
    // Profile parity fields
    addColumn(db, "profiles", "icon", "TEXT");
    addColumn(db, "profiles", "start_urls_json", "TEXT");
    addColumn(db, "profiles", "bookmarks_json", "TEXT");
    addColumn(db, "profiles", "storage_json", "TEXT");
    addColumn(db, "profiles", "dns", "TEXT");
    addColumn(db, "profiles", "flags", "TEXT");
    addColumn(db, "profiles", "disable_images_kb", "INTEGER DEFAULT 10");
    addColumn(db, "profiles", "local_cache", "INTEGER DEFAULT 1");
    addColumn(db, "profiles", "protect_api_delete", "INTEGER DEFAULT 0");
    addColumn(db, "profiles", "password_hash", "TEXT");
    addColumn(db, "profiles", "password_protected", "INTEGER DEFAULT 0");
    addColumn(db, "profiles", "pinned_tag_id", "TEXT");
    addColumn(db, "profiles", "template_id", "TEXT");
    addColumn(db, "profiles", "deleted_at", "INTEGER");
    addColumn(db, "profiles", "deleted_by", "TEXT");
    addColumn(db, "profiles", "launch_count", "INTEGER DEFAULT 0");
    addColumn(db, "profiles", "work_time_ms", "INTEGER DEFAULT 0");
    addColumn(db, "profiles", "last_ip", "TEXT");
    addColumn(db, "profiles", "last_ip_geo", "TEXT");
    addColumn(db, "profiles", "extensions_json", "TEXT");

    // Proxy parity fields
    addColumn(db, "proxies", "kind", "TEXT DEFAULT 'proxy'");
    addColumn(db, "proxies", "ip", "TEXT");
    addColumn(db, "proxies", "country", "TEXT");
    addColumn(db, "proxies", "country_code", "TEXT");
    addColumn(db, "proxies", "city", "TEXT");
    addColumn(db, "proxies", "isp", "TEXT");
    addColumn(db, "proxies", "connection_type", "TEXT");
    addColumn(db, "proxies", "timezone", "TEXT");
    addColumn(db, "proxies", "network_fingerprint", "TEXT");
    addColumn(db, "proxies", "udp", "INTEGER DEFAULT 0");
    addColumn(db, "proxies", "ip_change_url", "TEXT");
    addColumn(db, "proxies", "vpn_protocol", "TEXT");
    addColumn(db, "proxies", "vpn_config", "TEXT");
    addColumn(db, "proxies", "network_os", "TEXT");

    addColumn(db, "folders", "allow_move_without_access", "INTEGER DEFAULT 0");
    addColumn(db, "action_log", "user", "TEXT");
    addColumn(db, "action_log", "entity", "TEXT");

    db.exec(`
      CREATE TABLE IF NOT EXISTS templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        note TEXT,
        icon TEXT,
        os TEXT,
        os_version TEXT,
        screen TEXT,
        fingerprint_mode TEXT DEFAULT 'random',
        fingerprint_preset_id TEXT,
        fingerprint_json TEXT,
        proxy_id TEXT,
        proxy_ids_json TEXT,
        folder_id TEXT,
        tag_ids_json TEXT,
        start_urls_json TEXT,
        bookmarks_json TEXT,
        storage_json TEXT,
        dns TEXT,
        flags TEXT,
        disable_images_kb INTEGER DEFAULT 10,
        local_cache INTEGER DEFAULT 1,
        protect_api_delete INTEGER DEFAULT 0,
        password_hash TEXT,
        extensions_json TEXT,
        active INTEGER DEFAULT 0,
        sort_order INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        profile_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        due_at INTEGER NOT NULL,
        status TEXT DEFAULT 'upcoming',
        created_at INTEGER NOT NULL,
        resolved_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS extensions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        version TEXT,
        description TEXT,
        icon_url TEXT,
        source TEXT DEFAULT 'webstore',
        url TEXT,
        path TEXT,
        auto_update INTEGER DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS extension_assignments (
        extension_id TEXT NOT NULL,
        profile_id TEXT NOT NULL,
        enabled INTEGER DEFAULT 1,
        PRIMARY KEY (extension_id, profile_id)
      );

      CREATE TABLE IF NOT EXISTS api_tokens (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        token TEXT NOT NULL,
        permissions_json TEXT,
        last_used_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS team_members (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        role TEXT DEFAULT 'member',
        status TEXT DEFAULT 'active',
        folder_ids_json TEXT,
        permissions_json TEXT,
        created_at INTEGER NOT NULL,
        joined_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        label TEXT NOT NULL,
        active INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_profile ON tasks(profile_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_at);
      CREATE INDEX IF NOT EXISTS idx_templates_active ON templates(active);
      CREATE INDEX IF NOT EXISTS idx_profiles_deleted_at ON profiles(deleted_at);
    `);
  }
};
