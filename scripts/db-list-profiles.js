const D = require("better-sqlite3");
const path = require("path");
const db = new D(path.join(process.env.APPDATA, "iris-browser", "iris.db"), { readonly: true });
const rows = db
  .prepare("SELECT id, name, source_browser, machine_hostname, folder_id, created_at FROM profiles ORDER BY created_at DESC LIMIT 60")
  .all();
console.log(
  rows.map((r) => ({
    name: r.name,
    src: r.source_browser,
    host: r.machine_hostname,
    folder: r.folder_id ? r.folder_id.slice(0, 8) : ""
  }))
);
console.log("folders", db.prepare("SELECT id, name FROM folders").all().map((f) => ({ id: f.id.slice(0, 8), name: f.name })));
console.log("profile count", db.prepare("SELECT COUNT(*) c FROM profiles").get().c);
