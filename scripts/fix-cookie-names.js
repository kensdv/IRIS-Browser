/*
 * Remove unknown-platform cookie-log profiles whose name was clamped before
 * the identity suffix. Those names look like "account.protonvpn.co" and made
 * every session on a long domain collide into a single profile.
 *
 * Run `npm run build:main` first, then re-import the packs; the importer now
 * shortens the host so " <hash>" always survives the 20-character limit.
 *
 *   node scripts/fix-cookie-names.js [--dry]
 */
const fs = require("fs");
const path = require("path");
const D = require("better-sqlite3");

const dry = process.argv.includes("--dry");
const db = new D(path.join(process.env.APPDATA, "iris-browser", "iris.db"));
const profilesDir = path.join(process.env.APPDATA, "iris-browser", "profiles");

const rows = db
  .prepare(
    "SELECT id, name FROM profiles WHERE source_browser = 'cookie-log' AND icon = '🍪' AND name NOT LIKE 'Cookies · %'"
  )
  .all();

const broken = rows.filter((row) => row.name.includes(".") && !/ [0-9a-f]{5}$/.test(row.name));
console.log(`${broken.length} of ${rows.length} unknown profiles lost their identity suffix.`);

for (const row of broken) {
  if (dry) {
    console.log(`  would delete ${row.name}`);
    continue;
  }
  db.prepare("DELETE FROM cookies WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM profile_tags WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM tasks WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM profiles WHERE id = ?").run(row.id);
  // The app may hold files open in a running profile folder; the row is what
  // matters, so a locked folder must not abort the whole cleanup.
  try {
    fs.rmSync(path.join(profilesDir, row.id), { recursive: true, force: true });
  } catch {
    /* leftover folder is harmless */
  }
}
console.log(`${dry ? "Would delete" : "Deleted"} ${broken.length} profiles.`);
