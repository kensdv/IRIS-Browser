import fs from "fs";
import path from "path";
import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader, type Entry } from "@zip.js/zip.js";

/**
 * Zip access with optional password support.
 *
 * `adm-zip` (used elsewhere) cannot decrypt anything, so this wraps zip.js,
 * which reads both ZipCrypto and AES-256 archives. Passwords are handed in per
 * call and never cached here: the caller owns the string for the length of one
 * run and drops it afterwards.
 */

export class ZipPasswordRequiredError extends Error {
  readonly archive: string;
  constructor(archive: string) {
    super(`"${path.basename(archive)}" is password protected`);
    this.name = "ZipPasswordRequiredError";
    this.archive = archive;
  }
}

export class ZipPasswordInvalidError extends Error {
  readonly archive: string;
  constructor(archive: string) {
    super(`Wrong password for "${path.basename(archive)}"`);
    this.name = "ZipPasswordInvalidError";
    this.archive = archive;
  }
}

export interface ZipEntryInfo {
  /** Entry path, forward slashes, no leading "./". */
  name: string;
  directory: boolean;
  encrypted: boolean;
  size: number;
}

export interface ZipArchive {
  /** File path, or "<memory>" for a buffer. */
  readonly archive: string;
  readonly entries: ZipEntryInfo[];
  /** True when at least one entry is encrypted. */
  readonly encrypted: boolean;
  has(name: string): boolean;
  read(name: string): Promise<Buffer>;
  close(): Promise<void>;
}

function normalise(name: string): string {
  return name.replace(/\\/g, "/").replace(/^\.?\//, "");
}

/** Directory entries may end in "/" or "\" (Windows-made zips), or neither. */
function isDirectoryEntry(name: string, flagged: boolean | undefined): boolean {
  return Boolean(flagged) || /[\\/]$/.test(name);
}

function withoutTrailingSlash(name: string): string {
  return name.replace(/\/+$/, "");
}

/** Cheap check: does this archive need a password? Never reads entry data. */
export async function zipNeedsPassword(source: string | Buffer, archiveLabel?: string): Promise<boolean> {
  const archive = await openZip(source, undefined, archiveLabel);
  try {
    return archive.encrypted;
  } finally {
    await archive.close();
  }
}

export async function openZip(
  source: string | Buffer,
  password?: string,
  archiveLabel?: string
): Promise<ZipArchive> {
  const archive = typeof source === "string" ? source : archiveLabel || "<memory>";
  const buffer = typeof source === "string" ? await fs.promises.readFile(source) : source;
  // Keep the password in this closure only.
  const secret = password && password.length > 0 ? password : undefined;

  const reader = new ZipReader(new Uint8ArrayReader(new Uint8Array(buffer)), {
    password: secret,
    useWebWorkers: false
  });

  let listed: Entry[];
  try {
    listed = await reader.getEntries();
  } catch (error) {
    await reader.close().catch(() => undefined);
    throw new Error(`Could not read ${path.basename(archive)}: ${(error as Error).message}`);
  }

  const byName = new Map<string, Entry>();
  const entries: ZipEntryInfo[] = [];
  for (const entry of listed) {
    // PowerShell's Compress-Archive writes "Chrome\Default\Extensions\" with a
    // backslash, so zip.js does not see it as a directory. Normalise first,
    // then decide, and key entries without the trailing slash.
    const raw = normalise(entry.filename);
    const directory = isDirectoryEntry(entry.filename, entry.directory);
    const name = withoutTrailingSlash(raw);
    if (!name) continue;
    byName.set(name, entry);
    entries.push({
      name,
      directory,
      encrypted: Boolean(entry.encrypted),
      size: entry.uncompressedSize || 0
    });
  }
  const encrypted = entries.some((entry) => entry.encrypted);

  return {
    archive,
    entries,
    encrypted,
    has: (name: string) => byName.has(withoutTrailingSlash(normalise(name))),
    async read(name: string): Promise<Buffer> {
      const key = withoutTrailingSlash(normalise(name));
      const entry = byName.get(key);
      if (!entry) throw new Error(`"${key}" is missing from ${path.basename(archive)}`);
      if (entry.directory || /[\\/]$/.test(entry.filename)) return Buffer.alloc(0);
      if (entry.encrypted && !secret) throw new ZipPasswordRequiredError(archive);
      try {
        const data = await entry.getData(new Uint8ArrayWriter(), { password: secret });
        return Buffer.from(data);
      } catch (error) {
        const message = (error as Error).message || "";
        if (entry.encrypted && /password|encrypted/i.test(message)) {
          throw new ZipPasswordInvalidError(archive);
        }
        throw error;
      }
    },
    async close(): Promise<void> {
      await reader.close().catch(() => undefined);
    }
  };
}
