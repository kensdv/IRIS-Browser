import Database from "better-sqlite3";
import path from "path";
import { app } from "electron";
import { migration001 } from "./001_initial";
import { migration002 } from "./002_fingerprint_mode";
import { migration003 } from "./003_proxy_passwords";

const migrations = [
  { version: 1, sql: migration001 },
  { version: 2, sql: migration002 },
  { version: 3, sql: migration003 }
];

export function getDatabasePath(): string {
  return path.join(app.getPath("userData"), "iris.db");
}

export function runMigrations(db: Database.Database): void {
  // Create migrations tracking table
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL
    )
  `);

  // Get applied migrations
  const applied = db
    .prepare("SELECT version FROM _migrations ORDER BY version")
    .all() as { version: number }[];
  const appliedVersions = new Set(applied.map((m) => m.version));

  // Run pending migrations
  for (const migration of migrations) {
    if (!appliedVersions.has(migration.version)) {
      console.log(`[IRIS] Running migration ${migration.version}`);
      db.exec(migration.sql);
      db.prepare("INSERT INTO _migrations (version, applied_at) VALUES (?, ?)").run(
        migration.version,
        Date.now()
      );
    }
  }
}
