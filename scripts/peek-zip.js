/* Print the first N text entries of a zip: node scripts/peek-zip.js <zip> [count] */
const path = require("path");
const root = path.join(__dirname, "..");
const { openZip } = require(path.join(root, "dist/main/cookies/zipArchive.js"));

(async () => {
  const zipPath = process.argv[2];
  const limit = Number(process.argv[3] || 3);
  const zip = await openZip(zipPath, process.env.ZIP_PASSWORD || undefined);
  const files = zip.entries.filter((entry) => !entry.directory && /\.(txt|json)$/i.test(entry.name));
  console.log(`${path.basename(zipPath)}: ${files.length} text entries`);
  for (const entry of files.slice(0, limit)) {
    const data = (await zip.read(entry.name)).toString("utf8");
    console.log(`\n--- ${entry.name} (${data.length} chars) ---`);
    console.log(data.slice(0, 900));
  }
  await zip.close();
})();
