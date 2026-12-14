import type Database from "better-sqlite3";

function addColumn(db: Database.Database, table: string, column: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export const migration = {
  up(db: Database.Database) {
    // Per-profile "don't warn me again" switch for IP/country mismatches.
    addColumn(db, "profiles", "egress_warning_disabled", "INTEGER DEFAULT 0");
  }
};
