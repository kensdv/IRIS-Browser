import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { app } from "electron";

const MIGRATIONS_DIR = path.join(__dirname, "migrations");
const MIGRATIONS_TABLE = "_migrations";

export interface Migration {
  version: number;
  name: string;
  up: string;
}

export function getMigrations(): Migration[] {
  const migrations: Migration[] = [];
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".ts"));

  for (const file of files.sort()) {
    const match = file.match(/^(\d+)_(.+)\.ts$/);
    if (match) {
      const version = parseInt(match[1], 10);
      const name = match[2];
      const module = require(path.join(MIGRATIONS_DIR, file));
      migrations.push({ version, name, up: module.migration001 || module[`migration${version}`] });
    }
  }

  return migrations;
}

export function runMigrations(db: Database.Database): void {
  // Create migrations table if it doesn't exist
  db.exec(`
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    )
  `);

  const migrations = getMigrations();
  const appliedVersions = db
    .prepare("SELECT version FROM _migrations ORDER BY version")
    .all() as { version: number }[];
  const appliedSet = new Set(appliedVersions.map((v) => v.version));

  for (const migration of migrations) {
    if (!appliedSet.has(migration.version)) {
      console.log(`Applying migration ${migration.version}: ${migration.name}`);
      db.exec(migration.up);
      db.prepare(
        "INSERT INTO _migrations (version, name, applied_at) VALUES (?, ?, ?)"
      ).run(migration.version, migration.name, Date.now());
    }
  }
}

export function getDatabasePath(): string {
  const userDataPath = app.getPath("userData");
  return path.join(userDataPath, "iris.db");
}
