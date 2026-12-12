import { getDatabase } from "../index";
import type { Template, CreateTemplate } from "../../../shared/database";

const COLUMNS = [
  "name",
  "note",
  "icon",
  "os",
  "os_version",
  "screen",
  "fingerprint_mode",
  "fingerprint_preset_id",
  "fingerprint_json",
  "proxy_id",
  "proxy_ids_json",
  "folder_id",
  "tag_ids_json",
  "start_urls_json",
  "bookmarks_json",
  "storage_json",
  "dns",
  "flags",
  "disable_images_kb",
  "local_cache",
  "protect_api_delete",
  "password_hash",
  "extensions_json",
  "active",
  "sort_order"
] as const;

export const templatesRepository = {
  list: (): Template[] =>
    getDatabase().prepare("SELECT * FROM templates ORDER BY sort_order, name").all() as Template[],

  getById: (id: string): Template | undefined =>
    getDatabase().prepare("SELECT * FROM templates WHERE id = ?").get(id) as Template | undefined,

  getActive: (): Template | undefined =>
    getDatabase().prepare("SELECT * FROM templates WHERE active = 1 LIMIT 1").get() as Template | undefined,

  create: (data: CreateTemplate): Template => {
    const db = getDatabase();
    const id = crypto.randomUUID();
    const now = Date.now();
    const values: Record<string, unknown> = {
      name: data.name,
      note: data.note ?? null,
      icon: data.icon ?? null,
      os: data.os ?? null,
      os_version: data.os_version ?? null,
      screen: data.screen ?? null,
      fingerprint_mode: data.fingerprint_mode || "random",
      fingerprint_preset_id: data.fingerprint_preset_id ?? null,
      fingerprint_json: data.fingerprint_json ?? null,
      proxy_id: data.proxy_id ?? null,
      proxy_ids_json: data.proxy_ids_json ?? null,
      folder_id: data.folder_id ?? null,
      tag_ids_json: data.tag_ids_json ?? null,
      start_urls_json: data.start_urls_json ?? null,
      bookmarks_json: data.bookmarks_json ?? null,
      storage_json: data.storage_json ?? null,
      dns: data.dns ?? null,
      flags: data.flags ?? null,
      disable_images_kb: data.disable_images_kb ?? 10,
      local_cache: data.local_cache ?? 1,
      protect_api_delete: data.protect_api_delete ?? 0,
      password_hash: data.password_hash ?? null,
      extensions_json: data.extensions_json ?? null,
      active: data.active ?? 0,
      sort_order: data.sort_order ?? 0
    };
    const cols = ["id", "created_at", "updated_at", ...COLUMNS];
    db.prepare(`INSERT INTO templates (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(
      id,
      now,
      now,
      ...COLUMNS.map((column) => values[column])
    );
    return templatesRepository.getById(id)!;
  },

  update: (id: string, data: Partial<CreateTemplate>): Template | undefined => {
    const db = getDatabase();
    const updates: string[] = ["updated_at = ?"];
    const values: any[] = [Date.now()];
    for (const column of COLUMNS) {
      if (Object.prototype.hasOwnProperty.call(data, column)) {
        updates.push(`${column} = ?`);
        values.push((data as Record<string, unknown>)[column] ?? null);
      }
    }
    values.push(id);
    db.prepare(`UPDATE templates SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    return templatesRepository.getById(id);
  },

  setActive: (id: string, active: boolean): void => {
    const db = getDatabase();
    db.prepare("UPDATE templates SET active = 0, updated_at = ?").run(Date.now());
    if (active) {
      db.prepare("UPDATE templates SET active = 1, updated_at = ? WHERE id = ?").run(Date.now(), id);
    }
  },

  delete: (id: string): void => {
    getDatabase().prepare("DELETE FROM templates WHERE id = ?").run(id);
  }
};
