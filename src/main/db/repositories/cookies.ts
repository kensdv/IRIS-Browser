import crypto from "crypto";
import { getDatabase } from "../index";
import type { Cookie } from "../../../shared/database";
import type { ParsedCookie } from "../../../shared/cookies";

export type ConflictPolicy = "skip" | "overwrite" | "keep_both";

export interface BatchUpsertResult {
  added: number;
  skipped: number;
  updated: number;
  failed?: number;
}

export const cookiesRepository = {
  list: (profileId: string): Cookie[] => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM cookies WHERE profile_id = ? ORDER BY domain, name");
    return stmt.all(profileId) as Cookie[];
  },

  upsert: (cookie: Cookie): void => {
    try {
      const db = getDatabase();
      const stmt = db.prepare(`
        INSERT INTO cookies (id, profile_id, domain, name, value, path, expires, http_only, secure, same_site)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(profile_id, domain, name, path) DO UPDATE SET
          value = excluded.value,
          expires = excluded.expires,
          http_only = excluded.http_only,
          secure = excluded.secure,
          same_site = excluded.same_site
      `);
      stmt.run(
        cookie.id,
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
    } catch (error) {
      console.error(`[IRIS] Cookie upsert failed for ${cookie.domain}/${cookie.name}:`, error);
    }
  },

  checkConflicts: (profileId: string, cookies: ParsedCookie[]): { existing: string[] } => {
    const db = getDatabase();
    const conflicts: string[] = [];

    for (const cookie of cookies) {
      const stmt = db.prepare(
        "SELECT 1 FROM cookies WHERE profile_id = ? AND domain = ? AND name = ? AND path = ?"
      );
      const result = stmt.get(profileId, cookie.domain, cookie.name, cookie.path);
      if (result) {
        conflicts.push(`${cookie.domain}/${cookie.name}`);
      }
    }

    return { existing: conflicts };
  },

  batchUpsert: (
    profileId: string,
    cookies: ParsedCookie[],
    policy: ConflictPolicy = "overwrite"
  ): BatchUpsertResult => {
    const db = getDatabase();
    let added = 0;
    let skipped = 0;
    let updated = 0;
    let failed = 0;

    const findExisting = db.prepare(
      "SELECT id FROM cookies WHERE profile_id = ? AND domain = ? AND name = ? AND path = ?"
    );
    const updateStmt = db.prepare(`
      UPDATE cookies SET value = ?, expires = ?, http_only = ?, secure = ?, same_site = ?
      WHERE id = ?
    `);
    const insertStmt = db.prepare(`
      INSERT INTO cookies (id, profile_id, domain, name, value, path, expires, http_only, secure, same_site)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const cookie of cookies) {
      try {
        const existing = findExisting.get(
          profileId,
          cookie.domain,
          cookie.name,
          cookie.path
        ) as { id: string } | undefined;

        if (existing) {
          if (policy === "skip") {
            skipped++;
            continue;
          }
          if (policy === "overwrite") {
            updateStmt.run(
              cookie.value,
              cookie.expires || null,
              cookie.httpOnly ? 1 : 0,
              cookie.secure ? 1 : 0,
              cookie.sameSite,
              existing.id
            );
            updated++;
            continue;
          }
          // keep_both falls through to insert a new row.
        }

        insertStmt.run(
          crypto.randomUUID(),
          profileId,
          cookie.domain,
          cookie.name,
          cookie.value,
          cookie.path || "/",
          cookie.expires || null,
          cookie.httpOnly ? 1 : 0,
          cookie.secure ? 1 : 0,
          cookie.sameSite
        );
        added++;
      } catch (error) {
        failed++;
        console.error(
          `[IRIS] Cookie import failed for ${cookie.domain}/${cookie.name}:`,
          (error as Error).message
        );
      }
    }

    return { added, skipped, updated, failed };
  },

  delete: (profileId: string, domain: string, name: string, path: string): void => {
    const db = getDatabase();
    const stmt = db.prepare(
      "DELETE FROM cookies WHERE profile_id = ? AND domain = ? AND name = ? AND path = ?"
    );
    stmt.run(profileId, domain, name, path);
  },

  deleteById: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM cookies WHERE id = ?");
    stmt.run(id);
  },

  clearProfile: (profileId: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM cookies WHERE profile_id = ?");
    stmt.run(profileId);
  },

  search: (profileId: string, query: string): Cookie[] => {
    const db = getDatabase();
    const stmt = db.prepare(`
      SELECT * FROM cookies WHERE profile_id = ? AND (domain LIKE ? OR name LIKE ?)
      ORDER BY domain, name
    `);
    const pattern = `%${query}%`;
    return stmt.all(profileId, pattern, pattern) as Cookie[];
  }
};
