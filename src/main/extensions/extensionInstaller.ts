import fs from "fs";
import path from "path";
import https from "https";
import AdmZip from "adm-zip";
import { app } from "electron";
import type { Extension } from "@shared/database";

const WEBSTORE_ID_RE = /[a-p]{32}/;
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface CacheMarker {
  sourcePath?: string;
  sourceMtime?: number;
  webstoreId?: string;
  downloadedAt: number;
}

function extensionRoot(): string {
  return path.join(app.getPath("userData"), "extensions");
}

function cacheDir(extension: Extension): string {
  return path.join(extensionRoot(), extension.id.replace(/[^a-zA-Z0-9_-]/g, "_"));
}

function readMarker(dir: string): CacheMarker | undefined {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, ".iris-extension.json"), "utf8")) as CacheMarker;
  } catch {
    return undefined;
  }
}

function writeMarker(dir: string, marker: CacheMarker): void {
  fs.writeFileSync(path.join(dir, ".iris-extension.json"), JSON.stringify(marker, null, 2));
}

function findManifestDir(root: string): string | undefined {
  if (fs.existsSync(path.join(root, "manifest.json"))) return root;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(root, entry.name);
    if (fs.existsSync(path.join(candidate, "manifest.json"))) return candidate;
  }
  return undefined;
}

function crxZipOffset(buffer: Buffer): number {
  if (buffer.length < 16 || buffer.toString("ascii", 0, 4) !== "Cr24") return 0;
  const version = buffer.readUInt32LE(4);
  if (version === 3) {
    return 12 + buffer.readUInt32LE(8);
  }
  if (version === 2) {
    return 16 + buffer.readUInt32LE(8) + buffer.readUInt32LE(12);
  }
  return 0;
}

function extractArchive(archivePath: string, target: string): void {
  const raw = fs.readFileSync(archivePath);
  const offset = crxZipOffset(raw);
  const zipBuffer = offset > 0 ? raw.subarray(offset) : raw;
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });
  const zip = new AdmZip(zipBuffer);
  zip.extractAllTo(target, true);
}

function download(url: string, redirects = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (redirects > 5) {
      reject(new Error("Too many redirects"));
      return;
    }
    const request = https.get(
      url,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "*/*"
        },
        timeout: 30000
      },
      (response) => {
        const status = response.statusCode || 0;
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          const next = new URL(response.headers.location, url).toString();
          download(next, redirects + 1).then(resolve, reject);
          return;
        }
        if (status !== 200) {
          response.resume();
          reject(new Error(`Web Store download failed with HTTP ${status}`));
          return;
        }
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => resolve(Buffer.concat(chunks)));
        response.on("error", reject);
      }
    );
    request.on("timeout", () => request.destroy(new Error("Web Store download timed out")));
    request.on("error", reject);
  });
}

function webstoreId(extension: Extension): string | undefined {
  const match = `${extension.url || ""} ${extension.name || ""}`.match(WEBSTORE_ID_RE);
  return match ? match[0] : undefined;
}

async function prepareFileExtension(extension: Extension): Promise<string | undefined> {
  const sourcePath = extension.path;
  if (!sourcePath || !fs.existsSync(sourcePath)) {
    console.warn(`[IRIS] Extension file not found: ${sourcePath || extension.name}`);
    return undefined;
  }

  const stat = fs.statSync(sourcePath);
  if (stat.isDirectory()) {
    return findManifestDir(sourcePath);
  }

  const dir = cacheDir(extension);
  const unpacked = path.join(dir, "unpacked");
  const marker = readMarker(dir);
  if (
    marker &&
    marker.sourcePath === sourcePath &&
    marker.sourceMtime === stat.mtimeMs &&
    findManifestDir(unpacked)
  ) {
    return findManifestDir(unpacked);
  }

  try {
    extractArchive(sourcePath, unpacked);
    writeMarker(dir, {
      sourcePath,
      sourceMtime: stat.mtimeMs,
      downloadedAt: Date.now()
    });
    const manifestDir = findManifestDir(unpacked);
    if (!manifestDir) {
      console.warn(`[IRIS] Extension archive has no manifest.json: ${sourcePath}`);
    }
    return manifestDir;
  } catch (error) {
    console.error(`[IRIS] Could not unpack extension ${sourcePath}:`, (error as Error).message);
    return undefined;
  }
}

async function prepareWebstoreExtension(extension: Extension): Promise<string | undefined> {
  const id = webstoreId(extension);
  if (!id) {
    console.warn(`[IRIS] Could not read a Web Store id for ${extension.name}`);
    return undefined;
  }

  const dir = cacheDir(extension);
  const unpacked = path.join(dir, "unpacked");
  const marker = readMarker(dir);
  const cachedManifest = findManifestDir(unpacked);
  const fresh = marker && Date.now() - marker.downloadedAt < CACHE_MAX_AGE_MS;
  if (cachedManifest && (extension.auto_update === 0 || fresh)) {
    return cachedManifest;
  }

  const url =
    `https://clients2.google.com/service/update2/crx?response=redirect` +
    `&prodversion=120.0.0.0&acceptformat=crx2,crx3&x=id%3D${id}%26uc`;
  try {
    console.log(`[IRIS] Downloading extension ${extension.name} (${id}) from the Chrome Web Store`);
    const crx = await download(url);
    fs.mkdirSync(dir, { recursive: true });
    const crxPath = path.join(dir, `${id}.crx`);
    fs.writeFileSync(crxPath, crx);
    extractArchive(crxPath, unpacked);
    writeMarker(dir, { webstoreId: id, downloadedAt: Date.now() });
    const manifestDir = findManifestDir(unpacked);
    if (!manifestDir) {
      console.warn(`[IRIS] Web Store extension ${id} has no manifest.json`);
    }
    return manifestDir;
  } catch (error) {
    console.warn(
      `[IRIS] Could not download ${extension.name} from the Chrome Web Store:`,
      (error as Error).message
    );
    // An older unpacked copy still works offline.
    return cachedManifest;
  }
}

/**
 * Resolve one extension to an unpacked directory Chrome can load through the
 * DevTools `Extensions.loadUnpacked` command.
 */
export async function prepareExtension(extension: Extension): Promise<string | undefined> {
  if (extension.source === "folder") {
    if (!extension.path || !fs.existsSync(extension.path)) {
      console.warn(`[IRIS] Extension folder not found: ${extension.path || extension.name}`);
      return undefined;
    }
    return findManifestDir(extension.path);
  }
  if (extension.source === "webstore") {
    return prepareWebstoreExtension(extension);
  }
  return prepareFileExtension(extension);
}

/** Resolve every assigned extension for a profile to an unpacked directory. */
export async function prepareExtensions(extensions: Extension[]): Promise<string[]> {
  const paths: string[] = [];
  for (const extension of extensions) {
    const resolved = await prepareExtension(extension);
    if (resolved) paths.push(resolved);
  }
  return paths;
}
