// Worker for the cookie import benchmark. Runs the real CookieParser and the
// real cookies repository against its own SQLite database so workers never
// contend on one file.
const fs = require("fs");
const crypto = require("crypto");
const { setUserDataPath, getDatabase, closeDatabase } = require("../dist/main/db");
const { cookiesRepository } = require("../dist/main/db/repositories/cookies");
const { CookieParser } = require("../dist/main/cookies/cookieParser");

const parser = new CookieParser();

function keyOf(cookie) {
  return `${cookie.domain}\u0000${cookie.path || "/"}\u0000${cookie.name}`;
}

async function run({ files, dbDir }) {
  fs.rmSync(dbDir, { recursive: true, force: true });
  setUserDataPath(dbDir);
  const db = getDatabase();
  const insertProfile = db.prepare(
    "INSERT INTO profiles (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)"
  );
  const deleteProfile = db.prepare("DELETE FROM profiles WHERE id = ?");

  const results = [];
  for (const file of files) {
    const started = process.hrtime.bigint();
    try {
      const stat = fs.statSync(file);
      if (stat.size === 0) {
        results.push({ file, ok: false, empty: true, error: "empty file" });
        continue;
      }
      const text = fs.readFileSync(file, "utf8");
      const parsed = await parser.parse(text);
      if (!parsed.cookies.length) {
        results.push({
          file,
          ok: false,
          format: parsed.format,
          skipped: parsed.skipped,
          error: "no cookies recognized"
        });
        continue;
      }

      const nowMs = Date.now();
      const live = parsed.cookies.filter((c) => !c.expires || c.expires > nowMs).length;
      const expired = parsed.cookies.length - live;
      const profileId = `bench-${crypto.randomUUID()}`;
      const now = Date.now();
      insertProfile.run(profileId, "bench", now, now);
      const imported = cookiesRepository.batchUpsert(profileId, parsed.cookies, "overwrite");
      const stored = cookiesRepository.list(profileId);
      // A file may repeat the same (domain, path, name); the import keeps the
      // last value. Verify against that last occurrence, not every duplicate.
      const expected = new Map();
      for (const cookie of parsed.cookies) expected.set(keyOf(cookie), cookie);
      const byKey = new Map(stored.map((c) => [keyOf(c), c]));
      let valueMismatch = 0;
      for (const [key, cookie] of expected) {
        const hit = byKey.get(key);
        if (!hit || String(hit.value ?? "") !== String(cookie.value ?? "")) valueMismatch++;
      }
      const ok =
        stored.length === expected.size &&
        (imported.failed || 0) === 0 &&
        valueMismatch === 0;

      results.push({
        file,
        ok,
        format: parsed.format,
        parsed: parsed.cookies.length,
        stored: stored.length,
        unique: expected.size,
        duplicates: parsed.cookies.length - expected.size,
        live,
        expired,
        added: imported.added,
        updated: imported.updated,
        failedRows: imported.failed || 0,
        valueMismatch,
        ms: Number(process.hrtime.bigint() - started) / 1e6
      });
      deleteProfile.run(profileId);
    } catch (error) {
      results.push({ file, ok: false, error: error.message, ms: Number(process.hrtime.bigint() - started) / 1e6 });
    }
  }
  return results;
}

process.on("message", async (message) => {
  if (!message || message.type !== "run") return;
  try {
    const results = await run(message);
    closeDatabase();
    process.send({ type: "done", id: message.id, results });
  } catch (error) {
    try { closeDatabase(); } catch {}
    process.send({ type: "done", id: message.id, results: [], fatal: error.stack || error.message });
  }
});
