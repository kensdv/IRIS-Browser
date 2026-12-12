// Cookie import benchmark across every uploaded pack.
// - Builds a corpus by sampling each Telegram category zip (nested zips) plus
//   the already-extracted Cookies/ folder.
// - Splits the corpus across N worker processes (default 20). Each worker runs
//   the real parser + cookies repository against its own SQLite DB.
// - Optionally reruns the same corpus with one worker to report the speedup.
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { fork } = require("child_process");
const AdmZip = require("adm-zip");

const ROOT = path.resolve(__dirname, "..");
const TELEGRAM = path.join(process.env.USERPROFILE || "", "Downloads", "Telegram Desktop");
const CORPUS = path.join(process.env.TEMP || os.tmpdir(), "iris-cookie-corpus");
const WORKER = path.join(__dirname, "cookie-import-worker.js");
const COOKIE_EXT = /\.(txt|json|cookies|csv)$/i;

const WORKERS = Number(process.argv.find((a) => a.startsWith("--workers="))?.split("=")[1] || 20);
const BASELINE = process.argv.includes("--baseline");
const PER_INNER = Number(process.argv.find((a) => a.startsWith("--per-inner="))?.split("=")[1] || 6);
const INNER_PER_PACK = Number(process.argv.find((a) => a.startsWith("--inner="))?.split("=")[1] || 5);

function safe(name) {
  return String(name).replace(/[^\w.-]+/g, "_").slice(0, 80);
}

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (COOKIE_EXT.test(entry.name)) out.push(full);
  }
  return out;
}

function writeFile(dir, name, data) {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, safe(name));
  fs.writeFileSync(target, data);
  return target;
}

function sampleZip(zipPath, category) {
  const written = [];
  let zip;
  try {
    zip = new AdmZip(zipPath);
  } catch (error) {
    console.log("ZIP_SKIP", path.basename(zipPath), error.message);
    return written;
  }
  const entries = zip.getEntries();
  const innerZips = entries.filter((e) => !e.isDirectory && /\.zip$/i.test(e.entryName)).slice(0, INNER_PER_PACK);
  const direct = entries.filter((e) => !e.isDirectory && COOKIE_EXT.test(e.entryName)).slice(0, INNER_PER_PACK * PER_INNER);

  for (const entry of direct) {
    try {
      written.push(writeFile(path.join(CORPUS, category, "direct"), path.basename(entry.entryName), entry.getData()));
    } catch {}
  }

  for (const inner of innerZips) {
    let innerZip;
    try {
      innerZip = new AdmZip(inner.getData());
    } catch {
      continue;
    }
    const site = safe(path.basename(inner.entryName, ".zip"));
    const files = innerZip.getEntries().filter((e) => !e.isDirectory && COOKIE_EXT.test(e.entryName));
    for (const file of files.slice(0, PER_INNER)) {
      try {
        written.push(writeFile(path.join(CORPUS, category, site), path.basename(file.entryName), file.getData()));
      } catch {}
    }
  }
  return written;
}

function buildCorpus() {
  fs.rmSync(CORPUS, { recursive: true, force: true });
  fs.mkdirSync(CORPUS, { recursive: true });
  const sources = [];

  if (fs.existsSync(TELEGRAM)) {
    const packs = fs
      .readdirSync(TELEGRAM)
      .filter((name) => /COOKIES\.zip$/i.test(name))
      .map((name) => path.join(TELEGRAM, name))
      .filter((p) => {
        try {
          return fs.statSync(p).size > 0;
        } catch {
          return false;
        }
      });
    for (const pack of packs) {
      const category = safe(path.basename(pack, ".zip").replace(/_COOKIES$/i, ""));
      const written = sampleZip(pack, category);
      sources.push({ pack: path.basename(pack), count: written.length });
    }
  }

  // Everything already extracted in the repo (includes the 6k Gmail files).
  for (const file of walk(path.join(ROOT, "Cookies"))) {
    const rel = path.relative(path.join(ROOT, "Cookies"), file);
    const parts = rel.split(path.sep);
    const category = parts.length > 1 ? safe(parts[0]) : "local";
    const target = path.join(CORPUS, "local", category, safe(parts.slice(1).join("_") || path.basename(file)));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target);
  }

  return { sources, files: walk(CORPUS) };
}

function startWorker() {
  const child = fork(WORKER, [], { stdio: ["ignore", "inherit", "inherit", "ipc"] });
  const pending = new Map();
  child.on("message", (message) => {
    if (message && message.type === "done" && pending.has(message.id)) {
      const { resolve } = pending.get(message.id);
      pending.delete(message.id);
      resolve(message);
    }
  });
  return {
    run(id, files, dbDir) {
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        child.send({ type: "run", id, files, dbDir });
      });
    },
    kill() {
      child.kill();
    }
  };
}

async function runPool(files, workerCount, label) {
  const base = path.join(os.tmpdir(), `iris-cookie-bench-${label}-${crypto.randomBytes(3).toString("hex")}`);
  const workers = Array.from({ length: workerCount }, () => startWorker());
  const buckets = Array.from({ length: workerCount }, () => []);
  files.forEach((file, index) => buckets[index % workerCount].push(file));

  const started = Date.now();
  const responses = await Promise.all(
    workers.map((worker, index) =>
      worker.run(index, buckets[index], path.join(base, `w${index}`)).finally(() => worker.kill())
    )
  );
  const wallMs = Date.now() - started;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      fs.rmSync(base, { recursive: true, force: true });
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  const results = responses.flatMap((r) => r.results || []);
  return { label, workerCount, wallMs, results, fatals: responses.filter((r) => r.fatal).map((r) => r.fatal) };
}

function summarize(run) {
  const ok = run.results.filter((r) => r.ok);
  const failed = run.results.filter((r) => !r.ok);
  const totalParsed = run.results.reduce((n, r) => n + (r.parsed || 0), 0);
  const totalStored = run.results.reduce((n, r) => n + (r.stored || 0), 0);
  const totalLive = run.results.reduce((n, r) => n + (r.live || 0), 0);
  const totalExpired = run.results.reduce((n, r) => n + (r.expired || 0), 0);
  const filesWithLive = run.results.filter((r) => (r.live || 0) > 0).length;
  const filesAllExpired = run.results.filter((r) => (r.parsed || 0) > 0 && (r.live || 0) === 0).length;
  const formats = {};
  for (const r of run.results) {
    const key = r.format || "unknown";
    formats[key] = (formats[key] || 0) + 1;
  }
  const errors = {};
  for (const r of failed) {
    const key = r.empty ? "empty" : String(r.error || "unknown").split("\n")[0].slice(0, 80);
    errors[key] = (errors[key] || 0) + 1;
  }
  return {
    label: run.label,
    workers: run.workerCount,
    files: run.results.length,
    ok: ok.length,
    failed: failed.length,
    totalParsed,
    totalStored,
    totalLive,
    totalExpired,
    filesWithLive,
    filesAllExpired,
    wallMs: run.wallMs,
    filesPerSec: run.results.length / (run.wallMs / 1000),
    cookiesPerSec: totalParsed / (run.wallMs / 1000),
    formats,
    errors,
    failures: failed.slice(0, 12).map((r) => ({ file: path.basename(r.file), error: r.error, format: r.format })),
    fatals: run.fatals
  };
}

(async () => {
  console.log("BUILDING_CORPUS", CORPUS);
  const corpus = buildCorpus();
  console.log("CORPUS_SOURCES", JSON.stringify(corpus.sources));
  console.log("CORPUS_FILES", corpus.files.length);

  const multi = await runPool(corpus.files, WORKERS, `multi${WORKERS}`);
  const multiSummary = summarize(multi);
  console.log("RESULT", JSON.stringify(multiSummary, null, 1));
  console.log("SUMMARY_JSON", JSON.stringify(multiSummary));

  if (BASELINE) {
    const single = await runPool(corpus.files, 1, "single");
    const singleSummary = summarize(single);
    console.log("BASELINE", JSON.stringify(singleSummary, null, 1));
    console.log(
      "SPEEDUP",
      JSON.stringify({
        singleWallMs: singleSummary.wallMs,
        multiWallMs: multiSummary.wallMs,
        speedup: Number((singleSummary.wallMs / multiSummary.wallMs).toFixed(2))
      })
    );
  }
  process.exit(0);
})().catch((error) => {
  console.error("BENCH_ERROR", error.stack || error.message);
  process.exit(1);
});
