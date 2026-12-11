import Database from "better-sqlite3";
import path from "path";
import { app } from "electron";
import { migration001 } from "./001_initial";
import { migration002 } from "./002_fingerprint_mode";
import { migration003 } from "./003_proxy_passwords";
import { migration004 } from "./004_cookie_id";
import { migration as migration005 } from "./005_settings";
import { migration as migration006 } from "./006_remote_import";
import { migration as migration007 } from "./007_egress";

const migrations = [
  { version: 1, sql: migration001 },
  { version: 2, sql: migration002 },
  { version: 3, sql: migration003 },
  { version: 4, sql: migration004 },
  { version: 5, migration: migration005 },
  { version: 6, migration: migration006 },
  { version: 7, migration: migration007 }
];

export function getDatabasePath(): string {
  return path.join(app.getPath("userData"), "iris.db");
}

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL
    )
  `);

  const applied = db
    .prepare("SELECT version FROM _migrations ORDER BY version")
    .all() as { version: number }[];
  const appliedVersions = new Set(applied.map((m) => m.version));

  for (const migration of migrations) {
    if (!appliedVersions.has(migration.version)) {
      console.log(`[IRIS] Running migration ${migration.version}`);
      if (migration.sql) {
        db.exec(migration.sql);
      } else if (migration.migration) {
        migration.migration.up(db);
      }
      db.prepare("INSERT INTO _migrations (version, applied_at) VALUES (?, ?)").run(
        migration.version,
        Date.now()
      );
    }
  }
}
