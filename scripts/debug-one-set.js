const path = require("path");
const root = path.join(__dirname, "..");
const { openZip } = require(path.join(root, "dist/main/cookies/zipArchive.js"));
const { CookieParser } = require(path.join(root, "dist/main/cookies/cookieParser.js"));

(async () => {
  const zip = await openZip(process.argv[2]);
  const files = zip.entries.filter((entry) => !entry.directory && /\.(txt|json)$/i.test(entry.name));
  const target = files[Number(process.argv[3] || 0)];
  const text = (await zip.read(target.name)).toString("utf8");
  console.log("entry", target.name, "chars", text.length);
  const parsed = await new CookieParser().parse(text, target.name);
  console.log("format", parsed.format, "cookies", parsed.cookies.length, "skipped", parsed.skipped);
  const domains = {};
  for (const cookie of parsed.cookies) domains[cookie.domain] = (domains[cookie.domain] || 0) + 1;
  console.log("domains", domains);
  console.log("names", parsed.cookies.map((cookie) => cookie.name));
  await zip.close();
})();
