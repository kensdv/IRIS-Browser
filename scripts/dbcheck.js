const D = require("better-sqlite3");
const path = require("path");
const db = new D(path.join(process.env.APPDATA, "iris-browser", "iris.db"), { readonly: true });
const rows = db
  .prepare("SELECT name, icon, expected_geo_json, note, fingerprint_json FROM profiles WHERE source_browser = 'cookie-log' ORDER BY created_at DESC")
  .all();
console.log(
  rows.map((r) => ({
    name: r.name,
    icon: r.icon,
    geo: r.expected_geo_json,
    note: (r.note || "").split("\n").slice(0, 2).join(" | ")
  }))
);
console.log("total", rows.length);
