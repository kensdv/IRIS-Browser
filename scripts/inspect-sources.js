/*
 * Report what an importer source is: cookie log or harvest zip, locked or not.
 *
 *   node scripts/inspect-sources.js <path> [<path> ...]
 */
const path = require("path");
const fs = require("fs");

const root = path.join(__dirname, "..");
const { openZip, zipNeedsPassword } = require(path.join(root, "dist/main/cookies/zipArchive.js"));

(async () => {
  for (const source of process.argv.slice(2)) {
    const stat = fs.statSync(source);
    if (stat.isDirectory()) {
      const files = fs.readdirSync(source, { withFileTypes: true });
      console.log(`${path.basename(source)}  folder, ${files.length} entries`);
      continue;
    }
    const isZip = source.toLowerCase().endsWith(".zip");
    if (!isZip) {
      console.log(`${path.basename(source)}  file, ${(stat.size / 1024).toFixed(1)} KB`);
      continue;
    }
    const locked = await zipNeedsPassword(source);
    const zip = await openZip(source, process.env.ZIP_PASSWORD || undefined);
    const files = zip.entries.filter((entry) => !entry.directory);
    const manifest = files.find((entry) => entry.name === "manifest.json");
    const zips = files.filter((entry) => entry.name.toLowerCase().endsWith(".zip")).length;
    const cookies = files.filter((entry) => /(^|\/)cookies\.(txt|json)$/i.test(entry.name)).length;
    const texts = files.filter((entry) => /\.(txt|json)$/i.test(entry.name)).length;
    let host = "";
    if (manifest) {
      try {
        host = JSON.parse((await zip.read("manifest.json")).toString("utf8")).hostname || "";
      } catch {
        /* ignore */
      }
    }
    console.log(
      `${path.basename(source)}  ${locked ? "LOCKED" : "open"}  ${files.length} files, ` +
        `${texts} txt/json, ${cookies} cookies.*, ${zips} nested zip` +
        (manifest ? `, HARVEST manifest host=${host}` : "  (cookie log)")
    );
    await zip.close();
  }
})();
