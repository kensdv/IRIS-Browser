import { getDatabase } from "../index";
import type { Cookie } from "../../../shared/database";

export const cookiesRepository = {
  list: (profileId: string): Cookie[] => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM cookies WHERE profile_id = ?");
    return stmt.all(profileId) as Cookie[];
  },

  upsert: (cookie: Cookie): void => {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT OR REPLACE INTO cookies (profile_id, domain, name, value, path, expires, http_only, secure, same_site)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      cookie.profile_id,
      cookie.domain,
      cookie.name,
      cookie.value || null,
      cookie.path,
      cookie.expires || null,
      cookie.http_only,
      cookie.secure,
      cookie.same_site
    );
  },

  delete: (profileId: string, domain: string, name: string, path: string): void => {
    const db = getDatabase();
    const stmt = db.prepare(
      "DELETE FROM cookies WHERE profile_id = ? AND domain = ? AND name = ? AND path = ?"
    );
    stmt.run(profileId, domain, name, path);
  },

  clearProfile: (profileId: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM cookies WHERE profile_id = ?");
    stmt.run(profileId);
  }
};
