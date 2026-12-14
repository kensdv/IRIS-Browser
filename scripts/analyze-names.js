const D = require("better-sqlite3");
const p = require("path");
const db = new D(p.join(process.env.APPDATA, "iris-browser", "iris.db"), { readonly: true });
const rows = db
  .prepare("SELECT id, name, icon, note FROM profiles WHERE source_browser = 'cookie-log' AND icon = '🍪'")
  .all();
console.log("unknown cookie-log profiles", rows.length);
const noSpace = rows.filter((r) => !r.name.includes(" "));
const shortHash = rows.filter((r) => / [0-9a-f]{1,4}$/.test(r.name));
const good = rows.filter((r) => / [0-9a-f]{5}$/.test(r.name));
const other = rows.filter((r) => !noSpace.includes(r) && !shortHash.includes(r) && !good.includes(r));
console.log("collapsed (host only, no suffix)", noSpace.length, "clamped hash", shortHash.length, "good", good.length, "other", other.length);
console.log("collapsed sample", noSpace.slice(0, 10).map((r) => `${r.name} (${r.name.length})`));
console.log("other sample", other.slice(0, 10).map((r) => `${r.name} | ${r.note}`));
const byHost = {};
for (const r of noSpace) byHost[r.name] = (byHost[r.name] || 0) + 1;
console.log("collapsed duplicates", Object.entries(byHost).filter(([, n]) => n > 1).length);
