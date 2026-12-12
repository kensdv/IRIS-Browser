import { getDatabase } from "../index";
import type { Extension, CreateExtension } from "../../../shared/database";

export const extensionsRepository = {
  list: (): Extension[] =>
    getDatabase().prepare("SELECT * FROM extensions ORDER BY name").all() as Extension[],

  getById: (id: string): Extension | undefined =>
    getDatabase().prepare("SELECT * FROM extensions WHERE id = ?").get(id) as Extension | undefined,

  create: (data: CreateExtension): Extension => {
    const db = getDatabase();
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO extensions (id, name, version, description, icon_url, source, url, path, auto_update, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      data.name,
      data.version ?? null,
      data.description ?? null,
      data.icon_url ?? null,
      data.source,
      data.url ?? null,
      data.path ?? null,
      data.auto_update ?? 1,
      Date.now()
    );
    return extensionsRepository.getById(id)!;
  },

  update: (id: string, data: Partial<CreateExtension>): Extension | undefined => {
    const db = getDatabase();
    const updates: string[] = [];
    const values: any[] = [];
    for (const column of ["name", "version", "description", "icon_url", "source", "url", "path", "auto_update"] as const) {
      if (Object.prototype.hasOwnProperty.call(data, column)) {
        updates.push(`${column} = ?`);
        values.push((data as Record<string, unknown>)[column] ?? null);
      }
    }
    if (updates.length) {
      values.push(id);
      db.prepare(`UPDATE extensions SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }
    return extensionsRepository.getById(id);
  },

  delete: (id: string): void => {
    const db = getDatabase();
    db.prepare("DELETE FROM extension_assignments WHERE extension_id = ?").run(id);
    db.prepare("DELETE FROM extensions WHERE id = ?").run(id);
  },

  assignmentsForProfile: (profileId: string): { extension_id: string; enabled: number }[] =>
    getDatabase().prepare("SELECT extension_id, enabled FROM extension_assignments WHERE profile_id = ?").all(profileId) as { extension_id: string; enabled: number }[],

  setAssignments: (profileId: string, extensionIds: string[]): void => {
    const db = getDatabase();
    db.prepare("DELETE FROM extension_assignments WHERE profile_id = ?").run(profileId);
    const stmt = db.prepare("INSERT INTO extension_assignments (extension_id, profile_id, enabled) VALUES (?, ?, 1)");
    for (const extensionId of extensionIds) stmt.run(extensionId, profileId);
  },

  batchSetAssignments: (profileIds: string[], extensionIds: string[]): void => {
    const db = getDatabase();
    const stmt = db.prepare("INSERT OR REPLACE INTO extension_assignments (extension_id, profile_id, enabled) VALUES (?, ?, 1)");
    for (const profileId of profileIds) {
      for (const extensionId of extensionIds) stmt.run(extensionId, profileId);
    }
  }
};
