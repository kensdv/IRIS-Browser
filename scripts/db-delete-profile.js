/*
 * Delete profiles by name, with % as a LIKE wildcard (test cleanup):
 *   node scripts/db-delete-profile.js "expressvpn.com%"
 */
const fs = require("fs");
const path = require("path");
const D = require("better-sqlite3");
const db = new D(path.join(process.env.APPDATA, "iris-browser", "iris.db"));
const pattern = process.argv[2];
if (!pattern) {
  console.error("Give a profile name or LIKE pattern.");
  process.exit(1);
}
const rows = db
  .prepare("SELECT id, name FROM profiles WHERE name LIKE ?")
  .all(pattern.includes("%") ? pattern : `${pattern}%`);
for (const row of rows) {
  db.prepare("DELETE FROM cookies WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM profile_tags WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM tasks WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM profiles WHERE id = ?").run(row.id);
  fs.rmSync(path.join(process.env.APPDATA, "iris-browser", "profiles", row.id), {
    recursive: true,
    force: true
  });
}
console.log(`Deleted ${rows.length} profile(s) matching "${pattern}"`);
