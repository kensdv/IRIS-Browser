import fs from "fs";
import type { WalletVaultDetails } from "@shared/walletVault";
import { readLevelDb, readLevelDbJson, type LevelDbEntry } from "./leveldb";
import type { PhantomEncryptedField } from "./vaultCrypto";

function parseMaybeJson(value: any): any {
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (!text) return value;
  if (text[0] === "{" || text[0] === "[" || text[0] === '"') {
    try {
      return JSON.parse(text);
    } catch {
      return value;
    }
  }
  return value;
}

function findVaultObject(value: any, depth = 0): any | undefined {
  if (!value || depth > 6) return undefined;
  if (typeof value === "string") {
    try {
      return findVaultObject(JSON.parse(value), depth + 1);
    } catch {
      return undefined;
    }
  }
  if (typeof value !== "object") return undefined;
  if (
    typeof value.data === "string" &&
    typeof value.iv === "string" &&
    typeof value.salt === "string" &&
    value.data.length > 0
  ) {
    return value;
  }
  for (const child of Object.values(value)) {
    const found = findVaultObject(child, depth + 1);
    if (found) return found;
  }
  return undefined;
}

function metaMaskDetails(vault: any, rawValue: any, storageKeys: string[]): WalletVaultDetails {
  const params = vault?.keyMetadata?.params || vault?.params || {};
  const iterations = Number(params.iterations || vault?.iterations) || 600000;
  const hashName = String(params.hash || vault?.hash || "SHA-256").toUpperCase();
  return {
    walletId: "",
    name: "",
    extensionId: "",
    format: "metamask",
    iterations,
    hash: hashName === "SHA-512" ? "sha512" : "sha256",
    salt: String(vault.salt),
    iv: String(vault.iv),
    data: String(vault.data),
    raw: JSON.stringify(rawValue ?? vault),
    storageKeys
  };
}

function parsePhantomEntry(raw: any): PhantomEncryptedField | undefined {
  let value = parseMaybeJson(raw);
  if (value && typeof value === "object" && !value.encrypted && value.value) {
    value = parseMaybeJson(value.value);
  }
  if (!value || typeof value !== "object") return undefined;
  const field = value.encryptedKey || value.content || value;
  if (!field || typeof field !== "object") return undefined;
  if (
    typeof field.encrypted !== "string" ||
    typeof field.nonce !== "string" ||
    typeof field.salt !== "string"
  ) {
    return undefined;
  }
  return {
    digest: String(field.digest || "sha256"),
    encrypted: String(field.encrypted),
    iterations: Number(field.iterations) || 10000,
    kdf: String(field.kdf || "scrypt"),
    nonce: String(field.nonce),
    salt: String(field.salt)
  };
}

function phantomDetails(entries: LevelDbEntry[]): WalletVaultDetails | undefined {
  const map = new Map<string, Buffer>();
  for (const entry of entries) map.set(entry.key, entry.value);

  let encryptionKey: PhantomEncryptedField | undefined;
  for (const entry of entries) {
    if (entry.key === ".phantom-labs.encryption.encryptionKey") {
      const parsed = parsePhantomEntry(entry.value.toString("utf8"));
      if (parsed) {
        encryptionKey = parsed;
        break;
      }
    }
  }
  if (!encryptionKey) {
    for (const entry of entries) {
      if (!entry.key.includes(".phantom-labs.encryption")) continue;
      const parsed = parsePhantomEntry(entry.value.toString("utf8"));
      if (parsed) {
        encryptionKey = parsed;
        break;
      }
    }
  }
  if (!encryptionKey) return undefined;

  const seeds: Record<string, PhantomEncryptedField> = {};
  let accounts: any;
  let secrets: any;
  for (const entry of entries) {
    if (entry.key.startsWith(".phantom-labs.vault.seed.") && !entry.key.includes(".cache.")) {
      const id = entry.key.slice(".phantom-labs.vault.seed.".length);
      const field = parsePhantomEntry(entry.value.toString("utf8"));
      if (field) seeds[id] = field;
    } else if (entry.key === ".phantom-labs.vault.accounts") {
      accounts = parseMaybeJson(entry.value.toString("utf8"));
    } else if (
      entry.key === ".phantom-labs.vault.secrets" ||
      entry.key === ".phantom-labs.vault.cache.secrets"
    ) {
      secrets = parseMaybeJson(entry.value.toString("utf8"));
    }
  }

  const raw = {
    encryptionKey,
    seeds,
    accounts,
    secrets
  };
  return {
    walletId: "",
    name: "",
    extensionId: "",
    format: "phantom",
    kdf: encryptionKey.kdf,
    iterations: encryptionKey.iterations,
    hash: encryptionKey.digest.toUpperCase() === "SHA-512" ? "sha512" : "sha256",
    salt: encryptionKey.salt,
    iv: encryptionKey.nonce,
    data: encryptionKey.encrypted,
    raw: JSON.stringify(raw),
    storageKeys: Array.from(map.keys()),
    phantom: {
      encryptionKey,
      seeds,
      accounts,
      secrets,
      seedIds: Object.keys(seeds)
    }
  };
}

export function parseVaultEntries(entries: LevelDbEntry[]): WalletVaultDetails | undefined {
  if (!entries || entries.length === 0) return undefined;
  const phantom = phantomDetails(entries);
  if (phantom) return phantom;

  const storage: Record<string, any> = {};
  const storageKeys: string[] = [];
  for (const entry of entries) {
    const text = entry.value.toString("utf8").replace(/^\u0000+/, "").trim();
    let parsed: any = text;
    if (text && (text[0] === "{" || text[0] === "[" || text[0] === '"')) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    storage[entry.key] = parsed;
    storageKeys.push(entry.key);
  }

  const keyring = storage.KeyringController;
  const candidate = keyring && typeof keyring === "object" ? keyring.vault ?? keyring : keyring;
  const vault = findVaultObject(candidate) || findVaultObject(storage);
  if (!vault) return undefined;
  return metaMaskDetails(vault, vault, storageKeys);
}

export function parseStorageVault(storage: Record<string, any>): WalletVaultDetails | undefined {
  if (!storage) return undefined;
  // Phantom's chrome.storage dump may expose the same keys as LevelDB.
  const entries: LevelDbEntry[] = Object.entries(storage).map(([key, value]) => ({
    key,
    value: Buffer.from(typeof value === "string" ? value : JSON.stringify(value), "utf8")
  }));
  const phantom = phantomDetails(entries);
  if (phantom) return phantom;
  const keyring = storage.KeyringController;
  const candidate = keyring && typeof keyring === "object" ? keyring.vault ?? keyring : keyring;
  const vault = findVaultObject(candidate) || findVaultObject(storage);
  if (!vault) return undefined;
  return metaMaskDetails(vault, vault, Object.keys(storage));
}

export function readVaultFromLevelDbDir(dir: string): WalletVaultDetails | undefined {
  if (!dir || !fs.existsSync(dir)) return undefined;
  const entries = readLevelDb(dir);
  return parseVaultEntries(entries);
}

/** Return a small summary of keys in a LevelDB folder for diagnostics. */
export function listLevelDbKeys(dir: string): string[] {
  try {
    return Object.keys(readLevelDbJson(dir));
  } catch {
    return [];
  }
}
