const D = require("better-sqlite3");
const path = require("path");
const fs = require("fs");
const db = new D(path.join(process.env.APPDATA, "iris-browser", "iris.db"));
const rows = db
  .prepare("SELECT id, name, source_browser, created_at FROM profiles WHERE machine_hostname = ? ORDER BY created_at")
  .all("RUBICON-ADMIN");
console.log(rows.map((r) => ({ id: r.id, name: r.name, browser: r.source_browser, t: new Date(r.created_at).toISOString() })));

const seen = new Set();
const dups = [];
for (const row of rows) {
  const key = `${row.source_browser}:${row.name}`;
  if (seen.has(key)) dups.push(row);
  else seen.add(key);
}
console.log("duplicates", dups.map((r) => r.id));
for (const row of dups) {
  db.prepare("DELETE FROM cookies WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM profile_tags WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM tasks WHERE profile_id = ?").run(row.id);
  db.prepare("DELETE FROM profiles WHERE id = ?").run(row.id);
  const dir = path.join(process.env.APPDATA, "iris-browser", "profiles", row.id);
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
}
console.log("deleted", dups.length);
