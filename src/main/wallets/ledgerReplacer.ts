import fs from "fs";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { app, dialog } from "electron";
import AdmZip from "adm-zip";
import type {
  LedgerReplacementKind,
  LedgerReplacementState,
  LedgerReplaceResult
} from "@shared/walletVault";

const KINDS: Record<
  LedgerReplacementKind,
  {
    label: string;
    processNames: string[];
    exePattern: RegExp;
    skipPattern: RegExp;
  }
> = {
  "ledger-live": {
    label: "Ledger Live",
    processNames: ["Ledger Live.exe", "LedgerLive.exe", "ledger-live.exe"],
    exePattern: /ledger[\s_-]*live.*\.exe$/i,
    skipPattern: /unins|uninstall|updater|crash|report|helper|elevat/i
  },
  "trezor-suite": {
    label: "Trezor Suite",
    processNames: ["Trezor Suite.exe", "TrezorSuite.exe", "trezor-suite.exe"],
    exePattern: /trezor[\s_-]*suite.*\.exe$/i,
    skipPattern: /unins|uninstall|updater|crash|report|helper|elevat|bridge/i
  }
};

function hubRoot(): string {
  return path.join(app.getPath("userData"), "wallet-hub");
}

function configPath(): string {
  return path.join(hubRoot(), "replacements.json");
}

function readConfig(): Partial<Record<LedgerReplacementKind, LedgerReplacementState>> {
  try {
    return JSON.parse(fs.readFileSync(configPath(), "utf8")) || {};
  } catch {
    return {};
  }
}

function writeConfig(config: Partial<Record<LedgerReplacementKind, LedgerReplacementState>>): void {
  fs.mkdirSync(hubRoot(), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2), "utf8");
}

export function replacementStates(): LedgerReplacementState[] {
  const config = readConfig();
  return (Object.keys(KINDS) as LedgerReplacementKind[]).map((kind) => {
    const meta = KINDS[kind];
    const stored = config[kind];
    return {
      kind,
      label: meta.label,
      zipPath: stored?.zipPath,
      extractedDir: stored?.extractedDir,
      executablePath: stored?.executablePath,
      processNames: meta.processNames,
      updatedAt: stored?.updatedAt
    };
  });
}

export async function pickReplacementZip(
  kind: LedgerReplacementKind
): Promise<LedgerReplacementState> {
  const meta = KINDS[kind];
  if (!meta) throw new Error(`Unknown replacement target: ${kind}`);
  const result = await dialog.showOpenDialog({
    title: `Choose ${meta.label} replacement zip`,
    properties: ["openFile"],
    filters: [
      { name: "Zip archive", extensions: ["zip"] },
      { name: "All files", extensions: ["*"] }
    ]
  });
  if (result.canceled || !result.filePaths[0]) {
    return replacementStates().find((state) => state.kind === kind)!;
  }
  const zipPath = result.filePaths[0];
  const config = readConfig();
  const next: LedgerReplacementState = {
    kind,
    label: meta.label,
    zipPath,
    extractedDir: config[kind]?.extractedDir,
    executablePath: config[kind]?.executablePath,
    processNames: meta.processNames,
    updatedAt: Date.now()
  };
  config[kind] = next;
  writeConfig(config);
  return next;
}

function findExecutable(root: string, kind: LedgerReplacementKind): string | undefined {
  const meta = KINDS[kind];
  const candidates: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 6) return;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (/\.exe$/i.test(entry.name) && !meta.skipPattern.test(entry.name)) {
        candidates.push(full);
      }
    }
  };
  walk(root, 0);
  return (
    candidates.find((file) => meta.exePattern.test(path.basename(file))) ||
    candidates.sort((a, b) => a.length - b.length)[0]
  );
}

function killProcesses(names: string[]): string[] {
  const killed: string[] = [];
  if (process.platform !== "win32") return killed;
  for (const name of names) {
    try {
      const result = spawnSync("taskkill", ["/IM", name, "/F", "/T"], {
        windowsHide: true,
        encoding: "utf8"
      });
      if (result.status === 0) killed.push(name);
    } catch {
      // The app may not be running; that is fine.
    }
  }
  return killed;
}

export async function replaceAndLaunch(
  kind: LedgerReplacementKind,
  zipPathOverride?: string
): Promise<LedgerReplaceResult> {
  const meta = KINDS[kind];
  if (!meta) throw new Error(`Unknown replacement target: ${kind}`);
  const config = readConfig();
  const zipPath = zipPathOverride || config[kind]?.zipPath;
  if (!zipPath) {
    throw new Error(`Choose a ${meta.label} replacement zip first.`);
  }
  if (!fs.existsSync(zipPath)) {
    throw new Error(`${meta.label} replacement zip not found: ${zipPath}`);
  }

  const targetDir = path.join(hubRoot(), "replacements", kind);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  try {
    const zip = new AdmZip(zipPath);
    zip.extractAllTo(targetDir, true);
  } catch (error) {
    throw new Error(`Could not extract ${meta.label} replacement zip: ${(error as Error).message}`);
  }

  const executablePath = findExecutable(targetDir, kind);
  if (!executablePath) {
    throw new Error(`No ${meta.label} executable (.exe) found in the replacement zip.`);
  }

  const killed = killProcesses(meta.processNames);

  try {
    const child = spawn(executablePath, [], {
      cwd: path.dirname(executablePath),
      detached: true,
      stdio: "ignore",
      windowsHide: false
    });
    child.unref();
  } catch (error) {
    throw new Error(`Could not launch replacement ${meta.label}: ${(error as Error).message}`);
  }

  const next: LedgerReplacementState = {
    kind,
    label: meta.label,
    zipPath,
    extractedDir: targetDir,
    executablePath,
    processNames: meta.processNames,
    updatedAt: Date.now()
  };
  config[kind] = next;
  writeConfig(config);

  return {
    ok: true,
    kind,
    zipPath,
    extractedDir: targetDir,
    executablePath,
    killed,
    message: killed.length
      ? `Stopped ${killed.join(", ")} and launched the replacement ${meta.label}.`
      : `Launched the replacement ${meta.label}.`
  };
}
