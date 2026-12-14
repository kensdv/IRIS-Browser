/*
 * Extract the first N text entries of a zip into a folder, for a quick import
 * test without the whole pack.
 *
 *   node scripts/extract-sample.js <zip> <outDir> [count]
 */
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const { openZip } = require(path.join(root, "dist/main/cookies/zipArchive.js"));

(async () => {
  const zipPath = process.argv[2];
  const outDir = process.argv[3];
  const limit = Number(process.argv[4] || 20);
  const zip = await openZip(zipPath, process.env.ZIP_PASSWORD || undefined);
  const files = zip.entries.filter((entry) => !entry.directory && /\.(txt|json)$/i.test(entry.name));
  fs.mkdirSync(outDir, { recursive: true });
  let written = 0;
  for (const entry of files) {
    if (written >= limit) break;
    const name = path.basename(entry.name);
    fs.writeFileSync(path.join(outDir, `${written}_${name}`), await zip.read(entry.name));
    written++;
  }
  console.log(`wrote ${written} of ${files.length} entries to ${outDir}`);
  await zip.close();
})();
