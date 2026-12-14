#!/usr/bin/env node
/*
 * Import profiles from cookie logs without opening the UI.
 *
 * Usage:
 *   node scripts/import-cookie-logs.js "C:\path\to\logs" [--password SECRET]
 *        [--no-validate] [--verified-only] [--dry] [--max-files N] [--max-tests N]
 *        [--concurrency N] [--platforms fb,tiktok] [--out result.json]
 *
 * Encrypted zips: pass --password, or leave it out and the script asks (hidden
 * input). The password is used for the run only; it is never written anywhere.
 *
 * This uses the same parser/validator as the "Import Cookie from LOG files"
 * dialog in the app. Run `npm run build:main` first so dist/ is current.
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const { setUserDataPath } = require(path.join(root, "dist/main/db/index.js"));
const repositories = require(path.join(root, "dist/main/db/repositories/index.js"));
const { FingerprintGenerator } = require(path.join(root, "dist/main/fingerprint/generator.js"));
const { CookieLogImporter } = require(path.join(root, "dist/main/cookies/cookieLogImport.js"));

const args = process.argv.slice(2);
const sources = [];
const options = {
  validate: true,
  dryRun: false,
  concurrency: 16,
  maxFiles: 50000,
  maxNetworkTests: 0,
  platforms: undefined,
  out: null,
  password: undefined
};

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--dry") options.dryRun = true;
  else if (arg === "--no-validate") options.validate = false;
  else if (arg === "--verified-only") options.requireVerified = true;
  else if (arg === "--max-files") options.maxFiles = Number(args[++i]);
  else if (arg === "--max-tests") options.maxNetworkTests = Number(args[++i]);
  else if (arg === "--concurrency") options.concurrency = Number(args[++i]);
  else if (arg === "--since-days") options.modifiedAfter = Date.now() - Number(args[++i]) * 24 * 60 * 60 * 1000;
  else if (arg === "--out") options.out = args[++i];
  else if (arg === "--password") options.password = args[++i];
  else if (arg === "--platforms") options.platforms = args[++i].split(",").map((item) => item.trim()).filter(Boolean);
  else if (!arg.startsWith("--")) sources.push(arg);
}

/** Read a line with the echo off, so the password never appears on screen. */
function askHidden(prompt) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      const readline = require("readline");
      const rl = readline.createInterface({ input: stdin, output: process.stdout });
      rl.question(prompt, (answer) => {
        rl.close();
        resolve(answer);
      });
      return;
    }
    process.stdout.write(prompt);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk) => {
      if (chunk === "\r" || chunk === "\n" || chunk === "\u0004") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        process.stdout.write("\n");
        resolve(value);
        return;
      }
      if (chunk === "\u0003") {
        stdin.setRawMode(false);
        process.stdout.write("\n");
        process.exit(1);
      }
      if (chunk === "\u007f" || chunk === "\b") {
        value = value.slice(0, -1);
        return;
      }
      value += chunk;
    };
    stdin.on("data", onData);
  });
}

async function main() {
  if (sources.length === 0) {
    console.error("Give at least one folder or zip path.");
    process.exit(1);
  }

  const userData = path.join(process.env.APPDATA || "", "iris-browser");
  setUserDataPath(userData);

  const generator = new FingerprintGenerator();
  const importer = new CookieLogImporter();
  const startedAt = Date.now();

  // Ask before the scan starts when an archive is locked.
  if (!options.password) {
    try {
      const info = await importer.inspect(sources);
      const locked = info.sources.flatMap((item) => item.lockedArchives);
      if (locked.length > 0) {
        console.log(`Locked archive(s): ${locked.map((file) => path.basename(file)).join(", ")}`);
        options.password = (await askHidden("Archive password: ")).trim() || undefined;
      }
    } catch (error) {
      console.error("Could not inspect the source:", error.message);
    }
  }

  // Live profiles only: list() returns archived rows too, and a soft-deleted
  // profile must not block re-importing the same account.
  const profiles = repositories.profilesRepository.list(false);
  // Identity is the profile name ("Facebook · 10002325"), which is what the
  // importer compares, so the short description stays free of markers.
  const existingAccounts = profiles.flatMap((profile) => {
    const iconPlatform = profile.icon && profile.icon.startsWith("social:") ? profile.icon.slice(7) : undefined;
    // Unknown-platform cookie profiles use the cookie icon; key them as
    // "unknown", the same way the importer does.
    const platform = iconPlatform === "x" ? "twitter" : iconPlatform || "unknown";
    const base = profile.name.replace(/\s#\d+$/, "").trim();
    return base ? [`${platform}:${base}`] : [];
  });

  const summary = await importer.run(
    {
      ...options,
      sources,
      onProgress: (progress) => {
        const parts = [
          progress.phase,
          `files=${progress.scanned}`,
          `sets=${progress.candidates}`,
          `tested=${progress.tested}`,
          `valid=${progress.valid}`,
          `imported=${progress.imported}`
        ];
        if (progress.message) parts.push(progress.message);
        console.log(parts.join(" "));
      }
    },
    {
      existingNames: profiles.map((profile) => profile.name),
      existingAccounts,
      // Pinned Windows Chrome device, not a random OS: Facebook reads a random
      // platform change as an unknown device and blocks the cookie session.
      generateFingerprint: (geo) => generator.generatePinned(geo),
      createProfile: (input) =>
        repositories.profilesRepository.create({
          name: input.name,
          note: input.note,
          icon: input.icon,
          status: "stopped",
          fingerprint_mode: "random",
          fingerprint_json: input.fingerprintJson,
          expected_geo_json: input.expectedGeoJson,
          source_browser: "cookie-log"
        }),
      importCookies: (profileId, cookies) => {
        repositories.cookiesRepository.batchUpsert(profileId, cookies, "overwrite");
      },
      onProfileCreated: (profileId) => {
        try {
          const dir = path.join(userData, "profiles", profileId);
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, "cookies-pending"), String(Date.now()), "utf8");
        } catch {
          /* best effort */
        }
      }
    }
  );

  if (summary.needsPassword && summary.needsPassword.length > 0) {
    console.log(
      `\nStill locked: ${summary.needsPassword.map((file) => path.basename(file)).join(", ")}. ` +
        "Run again with the right --password."
    );
  }

  const elapsed = Math.round((Date.now() - startedAt) / 1000);
  console.log(
    `\nDone in ${elapsed}s: scanned=${summary.scannedFiles} sets=${summary.parsedSets} ` +
      `candidates=${summary.candidates} tested=${summary.tested} valid=${summary.valid} ` +
      `verified=${summary.verified ?? 0} ` +
      `imported=${summary.imported} duplicates=${summary.duplicates} errors=${summary.errors.length}`
  );
  if (options.out) {
    fs.mkdirSync(path.dirname(path.resolve(options.out)), { recursive: true });
    fs.writeFileSync(options.out, JSON.stringify(summary, null, 2), "utf8");
    console.log(`Wrote ${options.out}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
