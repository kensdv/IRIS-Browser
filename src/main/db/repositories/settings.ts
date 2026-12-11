import { getDatabase } from "../index";
import type { Setting } from "../../../shared/database";

export const settingsRepository = {
  get: (key: string): string | undefined => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT value FROM settings WHERE key = ?");
    const result = stmt.get(key) as { value: string } | undefined;
    return result?.value;
  },

  set: (key: string, value: string): void => {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    stmt.run(key, value);
  },

  delete: (key: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM settings WHERE key = ?");
    stmt.run(key);
  },

  getAll: (): Setting[] => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM settings");
    return stmt.all() as Setting[];
  }
};
