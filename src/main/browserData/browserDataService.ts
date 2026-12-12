import crypto from "crypto";
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import AdmZip from "adm-zip";
import Database from "better-sqlite3";
import { app } from "electron";
import { CookieParser } from "../cookies";
import { cookiesRepository, extensionsRepository, profilesRepository } from "../db/repositories";
import type {
  BrowserDataCatalog,
  BrowserDataImportOptions,
  BrowserDataImportResult,
  BrowserDataProfile
} from "@shared/browserData";

const DATA_ROOT_FILES = new Set([
  "History",
  "Bookmarks",
  "Web Data",
  "Preferences",
  "Secure Preferences",
  "Login Data",
  "Login Data For Account",
  "Favicons",
  "Top Sites",
  "Shortcuts"
]);

const STORAGE_DIRS = ["Local Storage", "Session Storage"];

function normalize(name: string): string {
  return name.replace(/\\/g, "/");
}

function numberOrZero(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function findEntry(zip: AdmZip, entryName: string) {
  const target = normalize(entryName);
  return zip.getEntries().find((entry) => normalize(entry.entryName) === target);
}

function readJsonEntry(zip: AdmZip, entryName: string): any {
  // Compress-Archive on Windows can store "Chrome\Default\cookies.json";
  // AdmZip's getEntry is exact, so normalise both sides.
  const entry = findEntry(zip, entryName);
  if (!entry) return null;
  try {
    return JSON.parse(entry.getData().toString("utf8"));
  } catch {
    return null;
  }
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

function readManifestName(manifestDir: string): string | undefined {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(manifestDir, "manifest.json"), "utf8"));
    let name = String(manifest.name || "");
    if (/^__MSG_(.+)__$/.test(name)) {
      const key = name.match(/^__MSG_(.+)__$/)![1];
      const locale = manifest.default_locale || "en";
      const messagesPath = path.join(manifestDir, "_locales", locale, "messages.json");
      if (fs.existsSync(messagesPath)) {
        const messages = JSON.parse(fs.readFileSync(messagesPath, "utf8"));
        const found = Object.keys(messages).find((k) => k.toLowerCase() === key.toLowerCase());
        if (found && messages[found]?.message) name = String(messages[found].message);
      }
    }
    return name || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Chrome's Local State keeps a random 32-byte AES key, DPAPI-protected for the
 * current Windows user. Encrypt/decrypt it here so the copied Web Data and
 * Login Data rows can be rewritten with a key this machine's Chrome can read.
 */
function dpapiProtect(key: Buffer): Buffer {
  // Electron's safeStorage is not interchangeable here: it wraps its own
  // AES-GCM key, while Chrome's Local State holds a bare DPAPI blob. Use
  // Windows DPAPI directly so Chrome can read the key we write.
  const script = [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    `$b=[Convert]::FromBase64String('${key.toString("base64")}')`,
    "$p=[Security.Cryptography.ProtectedData]::Protect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Convert]::ToBase64String($p)"
  ].join(";");
  const out = execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { encoding: "utf8", windowsHide: true }
  );
  return Buffer.from(out.trim(), "base64");
}

function dpapiUnprotect(blob: Buffer): Buffer {
  const script = [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    `$b=[Convert]::FromBase64String('${blob.toString("base64")}')`,
    "$p=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Convert]::ToBase64String($p)"
  ].join(";");
  const out = execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { encoding: "utf8", windowsHide: true }
  );
  return Buffer.from(out.trim(), "base64");
}

/** Chrome v10 AES-256-GCM: "v10" + 12-byte nonce + ciphertext + 16-byte tag. */
function encryptV10(key: Buffer, plaintext: Buffer): Buffer {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  const body = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([Buffer.from("v10"), nonce, body, cipher.getAuthTag()]);
}

export class BrowserDataService {
  inspectZip(zipPath: string): BrowserDataCatalog {
    const zip = new AdmZip(zipPath);
    const manifest = readJsonEntry(zip, "manifest.json") || {};
    const profiles: BrowserDataProfile[] = [];

    const fromManifest = Array.isArray(manifest.browsers) ? manifest.browsers : [];
    for (const row of fromManifest) {
      if (!row || !row.folder) continue;
      profiles.push({
        folder: String(row.folder),
        browser: String(row.browser || row.folder.split("/")[0] || "Browser"),
        profile: String(row.profile || row.folder.split("/")[1] || "Profile"),
        cookies: numberOrZero(row.cookies),
        history: numberOrZero(row.history),
        bookmarks: numberOrZero(row.bookmarks),
        downloads: numberOrZero(row.downloads),
        autofill: numberOrZero(row.autofill),
        cards: numberOrZero(row.cards),
        addresses: numberOrZero(row.addresses),
        extensions: numberOrZero(row.extensions),
        passwords: numberOrZero(row.passwords),
        hasData: false
      });
    }

    // A zip without a manifest (or a hand-made one) still works: discover
    // <browser>/<profile>/cookies.json entries.
    if (profiles.length === 0) {
      const seen = new Set<string>();
      for (const entry of zip.getEntries()) {
        const name = normalize(entry.entryName);
        const match = name.match(/^([^/]+)\/([^/]+)\/cookies\.json$/);
        if (!match) continue;
        const folder = `${match[1]}/${match[2]}`;
        if (seen.has(folder)) continue;
        seen.add(folder);
        profiles.push({
          folder,
          browser: match[1],
          profile: match[2],
          cookies: 0,
          history: 0,
          bookmarks: 0,
          downloads: 0,
          autofill: 0,
          cards: 0,
          addresses: 0,
          extensions: 0,
          passwords: 0,
          hasData: false
        });
      }
    }

    const entryNames = new Set(zip.getEntries().map((entry) => normalize(entry.entryName)));
    for (const profile of profiles) {
      const prefix = `${profile.folder}/data/`;
      profile.hasData = Array.from(entryNames).some((name) => name.startsWith(prefix));
      if (profile.cookies === 0) {
        const cookies = readJsonEntry(zip, `${profile.folder}/cookies.json`);
        const list = Array.isArray(cookies) ? cookies : cookies?.cookies;
        if (Array.isArray(list)) profile.cookies = list.length;
      }
    }

    return {
      zipPath,
      zipName: path.basename(zipPath),
      hostname: manifest.hostname,
      collectedAt: manifest.collectedAt,
      profiles
    };
  }

  async importFromZip(options: BrowserDataImportOptions): Promise<BrowserDataImportResult> {
    const zip = new AdmZip(options.zipPath);
    const prefix = `${normalize(options.folder).replace(/\/+$/, "")}/`;
    const result: BrowserDataImportResult = {
      filesCopied: 0,
      bytesCopied: 0,
      cookiesAdded: 0,
      cookiesUpdated: 0,
      cookiesSkipped: 0,
      extensionsImported: 0,
      history: 0,
      bookmarks: 0,
      autofill: 0,
      cards: 0,
      addresses: 0,
      passwords: 0,
      warnings: []
    };

    const profile = profilesRepository.getById(options.profileId);
    if (!profile) throw new Error("Profile not found");

    const targetDefault = path.join(
      app.getPath("userData"),
      "profiles",
      options.profileId,
      "chrome-data",
      "Default"
    );
    fs.mkdirSync(targetDefault, { recursive: true });

    const copyHistory = options.copyHistory !== false;
    const copyBookmarks = options.copyBookmarks !== false;
    const copyAutofill = options.copyAutofill !== false;
    const copyExtensions = options.copyExtensions !== false;
    const copyStorage = options.copyStorage !== false;

    // Firefox stores are NSS/SQLite files Chrome cannot read; its cookies and
    // bookmarks are imported separately, so only Chromium gets the native copy.
    const browserName = options.folder.split("/")[0].toLowerCase();
    const isChromium = ["chrome", "chrome beta", "chromium", "edge", "brave", "avast", "opera", "opera gx", "vivaldi", "yandex"].includes(browserName);

    for (const entry of zip.getEntries()) {
      if (!isChromium) break;
      if (entry.isDirectory) continue;
      const entryName = normalize(entry.entryName);
      if (!entryName.startsWith(`${prefix}data/`)) continue;
      const relative = entryName.slice(`${prefix}data/`.length);
      const top = relative.split("/")[0];

      if (top === "History" && !copyHistory) continue;
      if (top === "Bookmarks" && !copyBookmarks) continue;
      if (top === "Web Data" && !copyAutofill) continue;
      if (top === "Extensions" && !copyExtensions) continue;
      if (STORAGE_DIRS.includes(top) && !copyStorage) continue;
      if (!DATA_ROOT_FILES.has(top) && top !== "Extensions" && !STORAGE_DIRS.includes(top)) {
        // Unknown file: still copy it so future Chrome data is not lost.
      }

      const destination = path.join(targetDefault, ...relative.split("/"));
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      const data = entry.getData();
      fs.writeFileSync(destination, data);
      result.filesCopied++;
      result.bytesCopied += data.length;
    }

    if (copyExtensions) {
      result.extensionsImported = this.importExtensions(zip, prefix, options.profileId, result);
    }

    if (options.importCookies !== false) {
      const cookiesJson = readJsonEntry(zip, `${prefix}cookies.json`);
      const rawList = Array.isArray(cookiesJson) ? cookiesJson : cookiesJson?.cookies;
      let parsed = null;
      if (Array.isArray(rawList)) {
        const content = JSON.stringify({ cookies: rawList, origins: [] });
        parsed = await new CookieParser().parse(content, "cookies.json");
      } else {
        const textEntry = findEntry(zip, `${prefix}cookies.txt`);
        if (textEntry) {
          parsed = await new CookieParser().parse(textEntry.getData().toString("utf8"), "cookies.txt");
        }
      }
      if (parsed) {
        const imported = cookiesRepository.batchUpsert(options.profileId, parsed.cookies, "overwrite");
        result.cookiesAdded = imported.added;
        result.cookiesUpdated = imported.updated;
        result.cookiesSkipped = imported.skipped;
      }
    }

    const history = readJsonEntry(zip, `${prefix}history.json`);
    if (Array.isArray(history)) result.history = history.length;
    const bookmarks = readJsonEntry(zip, `${prefix}bookmarks.json`);
    if (Array.isArray(bookmarks)) {
      result.bookmarks = bookmarks.length;
      if (bookmarks.length > 0) {
        const mapped = bookmarks
          .filter((item: any) => item && item.url)
          .slice(0, 5000)
          .map((item: any) => ({ name: String(item.name || item.url), url: String(item.url) }));
        if (mapped.length > 0) {
          profilesRepository.update(options.profileId, { bookmarks_json: JSON.stringify(mapped) });
        }
      }
    }
    const autofill = readJsonEntry(zip, `${prefix}autofill.json`);
    if (Array.isArray(autofill)) result.autofill = autofill.length;
    const cards = readJsonEntry(zip, `${prefix}cards.json`);
    const addresses = readJsonEntry(zip, `${prefix}addresses.json`);
    if (Array.isArray(addresses)) result.addresses = addresses.length;
    const passwords = readJsonEntry(zip, `${prefix}passwords.json`);

    // The native Web Data / Login Data files were encrypted with the source
    // machine's Chrome key. Rewrite their rows with this profile's key so the
    // first launch already sees the cards and saved logins.
    if (isChromium) {
      try {
        const key = this.ensureChromeKey(targetDefault);
        if (key) {
          result.cards = this.importCards(targetDefault, key, cards, result);
          result.passwords = this.importPasswords(targetDefault, key, passwords, result);
        }
      } catch (error: any) {
        result.warnings.push(`Card/password re-encryption failed: ${error?.message || error}`);
      }
    } else {
      if (Array.isArray(cards)) result.cards = cards.length;
      if (Array.isArray(passwords)) result.passwords = passwords.length;
    }

    return result;
  }

  /** Read or create the profile's Local State key, returning its raw bytes. */
  private ensureChromeKey(targetDefault: string): Buffer | null {
    const chromeData = path.dirname(targetDefault);
    const localStatePath = path.join(chromeData, "Local State");
    let state: any = {};
    if (fs.existsSync(localStatePath)) {
      try {
        state = JSON.parse(fs.readFileSync(localStatePath, "utf8")) || {};
      } catch {
        state = {};
      }
    }

    const existing = state?.os_crypt?.encrypted_key;
    if (typeof existing === "string" && existing.length > 0) {
      try {
        const key = dpapiUnprotect(Buffer.from(existing, "base64"));
        if (key.length === 32) return key;
      } catch {
        // Fall through and mint a new key.
      }
    }

    // 24 random bytes -> 32 base64 characters, so the key survives the
    // UTF-8 round-trip through DPAPI unchanged.
    const key = Buffer.from(crypto.randomBytes(24).toString("base64"), "utf8");
    const protectedKey = dpapiProtect(key);
    state = state && typeof state === "object" ? state : {};
    state.os_crypt = {
      ...(state.os_crypt && typeof state.os_crypt === "object" ? state.os_crypt : {}),
      encrypted_key: protectedKey.toString("base64"),
      audit_enabled: state?.os_crypt?.audit_enabled ?? true
    };
    fs.mkdirSync(chromeData, { recursive: true });
    fs.writeFileSync(localStatePath, JSON.stringify(state));
    return key;
  }

  private importCards(
    targetDefault: string,
    key: Buffer,
    cards: any,
    result: BrowserDataImportResult
  ): number {
    if (!Array.isArray(cards) || cards.length === 0) return 0;
    const dbPath = path.join(targetDefault, "Web Data");
    if (!fs.existsSync(dbPath)) return 0;

    let imported = 0;
    const db = new Database(dbPath);
    try {
      const columns = new Set(
        (db.prepare("PRAGMA table_info(credit_cards)").all() as any[]).map((row) => row.name)
      );
      if (!columns.has("guid") || !columns.has("card_number_encrypted")) return 0;
      const update = db.prepare("UPDATE credit_cards SET card_number_encrypted = ? WHERE guid = ?");
      for (const card of cards) {
        if (!card || card.decrypted === false) continue;
        const number = String(card.card_number || "").trim();
        if (!number) continue;
        const blob = encryptV10(key, Buffer.from(number, "utf8"));
        const info = update.run(blob, String(card.guid || ""));
        if (info.changes > 0) imported += info.changes;
      }
    } finally {
      db.close();
    }
    return imported;
  }

  private importPasswords(
    targetDefault: string,
    key: Buffer,
    passwords: any,
    result: BrowserDataImportResult
  ): number {
    if (!Array.isArray(passwords) || passwords.length === 0) return 0;

    // Chrome 127+ keeps most logins in "Login Data For Account" and leaves
    // "Login Data" empty, so both stores have to be updated. Anything not
    // already present is inserted into the local "Login Data" store, which
    // Chrome shows even when the profile is not signed in.
    let imported = 0;
    const chromeNow = (Date.now() + 11644473600000) * 1000;
    const stores: Array<{ db: any; hasRow: any; update: any; insert: any; insertTail: any[] }> = [];
    for (const name of ["Login Data", "Login Data For Account"]) {
      const dbPath = path.join(targetDefault, name);
      if (!fs.existsSync(dbPath)) continue;

      const db = new Database(dbPath);
      const columns = new Set(
        (db.prepare("PRAGMA table_info(logins)").all() as any[]).map((row) => row.name)
      );
      if (!columns.has("origin_url") || !columns.has("username_value") || !columns.has("password_value")) {
        db.close();
        continue;
      }
      const hasRow = db.prepare("SELECT 1 AS found FROM logins WHERE origin_url = ? AND username_value = ? LIMIT 1");
      const update = db.prepare(
        "UPDATE logins SET password_value = ? WHERE origin_url = ? AND username_value = ?"
      );
      let insert: any = null;
      let insertTail: any[] = [];
      if (name === "Login Data" && columns.has("signon_realm")) {
        const required = ["origin_url", "username_value", "password_value", "signon_realm", "date_created"];
        const optional: Array<[string, string, any]> = [
          ["blacklisted_by_user", "0", null],
          ["scheme", "0", null],
          ["date_last_used", "0", null],
          ["date_password_modified", "?", chromeNow],
          ["sharing_notification_displayed", "0", null],
          ["date_last_filled", "0", null],
          ["actor_login_approved", "0", null]
        ];
        const names = [...required];
        const values = ["?", "?", "?", "?", "?"];
        const tail: any[] = [];
        for (const [column, token, value] of optional) {
          if (!columns.has(column)) continue;
          names.push(column);
          values.push(token);
          if (token === "?") tail.push(value);
        }
        insert = db.prepare(
          `INSERT INTO logins (${names.join(", ")}) VALUES (${values.join(", ")})`
        );
        insertTail = tail;
      }
      stores.push({ db, hasRow, update, insert, insertTail });
    }

    try {
      for (const login of passwords) {
        if (!login || login.source === "firefox") continue;
        const password = String(login.password || "");
        if (!password) continue;
        const url = String(login.url || "");
        const user = String(login.user || "");
        const blob = encryptV10(key, Buffer.from(password, "utf8"));

        let touched = 0;
        for (const store of stores) {
          touched += store.update.run(blob, url, user).changes;
        }

        // The account store is only surfaced when the profile is signed in,
        // so always keep a copy in the local store Chrome reads offline.
        const local = stores.find((store) => store.insert);
        if (local && !local.hasRow.get(url, user)) {
          local.insert.run(url, user, blob, url, chromeNow, ...local.insertTail);
          touched += 1;
        }
        if (touched > 0) imported++;
      }
    } finally {
      for (const store of stores) store.db.close();
    }
    return imported;
  }

  private importExtensions(
    zip: AdmZip,
    prefix: string,
    profileId: string,
    result: BrowserDataImportResult
  ): number {
    const root = `${prefix}data/Extensions/`;
    const ids = new Set<string>();
    for (const entry of zip.getEntries()) {
      const name = normalize(entry.entryName);
      if (!name.startsWith(root)) continue;
      const rest = name.slice(root.length);
      const id = rest.split("/")[0];
      if (id) ids.add(id);
    }

    if (ids.size === 0) return 0;

    const cacheRoot = path.join(app.getPath("userData"), "extensions", "imported");
    const existing = extensionsRepository.list();
    const assignments = new Set(
      extensionsRepository.assignmentsForProfile(profileId).map((row) => row.extension_id)
    );
    let imported = 0;

    for (const id of ids) {
      const target = path.join(cacheRoot, id, "unpacked");
      fs.rmSync(target, { recursive: true, force: true });
      fs.mkdirSync(target, { recursive: true });

      for (const entry of zip.getEntries()) {
        if (entry.isDirectory) continue;
        const name = normalize(entry.entryName);
        if (!name.startsWith(`${root}${id}/`)) continue;
        const relative = name.slice(`${root}${id}/`.length);
        const destination = path.join(target, ...relative.split("/"));
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.writeFileSync(destination, entry.getData());
      }

      const manifestDir = findManifestDir(target);
      if (!manifestDir) {
        result.warnings.push(`Extension ${id} has no manifest.json`);
        continue;
      }

      let record = existing.find((item) => item.path === manifestDir);
      if (!record) {
        const name = readManifestName(manifestDir) || id;
        const version = (() => {
          try {
            return String(JSON.parse(fs.readFileSync(path.join(manifestDir, "manifest.json"), "utf8")).version || "");
          } catch {
            return "";
          }
        })();
        record = extensionsRepository.create({
          name,
          version,
          source: "folder",
          path: manifestDir,
          url: `https://chromewebstore.google.com/detail/${id}`
        });
        existing.push(record);
      }
      if (!assignments.has(record.id)) {
        assignments.add(record.id);
        imported++;
      }
    }

    if (assignments.size > 0) {
      extensionsRepository.setAssignments(profileId, Array.from(assignments));
    }
    return imported;
  }
}
