import type Database from "better-sqlite3";
import {
  browserIcon,
  machineProfileTitle,
  shortProfileTag,
  uniqueProfileName
} from "../../../shared/browserBrand";

/**
 * Older bulk imports named every profile after the browser engine
 * ("Chrome · Default", "Chrome · Profile 2"). Those titles are useless in a
 * list that is already grouped by browser. Rename them to the machine plus the
 * profile tag ("RUBICON-ADMIN · Main", "RUBICON-ADMIN · P2") and switch the
 * icon to the real browser logo.
 */
const BROWSER_PREFIX =
  /^(chrome|chromium|edge|firefox|brave|opera(?: gx)?|vivaldi|yandex|safari)\s*·\s*(.+)$/i;

export const migration = {
  up(db: Database.Database) {
    const rows = db
      .prepare(
        "SELECT id, name, source_browser, machine_hostname FROM profiles WHERE imported_at IS NOT NULL"
      )
      .all() as {
      id: string;
      name: string;
      source_browser: string | null;
      machine_hostname: string | null;
    }[];
    if (rows.length === 0) return;

    const taken = new Set(
      (db.prepare("SELECT name FROM profiles").all() as { name: string }[]).map((row) =>
        row.name.toLowerCase()
      )
    );
    const update = db.prepare("UPDATE profiles SET name = ?, icon = ? WHERE id = ?");

    for (const row of rows) {
      const icon = browserIcon(row.source_browser || "chrome");
      const match = String(row.name || "").match(BROWSER_PREFIX);
      if (!match) {
        // Keep the person's own title, but give it the right logo.
        update.run(row.name, icon, row.id);
        continue;
      }

      taken.delete(String(row.name || "").toLowerCase());
      const base = machineProfileTitle(row.machine_hostname || "", shortProfileTag(match[2]));
      const name = uniqueProfileName(base, taken);
      taken.add(name.toLowerCase());
      update.run(name, icon, row.id);
    }
  }
};
