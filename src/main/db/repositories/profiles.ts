import { getDatabase } from "../index";
import type { Profile, CreateProfile, UpdateProfile } from "../../../shared/database";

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
    let stmt;
    if (folderId === null) {
      // Ungrouped
      if (archived === true) {
        stmt = db.prepare("SELECT * FROM profiles WHERE archived = 1 AND folder_id IS NULL ORDER BY created_at DESC");
      } else if (archived === false) {
        stmt = db.prepare("SELECT * FROM profiles WHERE archived = 0 AND folder_id IS NULL ORDER BY created_at DESC");
      } else {
        stmt = db.prepare("SELECT * FROM profiles WHERE folder_id IS NULL ORDER BY created_at DESC");
      }
    } else {
      if (archived === true) {
        stmt = db.prepare("SELECT * FROM profiles WHERE archived = 1 AND folder_id = ? ORDER BY created_at DESC");
      } else if (archived === false) {
        stmt = db.prepare("SELECT * FROM profiles WHERE archived = 0 AND folder_id = ? ORDER BY created_at DESC");
      } else {
        stmt = db.prepare("SELECT * FROM profiles WHERE folder_id = ? ORDER BY created_at DESC");
      }
    }
    return stmt.all(folderId) as Profile[];
  },

  filterByTags: (tagIds: string[], archived?: boolean): Profile[] => {
    const db = getDatabase();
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
    
    const stmt = db.prepare(`
      INSERT INTO profiles (id, name, note, folder_id, status, created_at, updated_at, last_launched_at, fingerprint_json, fingerprint_mode, fingerprint_preset_id, proxy_id, start_url, archived)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      id,
      data.name,
      data.note || null,
      data.folder_id || null,
      "active",
      now,
      now,
      null,
      data.fingerprint_json || null,
      data.fingerprint_mode || "preset",
      data.fingerprint_preset_id || null,
      data.proxy_id || null,
      data.start_url || null,
      0
    );
    
    return profilesRepository.getById(id)!;
  },

  update: (id: string, data: UpdateProfile): Profile | undefined => {
    const db = getDatabase();
    const updates: string[] = ["updated_at = ?"];
    const params: any[] = [Date.now()];

    if (data.name !== undefined) {
      updates.push("name = ?");
      params.push(data.name);
    }
    if (data.note !== undefined) {
      updates.push("note = ?");
      params.push(data.note);
    }
    if (data.folder_id !== undefined) {
      updates.push("folder_id = ?");
      params.push(data.folder_id);
    }
    if (data.fingerprint_mode !== undefined) {
      updates.push("fingerprint_mode = ?");
      params.push(data.fingerprint_mode);
    }
    if (data.fingerprint_preset_id !== undefined) {
      updates.push("fingerprint_preset_id = ?");
      params.push(data.fingerprint_preset_id);
    }
    if (data.fingerprint_json !== undefined) {
      updates.push("fingerprint_json = ?");
      params.push(data.fingerprint_json);
    }
    if (data.proxy_id !== undefined) {
      updates.push("proxy_id = ?");
      params.push(data.proxy_id);
    }
    if (data.start_url !== undefined) {
      updates.push("start_url = ?");
      params.push(data.start_url);
    }

    params.push(id);
    const stmt = db.prepare(`UPDATE profiles SET ${updates.join(", ")} WHERE id = ?`);
    stmt.run(...params);
    
    return profilesRepository.getById(id);
  },

  softDelete: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET archived = 1, updated_at = ? WHERE id = ?");
    stmt.run(Date.now(), id);
  },

  restore: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET archived = 0, updated_at = ? WHERE id = ?");
    stmt.run(Date.now(), id);
  },

  purge: (id: string): void => {
    const db = getDatabase();
    // Delete profile tags
    db.prepare("DELETE FROM profile_tags WHERE profile_id = ?").run(id);
    // Delete cookies
    db.prepare("DELETE FROM cookies WHERE profile_id = ?").run(id);
    // Delete profile
    db.prepare("DELETE FROM profiles WHERE id = ?").run(id);
  },

  autoPurgeOld: (daysOld: number = 30): number => {
    const db = getDatabase();
    const cutoffTime = Date.now() - (daysOld * 24 * 60 * 60 * 1000);
    
    const profilesToPurge = db.prepare(`
      SELECT id FROM profiles 
      WHERE archived = 1 AND updated_at < ?
    `).all(cutoffTime) as { id: string }[];
    
    let purged = 0;
    for (const { id } of profilesToPurge) {
      profilesRepository.purge(id);
      purged++;
    }
    
    return purged;
  },

  updateLastLaunched: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET last_launched_at = ?, updated_at = ? WHERE id = ?");
    stmt.run(Date.now(), Date.now(), id);
  },

  updateStatus: (id: string, status: Profile["status"]): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET status = ?, updated_at = ? WHERE id = ?");
    stmt.run(status, Date.now(), id);
  },

  addTag: (profileId: string, tagId: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("INSERT OR IGNORE INTO profile_tags (profile_id, tag_id) VALUES (?, ?)");
    stmt.run(profileId, tagId);
  },

  removeTag: (profileId: string, tagId: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM profile_tags WHERE profile_id = ? AND tag_id = ?");
    stmt.run(profileId, tagId);
  },

  getTags: (profileId: string): any[] => {
    const db = getDatabase();
    const stmt = db.prepare(`
      SELECT t.* FROM tags t
      JOIN profile_tags pt ON t.id = pt.tag_id
      WHERE pt.profile_id = ?
      ORDER BY t.name
    `);
    return stmt.all(profileId);
  },

  moveToFolder: (profileId: string, folderId: string | null): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET folder_id = ?, updated_at = ? WHERE id = ?");
    stmt.run(folderId, Date.now(), profileId);
  },

  batchMoveToFolder: (profileIds: string[], folderId: string | null): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET folder_id = ?, updated_at = ? WHERE id = ?");
    for (const id of profileIds) {
      stmt.run(folderId, Date.now(), id);
    }
  },

  batchAddTag: (profileIds: string[], tagId: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("INSERT OR IGNORE INTO profile_tags (profile_id, tag_id) VALUES (?, ?)");
    for (const id of profileIds) {
      stmt.run(id, tagId);
    }
  },

  batchRemoveTag: (profileIds: string[], tagId: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM profile_tags WHERE profile_id = ? AND tag_id = ?");
    for (const id of profileIds) {
      stmt.run(id, tagId);
    }
  },

  batchSoftDelete: (profileIds: string[]): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET archived = 1, updated_at = ? WHERE id = ?");
    const now = Date.now();
    for (const id of profileIds) {
      stmt.run(now, id);
    }
  },

  batchPurge: (profileIds: string[]): void => {
    for (const id of profileIds) {
      profilesRepository.purge(id);
    }
  }
};
