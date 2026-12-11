import Database from "better-sqlite3";
import path from "path";
import { runMigrations, getDatabasePath } from "./migrations";

let db: Database.Database | null = null;
let userDataPath: string | null = null;

export function setUserDataPath(path: string): void {
  userDataPath = path;
}

export function getDatabase(): Database.Database {
  if (!db) {
    if (!userDataPath) {
      throw new Error("userDataPath not set. Call setUserDataPath() before getDatabase().");
    }
    const dbPath = getDatabasePath(userDataPath);
    const dbDir = path.dirname(dbPath);

    // Ensure directory exists
    const fs = require("fs");
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    db = new Database(dbPath);
    db.pragma("journal_mode = WAL");
    runMigrations(db);
  }
  return db;
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}
