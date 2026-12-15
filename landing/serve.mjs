#!/usr/bin/env node
/*
 * Zero-dependency static server for the IRIS landing site.
 *
 *   node landing/serve.mjs            → http://127.0.0.1:4180
 *   PORT=5000 node landing/serve.mjs  → custom port
 *
 * Serves landing/ at / and maps /download/* to ../release/* so the installer
 * links in the site resolve locally.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const RELEASE = path.resolve(ROOT, "..", "release");
const PORT = Number(process.env.PORT) || 4180;
const HOST = process.env.HOST || "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".exe": "application/vnd.microsoft.portable-executable",
  ".zip": "application/zip"
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Cache-Control": "no-cache", ...headers });
  res.end(body);
}

function safeJoin(base, requestPath) {
  const decoded = decodeURIComponent(requestPath);
  const joined = path.resolve(base, "." + decoded);
  const rel = path.relative(base, joined);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return joined;
}

function serveFile(req, res, filePath, { download = false } = {}) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });
  }
  if (stat.isDirectory()) {
    return serveFile(req, res, path.join(filePath, "index.html"), { download });
  }
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  const headers = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": ext === ".exe" ? "public, max-age=3600" : "no-cache"
  };
  if (download) {
    headers["Content-Disposition"] = `attachment; filename="${path.basename(filePath)}"`;
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match) {
      let start = match[1] === "" ? null : Number(match[1]);
      let end = match[2] === "" ? null : Number(match[2]);
      if (start === null && end !== null) {
        start = Math.max(0, stat.size - end);
        end = stat.size - 1;
      } else {
        start = start ?? 0;
        end = end === null ? stat.size - 1 : Math.min(end, stat.size - 1);
      }
      if (start > end || start >= stat.size) {
        res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
        return res.end();
      }
      headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
      headers["Content-Length"] = end - start + 1;
      res.writeHead(206, headers);
      if (req.method === "HEAD") return res.end();
      return fs.createReadStream(filePath, { start, end }).pipe(res);
    }
  }

  headers["Content-Length"] = stat.size;
  res.writeHead(200, headers);
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return send(res, 405, "Method not allowed", { "Content-Type": "text/plain; charset=utf-8", Allow: "GET, HEAD" });
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    return send(res, 400, "Bad request", { "Content-Type": "text/plain; charset=utf-8" });
  }

  if (pathname === "/download" || pathname === "/download/") {
    return send(res, 302, "", { Location: "/#/download" });
  }

  if (pathname.startsWith("/download/")) {
    const rel = pathname.slice("/download/".length);
    const file = safeJoin(RELEASE, "/" + rel);
    if (!file) return send(res, 400, "Bad request", { "Content-Type": "text/plain; charset=utf-8" });
    return serveFile(req, res, file, { download: true });
  }

  let file = safeJoin(ROOT, pathname === "/" ? "/index.html" : pathname);
  if (!file) return send(res, 400, "Bad request", { "Content-Type": "text/plain; charset=utf-8" });

  if (!fs.existsSync(file) && !path.extname(file)) {
    const htmlCandidate = file + ".html";
    if (fs.existsSync(htmlCandidate)) file = htmlCandidate;
  }
  return serveFile(req, res, file);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Set PORT to a different value.`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`IRIS landing → http://${HOST}:${PORT}`);
  console.log(`  site:     ${ROOT}`);
  console.log(`  download: ${RELEASE}`);
});
