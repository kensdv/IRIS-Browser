export const migration = {
  version: 8,
  up: (db: any) => {
    // The cookies table may be missing on very old/partial databases.
    const table = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cookies'")
      .get() as { name?: string } | undefined;
    if (!table) {
      return;
    }

    const columns = (db.prepare("PRAGMA table_info(cookies)").all() as { name: string }[]).map(
      (c) => c.name
    );
    const required = ["profile_id", "domain", "name", "path"];
    if (!required.every((column) => columns.includes(column))) {
      return;
    }

    // Deduplicate by (profile_id, domain, name, path), keeping the newest row.
    db.exec(`
      DELETE FROM cookies
      WHERE rowid NOT IN (
        SELECT MAX(rowid) FROM cookies GROUP BY profile_id, domain, name, path
      )
    `);

    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_cookies_unique
      ON cookies(profile_id, domain, name, path)
    `);
  }
};
