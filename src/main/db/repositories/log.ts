import { getDatabase } from "../index";
import type { ActionLog } from "../../../shared/database";

export const logRepository = {
  list: (limit = 100): ActionLog[] => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM action_log ORDER BY ts DESC LIMIT ?");
    return stmt.all(limit) as ActionLog[];
  },

  listByProfile: (profileId: string, limit = 50): ActionLog[] => {
    const db = getDatabase();
    const stmt = db.prepare(
      "SELECT * FROM action_log WHERE profile_id = ? ORDER BY ts DESC LIMIT ?"
    );
    return stmt.all(profileId, limit) as ActionLog[];
  },

  add: (profileId: string | null, action: string, detail?: string): ActionLog => {
    const db = getDatabase();
    const stmt = db.prepare(
      "INSERT INTO action_log (ts, profile_id, action, detail) VALUES (?, ?, ?, ?)"
    );
    const result = stmt.run(Date.now(), profileId, action, detail || null);
    return logRepository.getById(result.lastInsertRowid as number)!;
  },

  getById: (id: number): ActionLog | undefined => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM action_log WHERE id = ?");
    return stmt.get(id) as ActionLog | undefined;
  },

  clear: (): void => {
    const db = getDatabase();
    db.prepare("DELETE FROM action_log").run();
  },

  clearBefore: (before: number): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM action_log WHERE ts < ?");
    stmt.run(before);
  }
};
