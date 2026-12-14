import Database from "better-sqlite3";
import path from "path";
import { migration001 } from "./001_initial";
import { migration002 } from "./002_fingerprint_mode";
import { migration003 } from "./003_proxy_passwords";
import { migration004 } from "./004_cookie_id";
import { migration as migration005 } from "./005_settings";
import { migration as migration006 } from "./006_remote_import";
import { migration as migration007 } from "./007_egress";
import { migration as migration008 } from "./008_cookies_unique";
import { migration as migration009 } from "./009_octo_features";
import { migration as migration010 } from "./010_egress_warning";
import { migration as migration011 } from "./011_browser_profile_titles";

const migrations = [
  { version: 1, sql: migration001 },
  { version: 2, sql: migration002 },
  { version: 3, sql: migration003 },
  { version: 4, sql: migration004 },
  { version: 5, migration: migration005 },
  { version: 6, migration: migration006 },
  { version: 7, migration: migration007 },
  { version: 8, migration: migration008 },
  { version: 9, migration: migration009 },
  { version: 10, migration: migration010 },
  { version: 11, migration: migration011 }
];

export function getDatabasePath(userDataPath: string): string {
  return path.join(userDataPath, "iris.db");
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
      try {
        if (migration.sql) {
          db.exec(migration.sql);
        } else if (migration.migration) {
          migration.migration.up(db);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[IRIS] Migration ${migration.version} failed: ${message}`);
        throw new Error(`Migration ${migration.version} failed: ${message}`, { cause: error });
      }
      db.prepare("INSERT INTO _migrations (version, applied_at) VALUES (?, ?)").run(
        migration.version,
        Date.now()
      );
    }
  }
}
