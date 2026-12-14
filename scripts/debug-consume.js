const path = require("path");
const root = path.join(__dirname, "..");
const { openZip } = require(path.join(root, "dist/main/cookies/zipArchive.js"));
const { CookieLogImporter } = require(path.join(root, "dist/main/cookies/cookieLogImport.js"));

(async () => {
  const zip = await openZip(process.argv[2]);
  const files = zip.entries.filter((entry) => !entry.directory && /\.(txt|json)$/i.test(entry.name));
  const target = files[Number(process.argv[3] || 1)];
  const text = (await zip.read(target.name)).toString("utf8");
  const importer = new CookieLogImporter();
  const state = {
    scanned: 1,
    parsedSets: 0,
    candidates: [],
    errors: [],
    maxFiles: 50000,
    aborted: false,
    needsPassword: []
  };
  await importer.consumeContent(text, target.name, state, { sources: [] });
  console.log("parsedSets", state.parsedSets, "candidates", state.candidates.length);
  console.log(
    state.candidates.map((candidate) => ({
      platform: candidate.platform,
      cookies: candidate.cookies.length,
      required: candidate.requiredPresent,
      account: candidate.account,
      country: candidate.country,
      name: candidate.displayName
    }))
  );
  await zip.close();
})();
