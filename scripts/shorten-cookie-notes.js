/*
 * Rewrite the long "Imported from cookie log: ... Account: ... Country: ..."
 * descriptions on existing cookie-log profiles into the short form:
 *
 *   US · user@example.com · visit facebook.com
 *
 * Only touches profiles with source_browser = 'cookie-log' whose note still
 * starts with "Imported from cookie log". Run `npm run build:main` first.
 *
 *   node scripts/shorten-cookie-notes.js [--dry]
 */
const path = require("path");

const root = path.join(__dirname, "..");
const { shortProfileNote } = require(path.join(root, "dist/main/cookies/cookieLogImport.js"));
const D = require("better-sqlite3");

const dry = process.argv.includes("--dry");
const db = new D(path.join(process.env.APPDATA, "iris-browser", "iris.db"));

const NAME_PLATFORM = {
  facebook: "facebook",
  tiktok: "tiktok",
  instagram: "instagram",
  "x (twitter)": "twitter",
  twitter: "twitter",
  google: "google",
  youtube: "youtube",
  linkedin: "linkedin",
  reddit: "reddit",
  discord: "discord",
  snapchat: "snapchat",
  telegram: "telegram",
  spotify: "spotify",
  netflix: "netflix",
  amazon: "amazon",
  github: "github",
  microsoft: "microsoft",
  apple: "apple",
  pinterest: "pinterest",
  twitch: "twitch",
  whatsapp: "whatsapp"
};

function platformOf(row) {
  if (row.icon && row.icon.startsWith("social:")) {
    const value = row.icon.slice("social:".length);
    return value === "x" ? "twitter" : value;
  }
  const prefix = String(row.name || "").split(" · ")[0].trim().toLowerCase();
  return NAME_PLATFORM[prefix] || "unknown";
}

function countryOf(row) {
  if (row.expected_geo_json) {
    try {
      const geo = JSON.parse(row.expected_geo_json);
      if (geo && typeof geo.country === "string" && geo.country.length === 2) return geo.country.toUpperCase();
    } catch {
      /* ignore */
    }
  }
  const match = String(row.note || "").match(/^Country:\s*([A-Za-z]{2})\s*$/m);
  return match ? match[1].toUpperCase() : undefined;
}

function accountOf(row) {
  const fromNote = String(row.note || "").match(/^Account:\s*(.+)$/m);
  if (fromNote) return fromNote[1].trim();
  const parts = String(row.name || "").split(" · ");
  return parts.length > 1 ? parts.slice(1).join(" · ").trim() : undefined;
}

const rows = db
  .prepare(
    "SELECT id, name, note, icon, expected_geo_json FROM profiles WHERE source_browser = 'cookie-log' AND note LIKE 'Imported from cookie log%'"
  )
  .all();

const update = db.prepare("UPDATE profiles SET note = ? WHERE id = ?");
let changed = 0;
for (const row of rows) {
  const platform = platformOf(row);
  const note = shortProfileNote(platform, countryOf(row), accountOf(row));
  if (!note || note === row.note) continue;
  changed++;
  if (dry) {
    console.log(`${row.name}\n  old: ${String(row.note || "").replace(/\n/g, " | ")}\n  new: ${note}`);
  } else {
    update.run(note, row.id);
  }
}
console.log(`${dry ? "Would update" : "Updated"} ${changed} of ${rows.length} cookie-log profiles.`);
