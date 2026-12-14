/*
 * Rewrite the fingerprint of every imported cookie-log profile to one coherent
 * Windows Chrome device (plus the cookie's country/timezone).
 *
 * A random OS per import made Facebook treat the session as an unknown device.
 * Run `npm run build:main` first.
 *
 *   node scripts/pin-cookie-fingerprints.js [--dry]
 */
const path = require("path");

const root = path.join(__dirname, "..");
const { FingerprintGenerator } = require(path.join(root, "dist/main/fingerprint/generator.js"));
const D = require("better-sqlite3");

const dry = process.argv.includes("--dry");
const db = new D(path.join(process.env.APPDATA, "iris-browser", "iris.db"));
const generator = new FingerprintGenerator();

const rows = db
  .prepare("SELECT id, name, expected_geo_json FROM profiles WHERE source_browser = 'cookie-log'")
  .all();

const update = db.prepare("UPDATE profiles SET fingerprint_json = ?, fingerprint_mode = 'random' WHERE id = ?");
let changed = 0;
for (const row of rows) {
  let geo;
  if (row.expected_geo_json) {
    try {
      const parsed = JSON.parse(row.expected_geo_json);
      if (parsed && typeof parsed === "object") geo = parsed;
    } catch {
      /* keep the default device */
    }
  }
  const fingerprint = generator.generatePinned(geo);
  changed++;
  if (!dry) update.run(JSON.stringify(fingerprint), row.id);
}
console.log(`${dry ? "Would pin" : "Pinned"} ${changed} cookie-log profiles to Windows Chrome.`);
