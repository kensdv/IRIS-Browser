import { getDatabase } from "../index";
import type { Profile, CreateProfile, UpdateProfile, Tag } from "../../../shared/database";

export const profilesRepository = {
  list: (archived = false): Profile[] => {
    const db = getDatabase();
    const stmt = db.prepare(
      "SELECT * FROM profiles WHERE archived = ? ORDER BY created_at DESC"
    );
    return stmt.all(archived ? 1 : 0) as Profile[];
  },

  getById: (id: string): Profile | undefined => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM profiles WHERE id = ?");
    return stmt.get(id) as Profile | undefined;
  },

  create: (data: CreateProfile): Profile => {
    const db = getDatabase();
    const now = Date.now();
    const id = crypto.randomUUID();

    const stmt = db.prepare(`
      INSERT INTO profiles (id, name, note, folder_id, status, created_at, updated_at, fingerprint_json, fingerprint_mode, fingerprint_preset_id, proxy_id, start_url, archived)
      VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);

    stmt.run(
      id,
      data.name,
      data.note || null,
      data.folder_id || null,
      now,
      now,
      data.fingerprint_json || null,
      data.fingerprint_mode || "preset",
      data.fingerprint_preset_id || null,
      data.proxy_id || null,
      data.start_url || null
    );

    return profilesRepository.getById(id)!;
  },

  update: (id: string, data: UpdateProfile): Profile | undefined => {
    const db = getDatabase();
    const now = Date.now();

    const updates: string[] = [];
    const values: any[] = [];

    if (data.name !== undefined) {
      updates.push("name = ?");
      values.push(data.name);
    }
    if (data.note !== undefined) {
      updates.push("note = ?");
      values.push(data.note);
    }
    if (data.folder_id !== undefined) {
      updates.push("folder_id = ?");
      values.push(data.folder_id);
    }
    if (data.fingerprint_json !== undefined) {
      updates.push("fingerprint_json = ?");
      values.push(data.fingerprint_json);
    }
    if (data.fingerprint_mode !== undefined) {
      updates.push("fingerprint_mode = ?");
      values.push(data.fingerprint_mode);
    }
    if (data.fingerprint_preset_id !== undefined) {
      updates.push("fingerprint_preset_id = ?");
      values.push(data.fingerprint_preset_id);
    }
    if (data.proxy_id !== undefined) {
      updates.push("proxy_id = ?");
      values.push(data.proxy_id);
    }
    if (data.start_url !== undefined) {
      updates.push("start_url = ?");
      values.push(data.start_url);
    }

    updates.push("updated_at = ?");
    values.push(now);
    values.push(id);

    if (updates.length > 1) {
      const stmt = db.prepare(`UPDATE profiles SET ${updates.join(", ")} WHERE id = ?`);
      stmt.run(...values);
    }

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
    const stmt = db.prepare("DELETE FROM profiles WHERE id = ?");
    stmt.run(id);
  },

  updateLastLaunched: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("UPDATE profiles SET last_launched_at = ? WHERE id = ?");
    stmt.run(Date.now(), id);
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

  getTags: (profileId: string): Tag[] => {
    const db = getDatabase();
    const stmt = db.prepare(`
      SELECT t.* FROM tags t
      INNER JOIN profile_tags pt ON t.id = pt.tag_id
      WHERE pt.profile_id = ?
    `);
    return stmt.all(profileId) as Tag[];
  }
};
