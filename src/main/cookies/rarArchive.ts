import fs from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";

/**
 * RAR / 7z access through the installed 7-Zip binary.
 *
 * zip.js only speaks zip, so the RAR log packs sellers post on Telegram are
 * unpacked with 7z into a temp folder, scanned like any other folder, and
 * deleted afterwards. The password is passed per call and never cached.
 */

const SEVEN_ZIP_CANDIDATES = [
  "C:\\Program Files\\7-Zip\\7z.exe",
  "C:\\Program Files (x86)\\7-Zip\\7z.exe",
  "7z.exe",
  "7za.exe"
];

const MAX_OUTPUT = 8 * 1024 * 1024;

export class RarPasswordRequiredError extends Error {
  readonly archive: string;
  constructor(archive: string) {
    super(`"${path.basename(archive)}" is password protected`);
    this.name = "RarPasswordRequiredError";
    this.archive = archive;
  }
}

export class RarPasswordInvalidError extends Error {
  readonly archive: string;
  constructor(archive: string) {
    super(`Wrong password for "${path.basename(archive)}"`);
    this.name = "RarPasswordInvalidError";
    this.archive = archive;
  }
}

export class SevenZipMissingError extends Error {
  constructor() {
    super("7-Zip is required to read .rar logs. Install it, or extract the archive and pick the folder.");
    this.name = "SevenZipMissingError";
  }
}

export function isRarPath(filePath: string): boolean {
  return /\.(rar|7z)$/i.test(filePath);
}

let cachedBinary: string | undefined;

/** The 7z executable, from the usual install paths or PATH. */
export function sevenZipBinary(): string {
  if (cachedBinary) return cachedBinary;
  for (const candidate of SEVEN_ZIP_CANDIDATES) {
    if (candidate.includes("\\") && fs.existsSync(candidate)) {
      cachedBinary = candidate;
      return candidate;
    }
  }
  // Let the shell resolve it from PATH; a missing binary fails on first use.
  cachedBinary = "7z.exe";
  return cachedBinary;
}

interface RunResult {
  code: number;
  output: string;
}

function run7z(args: string[], timeoutMs = 30 * 60 * 1000): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(
      sevenZipBinary(),
      args,
      { maxBuffer: MAX_OUTPUT, windowsHide: true, timeout: timeoutMs, encoding: "utf8" },
      (error, stdout, stderr) => {
        const output = `${stdout || ""}${stderr || ""}`;
        if (error && (error as NodeJS.ErrnoException).code === "ENOENT") {
          reject(new SevenZipMissingError());
          return;
        }
        const code =
          error && typeof (error as { code?: unknown }).code === "number"
            ? ((error as { code: number }).code as number)
            : error
              ? 1
              : 0;
        resolve({ code, output });
      }
    );
  });
}

/** Cheap check: does this archive need a password? Only the index is read. */
export async function rarNeedsPassword(filePath: string): Promise<boolean> {
  const { code, output } = await run7z(["l", "-slt", "-p", filePath], 120_000);
  if (code !== 0) return /password/i.test(output);
  return /^Encrypted = \+$/m.test(output);
}

function passwordProblem(output: string): "required" | "invalid" | undefined {
  if (/Wrong password/i.test(output)) return "invalid";
  if (/Enter password|password is incorrect|Can not open encrypted/i.test(output)) return "required";
  if (/Data Error in encrypted file/i.test(output)) return "invalid";
  return undefined;
}

/**
 * Unpack an archive into a fresh temp folder. The caller owns the folder and
 * should remove it (see `removeExtracted`).
 */
export async function extractRar(filePath: string, password?: string): Promise<string> {
  const target = await fs.promises.mkdtemp(path.join(os.tmpdir(), "iris-rar-"));
  const args = ["x", "-y", `-p${password || ""}`, `-o${target}`, filePath];
  const { code, output } = await run7z(args);
  if (code === 0) return target;

  const problem = passwordProblem(output);
  await removeExtracted(target);
  if (problem === "invalid") throw new RarPasswordInvalidError(filePath);
  if (problem === "required") throw new RarPasswordRequiredError(filePath);
  if (/7-Zip|7z\.exe/i.test(output) && /not found|not recognized/i.test(output)) {
    throw new SevenZipMissingError();
  }
  throw new Error(`Could not unpack ${path.basename(filePath)}: ${output.trim().split(/\r?\n/).pop() || "unknown error"}`);
}

export async function removeExtracted(folder: string): Promise<void> {
  try {
    await fs.promises.rm(folder, { recursive: true, force: true });
  } catch {
    // Temp folder: a leftover is harmless.
  }
}
