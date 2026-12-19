import { getDatabase } from "../index";
import type { ActionLog } from "../../../shared/database";

export const logRepository = {
  list: (limit?: number): ActionLog[] => {
    const db = getDatabase();
    if (limit) {
      return db
        .prepare("SELECT * FROM action_log ORDER BY ts DESC LIMIT ?")
        .all(limit) as ActionLog[];
    }
    return db.prepare("SELECT * FROM action_log ORDER BY ts DESC").all() as ActionLog[];
  },

  listByProfile: (profileId: string, limit?: number): ActionLog[] => {
    const db = getDatabase();
    if (limit) {
      return db
        .prepare("SELECT * FROM action_log WHERE profile_id = ? ORDER BY ts DESC LIMIT ?")
        .all(profileId, limit) as ActionLog[];
    }
    return db
      .prepare("SELECT * FROM action_log WHERE profile_id = ? ORDER BY ts DESC")
      .all(profileId) as ActionLog[];
  },

  add: (profileId: string | null, action: string, detail?: string): ActionLog => {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO action_log (ts, profile_id, action, detail)
      VALUES (?, ?, ?, ?)
    `);
    stmt.run(Date.now(), profileId, action, detail || null);
    
    const lastId = db.prepare("SELECT last_insert_rowid() as id").get() as { id: number };
    
    return {
      id: lastId.id,
      ts: Date.now(),
      profile_id: profileId,
      action,
      detail: detail || null
    } as ActionLog;
  },

  clear: (): void => {
    const db = getDatabase();
    db.prepare("DELETE FROM action_log").run();
  },

  clearBefore: (before: number): void => {
    const db = getDatabase();
    db.prepare("DELETE FROM action_log WHERE ts < ?").run(before);
  }
};
