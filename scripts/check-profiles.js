/*
 * Check stored cookie-log profiles against the live platform.
 *
 *   node scripts/check-profiles.js [--platform facebook,tiktok] [--limit 50]
 *
 * Uses the same validators as the importer, but reads the cookies that were
 * actually written to the database, so it answers "is this profile really
 * logged in?", not "does the log look plausible?".
 */
const path = require("path");
const root = path.join(__dirname, "..");
const D = require("better-sqlite3");
const { CookieLogImporter } = require(path.join(root, "dist/main/cookies/cookieLogImport.js"));

const args = process.argv.slice(2);
const arg = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const platforms = (arg("--platform") || "facebook,tiktok,instagram,twitter,google,youtube,linkedin,reddit")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const limit = Number(arg("--limit") || 25);

const db = new D(path.join(process.env.APPDATA, "iris-browser", "iris.db"), { readonly: true });
const importer = new CookieLogImporter();

function platformOf(icon) {
  if (!icon || !icon.startsWith("social:")) return undefined;
  const value = icon.slice("social:".length);
  return value === "x" ? "twitter" : value;
}

(async () => {
  const rows = db
    .prepare("SELECT id, name, icon FROM profiles WHERE source_browser = 'cookie-log' AND icon LIKE 'social:%'")
    .all();
  const byPlatform = new Map();
  for (const row of rows) {
    const platform = platformOf(row.icon);
    if (!platform || !platforms.includes(platform)) continue;
    if (!byPlatform.has(platform)) byPlatform.set(platform, []);
    byPlatform.get(platform).push(row);
  }

  const cookieStmt = db.prepare(
    "SELECT domain, name, value, path, expires, http_only, secure, same_site FROM cookies WHERE profile_id = ?"
  );

  for (const [platform, list] of byPlatform) {
    const sample = list.slice(0, limit);
    let alive = 0;
    const reasons = {};
    for (const profile of sample) {
      const cookies = cookieStmt.all(profile.id).map((cookie) => ({
        domain: cookie.domain,
        name: cookie.name,
        value: cookie.value || "",
        path: cookie.path || "/",
        expires: cookie.expires || undefined,
        httpOnly: cookie.http_only === 1,
        secure: cookie.secure === 1,
        sameSite: cookie.same_site || "lax"
      }));
      const outcome = await importer.validateCandidate({
        platform,
        cookies,
        source: profile.name,
        account: undefined,
        displayName: profile.name,
        icon: profile.icon,
        requiredPresent: true,
        expired: false,
        score: 0,
        valid: false,
        tested: false
      });
      // A rate-limited presence check is not a live session.
      if (outcome.valid && outcome.verified !== false) alive++;
      else reasons[outcome.reason || "unknown"] = (reasons[outcome.reason || "unknown"] || 0) + 1;
    }
    console.log(
      `${platform}: ${alive}/${sample.length} alive (of ${list.length} stored)`,
      Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 4)
    );
  }
})();
