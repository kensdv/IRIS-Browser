const D = require("better-sqlite3");
const path = require("path");
const db = new D(path.join(process.env.APPDATA, "iris-browser", "iris.db"));
const pattern = process.argv[2] || "Microsoft · %";
const rows = db.prepare("SELECT id, name FROM profiles WHERE source_browser = 'cookie-log' AND name LIKE ?").all(pattern);
for (const row of rows) {
  db.prepare("DELETE FROM cookies WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM profile_tags WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM tasks WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM profiles WHERE id = ?").run(row.id);
}
console.log(`Deleted ${rows.length} profiles matching ${pattern}`);
