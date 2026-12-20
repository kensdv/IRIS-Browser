import { getDatabase } from "../index";
import type { Profile, CreateProfile, UpdateProfile } from "../../../shared/database";
import {
  PROFILE_NAME_MAX,
  clampProfileName,
  clampProfileNote,
  clampText
} from "../../../shared/limits";

const PROFILE_COLUMNS = [
  "name",
  "note",
  "folder_id",
  "status",
  "fingerprint_json",
  "fingerprint_mode",
  "fingerprint_preset_id",
  "proxy_id",
  "start_url",
  "source_browser",
  "source_os",
  "machine_hostname",
  "imported_at",
  "egress_mode",
  "expected_geo_json",
  "egress_warning_disabled",
  "icon",
  "start_urls_json",
  "bookmarks_json",
  "storage_json",
  "dns",
  "flags",
  "disable_images_kb",
  "local_cache",
  "protect_api_delete",
  "password_hash",
  "password_protected",
  "pinned_tag_id",
  "template_id",
  "extensions_json"
] as const;

export const profilesRepository = {
  list: (archived?: boolean): Profile[] => {
    const db = getDatabase();
    let stmt;
    if (archived === true) {
      stmt = db.prepare("SELECT * FROM profiles WHERE archived = 1 ORDER BY created_at DESC");
    } else if (archived === false) {
      stmt = db.prepare("SELECT * FROM profiles WHERE archived = 0 ORDER BY created_at DESC");
    } else {
      stmt = db.prepare("SELECT * FROM profiles ORDER BY created_at DESC");
    }
    return stmt.all() as Profile[];
  },

  search: (query: string, archived?: boolean): Profile[] => {
    const db = getDatabase();
    const pattern = `%${query}%`;
    let stmt;
    if (archived === true) {
      stmt = db.prepare(`
        SELECT * FROM profiles
        WHERE archived = 1 AND (name LIKE ? OR note LIKE ?)
        ORDER BY created_at DESC
      `);
    } else if (archived === false) {
      stmt = db.prepare(`
        SELECT * FROM profiles
        WHERE archived = 0 AND (name LIKE ? OR note LIKE ?)
        ORDER BY created_at DESC
      `);
    } else {
      stmt = db.prepare(`
        SELECT * FROM profiles
        WHERE name LIKE ? OR note LIKE ?
        ORDER BY created_at DESC
      `);
    }
    return stmt.all(pattern, pattern) as Profile[];
  },

  sortBy: (sortBy: "name" | "created" | "last_launched" | "status", order: "asc" | "desc", archived?: boolean): Profile[] => {
    const db = getDatabase();
    const orderClause = order === "asc" ? "ASC" : "DESC";
    let column: string;
    switch (sortBy) {
      case "name": column = "name"; break;
      case "created": column = "created_at"; break;
      case "last_launched": column = "last_launched_at"; break;
      case "status": column = "status"; break;
      default: column = "created_at";
    }

    let stmt;
    if (archived === true) {
      stmt = db.prepare(`SELECT * FROM profiles WHERE archived = 1 ORDER BY ${column} ${orderClause}`);
    } else if (archived === false) {
      stmt = db.prepare(`SELECT * FROM profiles WHERE archived = 0 ORDER BY ${column} ${orderClause}`);
    } else {
      stmt = db.prepare(`SELECT * FROM profiles ORDER BY ${column} ${orderClause}`);
    }
    return stmt.all() as Profile[];
  },

  filterByFolder: (folderId: string | null, archived?: boolean): Profile[] => {
    const db = getDatabase();
    const archivedClause = archived === true ? " AND archived = 1" : archived === false ? " AND archived = 0" : "";
    if (folderId === null) {
      return db
        .prepare(`SELECT * FROM profiles WHERE folder_id IS NULL${archivedClause} ORDER BY created_at DESC`)
        .all() as Profile[];
    }
    return db
      .prepare(`SELECT * FROM profiles WHERE folder_id = ?${archivedClause} ORDER BY created_at DESC`)
      .all(folderId) as Profile[];
  },

  filterByTags: (tagIds: string[], archived?: boolean): Profile[] => {
    const db = getDatabase();
    if (tagIds.length === 0) return profilesRepository.list(archived);
    const placeholders = tagIds.map(() => "?").join(",");
    let baseQuery: string;
    if (archived === true) {
      baseQuery = `SELECT DISTINCT p.* FROM profiles p
                   JOIN profile_tags pt ON p.id = pt.profile_id
                   WHERE p.archived = 1 AND pt.tag_id IN (${placeholders})`;
    } else if (archived === false) {
      baseQuery = `SELECT DISTINCT p.* FROM profiles p
                   JOIN profile_tags pt ON p.id = pt.profile_id
                   WHERE p.archived = 0 AND pt.tag_id IN (${placeholders})`;
    } else {
      baseQuery = `SELECT DISTINCT p.* FROM profiles p
                   JOIN profile_tags pt ON p.id = pt.profile_id
                   WHERE pt.tag_id IN (${placeholders})`;
    }
    const stmt = db.prepare(baseQuery + " ORDER BY p.created_at DESC");
    return stmt.all(...tagIds) as Profile[];
  },

  getById: (id: string): Profile | undefined => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM profiles WHERE id = ?");
    return stmt.get(id) as Profile | undefined;
  },

  create: (data: CreateProfile): Profile => {
    const db = getDatabase();
    const id = crypto.randomUUID();
    const now = Date.now();

    const values: Record<string, unknown> = {
      name: clampProfileName(data.name) || "Profile",
      note: clampProfileNote(data.note) ?? null,
      folder_id: data.folder_id ?? null,
      status: data.status || "active",
      fingerprint_json: data.fingerprint_json ?? null,
      fingerprint_mode: data.fingerprint_mode || "preset",
      fingerprint_preset_id: data.fingerprint_preset_id ?? null,
      proxy_id: data.proxy_id ?? null,
      start_url: data.start_url ?? null,
      source_browser: data.source_browser ?? null,
      source_os: data.source_os ?? null,
      machine_hostname: data.machine_hostname ?? null,
      imported_at: data.imported_at ?? null,
      // egress_mode is NOT NULL with a DB default, so never insert null here.
      egress_mode: data.egress_mode ?? "proxy",
      expected_geo_json: data.expected_geo_json ?? null,
      egress_warning_disabled: data.egress_warning_disabled ?? 0,
      icon: data.icon ?? null,
      start_urls_json: data.start_urls_json ?? null,
      bookmarks_json: data.bookmarks_json ?? null,
      storage_json: data.storage_json ?? null,
      dns: data.dns ?? null,
      flags: data.flags ?? null,
      disable_images_kb: data.disable_images_kb ?? 10,
      local_cache: data.local_cache ?? 1,
      protect_api_delete: data.protect_api_delete ?? 0,
      password_hash: data.password_hash ?? null,
      password_protected: data.password_protected ?? 0,
      pinned_tag_id: data.pinned_tag_id ?? null,
      template_id: data.template_id ?? null,
      extensions_json: data.extensions_json ?? null
    };

    const cols = ["id", "created_at", "updated_at", "archived", ...PROFILE_COLUMNS];
    const placeholders = cols.map(() => "?").join(", ");
    const stmt = db.prepare(`INSERT INTO profiles (${cols.join(", ")}) VALUES (${placeholders})`);
    stmt.run(
      id,
      now,
      now,
      0,
      ...PROFILE_COLUMNS.map((column) => values[column])
    );

    return profilesRepository.getById(id)!;
  },

  update: (id: string, data: UpdateProfile): Profile | undefined => {
    const db = getDatabase();
    const updates: string[] = ["updated_at = ?"];
    const params: any[] = [Date.now()];

    for (const column of PROFILE_COLUMNS) {
      if (Object.prototype.hasOwnProperty.call(data, column)) {
        updates.push(`${column} = ?`);
        const value = (data as Record<string, unknown>)[column];
        if (column === "name") {
          params.push(clampProfileName(String(value ?? "")) || "Profile");
        } else if (column === "note") {
          params.push(clampProfileNote(value as string | null | undefined) ?? null);
        } else {
          params.push(column === "egress_mode" ? value ?? "proxy" : value ?? null);
        }
      }
    }

    params.push(id);
    db.prepare(`UPDATE profiles SET ${updates.join(", ")} WHERE id = ?`).run(...params);

    return profilesRepository.getById(id);
  },

  softDelete: (id: string, deletedBy?: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET archived = 1, deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?");
    stmt.run(Date.now(), deletedBy || "You", Date.now(), id);
  },

  restore: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET archived = 0, deleted_at = NULL, deleted_by = NULL, updated_at = ? WHERE id = ?");
    stmt.run(Date.now(), id);
  },

  purge: (id: string): void => {
    const db = getDatabase();
    db.prepare("DELETE FROM profile_tags WHERE profile_id = ?").run(id);
    db.prepare("DELETE FROM cookies WHERE profile_id = ?").run(id);
    db.prepare("DELETE FROM tasks WHERE profile_id = ?").run(id);
    db.prepare("DELETE FROM extension_assignments WHERE profile_id = ?").run(id);
    db.prepare("DELETE FROM profiles WHERE id = ?").run(id);
  },

  autoPurgeOld: (hoursOld: number = 72): number => {
    const db = getDatabase();
    const cutoffTime = Date.now() - (hoursOld * 60 * 60 * 1000);
    const condition = "archived = 1 AND COALESCE(deleted_at, updated_at) < ?";
    const run = db.transaction((cutoff: number) => {
      const ids = db.prepare(`SELECT id FROM profiles WHERE ${condition}`).all(cutoff) as { id: string }[];
      if (ids.length === 0) return 0;
      db.prepare(`DELETE FROM profile_tags WHERE profile_id IN (SELECT id FROM profiles WHERE ${condition})`).run(cutoff);
      db.prepare(`DELETE FROM cookies WHERE profile_id IN (SELECT id FROM profiles WHERE ${condition})`).run(cutoff);
      db.prepare(`DELETE FROM tasks WHERE profile_id IN (SELECT id FROM profiles WHERE ${condition})`).run(cutoff);
      db.prepare(`DELETE FROM extension_assignments WHERE profile_id IN (SELECT id FROM profiles WHERE ${condition})`).run(cutoff);
      db.prepare(`DELETE FROM profiles WHERE ${condition}`).run(cutoff);
      return ids.length;
    });
    return run(cutoffTime);
  },

  updateLastLaunched: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET last_launched_at = ?, updated_at = ?, launch_count = COALESCE(launch_count, 0) + 1 WHERE id = ?");
    stmt.run(Date.now(), Date.now(), id);
  },

  addWorkTime: (id: string, ms: number): void => {
    const db = getDatabase();
    db.prepare("UPDATE profiles SET work_time_ms = COALESCE(work_time_ms, 0) + ? WHERE id = ?").run(Math.max(0, ms), id);
  },

  updateStatus: (id: string, status: Profile["status"]): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET status = ?, updated_at = ? WHERE id = ?");
    stmt.run(status, Date.now(), id);
  },

  /**
   * Startup no longer relaunches browsers, so any profile still marked
   * "running" from a crash or a forced quit is stale. Show it stopped and let
   * the user press Start.
   */
  resetRunningStatuses: (): void => {
    const db = getDatabase();
    db.prepare("UPDATE profiles SET status = 'stopped' WHERE status = 'running'").run();
  },

  addTag: (profileId: string, tagId: string): void => {
    const db = getDatabase();
    db.prepare("INSERT OR IGNORE INTO profile_tags (profile_id, tag_id) VALUES (?, ?)").run(profileId, tagId);
  },

  removeTag: (profileId: string, tagId: string): void => {
    const db = getDatabase();
    db.prepare("DELETE FROM profile_tags WHERE profile_id = ? AND tag_id = ?").run(profileId, tagId);
  },

  getTags: (profileId: string): any[] => {
    const db = getDatabase();
    return db.prepare(`
      SELECT t.* FROM tags t
      JOIN profile_tags pt ON t.id = pt.tag_id
      WHERE pt.profile_id = ?
      ORDER BY t.name
    `).all(profileId);
  },

  moveToFolder: (profileId: string, folderId: string | null): void => {
    const db = getDatabase();
    db.prepare("UPDATE profiles SET folder_id = ?, updated_at = ? WHERE id = ?").run(folderId, Date.now(), profileId);
  },

  batchMoveToFolder: (profileIds: string[], folderId: string | null): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET folder_id = ?, updated_at = ? WHERE id = ?");
    for (const id of profileIds) stmt.run(folderId, Date.now(), id);
  },

  batchAddTag: (profileIds: string[], tagId: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("INSERT OR IGNORE INTO profile_tags (profile_id, tag_id) VALUES (?, ?)");
    for (const id of profileIds) stmt.run(id, tagId);
  },

  batchRemoveTag: (profileIds: string[], tagId: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM profile_tags WHERE profile_id = ? AND tag_id = ?");
    for (const id of profileIds) stmt.run(id, tagId);
  },

  batchSoftDelete: (profileIds: string[], deletedBy?: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET archived = 1, deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?");
    const now = Date.now();
    for (const id of profileIds) stmt.run(now, deletedBy || "You", now, id);
  },

  batchPurge: (profileIds: string[]): void => {
    for (const id of profileIds) profilesRepository.purge(id);
  },

  clone: (id: string, count: number = 1): Profile[] => {
    const source = profilesRepository.getById(id);
    if (!source) throw new Error("Profile not found");
    const sourceTags = profilesRepository.getTags(id);
    const db = getDatabase();
    const sourceExtensions = (
      db
        .prepare("SELECT extension_id, enabled FROM extension_assignments WHERE profile_id = ?")
        .all(id) as { extension_id: string; enabled: number }[]
    );
    const created: Profile[] = [];
    for (let i = 0; i < count; i++) {
      const suffix = count > 1 ? ` (${i + 1})` : " (copy)";
      const profile = profilesRepository.create({
        name: `${clampText(source.name, Math.max(1, PROFILE_NAME_MAX - suffix.length))}${suffix}`,
        note: source.note,
        folder_id: source.folder_id,
        status: "active",
        fingerprint_mode: source.fingerprint_mode,
        fingerprint_preset_id: source.fingerprint_preset_id,
        fingerprint_json: source.fingerprint_json,
        proxy_id: source.proxy_id,
        start_url: source.start_url,
        egress_mode: source.egress_mode,
        expected_geo_json: source.expected_geo_json,
        egress_warning_disabled: source.egress_warning_disabled,
        icon: source.icon,
        start_urls_json: source.start_urls_json,
        bookmarks_json: source.bookmarks_json,
        storage_json: source.storage_json,
        dns: source.dns,
        flags: source.flags,
        disable_images_kb: source.disable_images_kb,
        local_cache: source.local_cache,
        protect_api_delete: source.protect_api_delete,
        pinned_tag_id: source.pinned_tag_id,
        template_id: source.template_id,
        source_browser: source.source_browser,
        source_os: source.source_os,
        machine_hostname: source.machine_hostname,
        imported_at: source.imported_at,
        password_hash: source.password_hash,
        password_protected: source.password_protected,
        extensions_json: source.extensions_json
      });
      for (const tag of sourceTags) profilesRepository.addTag(profile.id, tag.id);
      for (const assignment of sourceExtensions) {
        db.prepare(
          "INSERT OR IGNORE INTO extension_assignments (extension_id, profile_id, enabled) VALUES (?, ?, ?)"
        ).run(assignment.extension_id, profile.id, assignment.enabled);
      }
      created.push(profile);
    }
    return created;
  }
};
