import crypto from "crypto";
import { safeStorage } from "electron";
import AdmZip from "adm-zip";
import fs from "fs";
import path from "path";
import { app } from "electron";
import type { Profile, Cookie, Proxy } from "@shared/database";
import type { Fingerprint } from "@shared/fingerprint";

export interface BundleManifest {
  formatVersion: number;
  exportedAt: number;
  appVersion: string;
  profile: {
    name: string;
    note?: string;
    startUrl?: string;
    startUrls?: string[];
    bookmarks?: unknown;
    storage?: unknown;
    icon?: string;
    extensions?: unknown;
    flags?: string;
    sourceBrowser?: string;
    sourceOs?: string;
  };
  fingerprint?: Fingerprint;
  proxy?: {
    label: string;
    type: Proxy["type"];
    host: string;
    port: number;
    username?: string;
    passwordEncrypted?: string;
  };
  cookieCount: number;
  hasCredentials: boolean;
}

/** A group archive keeps one self-contained folder per profile. */
export interface GroupManifest {
  formatVersion: number;
  kind: "iris-group";
  name: string;
  exportedAt: number;
  appVersion: string;
  profiles: { folder: string; name: string }[];
}

export interface GroupProfileResult {
  manifest: BundleManifest;
  cookies: Cookie[];
  meta: BundleMeta;
  valid: boolean;
  errors: string[];
}

export interface BundleMeta {
  checksums: {
    manifest: string;
    cookies: string;
  };
}

export interface BundleExportOptions {
  includeCookies: boolean;
  includeProxyCredentials: boolean;
  passphrase?: string;
}

export interface BundleImportResult {
  manifest: BundleManifest;
  cookies: Cookie[];
  meta: BundleMeta;
  valid: boolean;
  errors: string[];
  group?: {
    name: string;
    profiles: GroupProfileResult[];
  };
}

export interface BundleProfileSource {
  profile: Profile;
  fingerprint: Fingerprint | null;
  proxy: Proxy | null;
  cookies: Cookie[];
}

export class BundleService {
  private static CURRENT_FORMAT_VERSION = 1;

  private buildProfileFiles(
    profile: Profile,
    fingerprint: Fingerprint | null,
    proxy: Proxy | null,
    cookies: Cookie[],
    options: BundleExportOptions
  ): { manifest: BundleManifest; manifestJson: string; cookiesJson: string; metaJson: string } {
    const manifest: BundleManifest = {
      formatVersion: BundleService.CURRENT_FORMAT_VERSION,
      exportedAt: Date.now(),
      appVersion: app.getVersion(),
      profile: {
        name: profile.name,
        note: profile.note,
        startUrl: profile.start_url,
        startUrls: this.parseJsonArray(profile.start_urls_json),
        bookmarks: this.parseJsonValue(profile.bookmarks_json),
        storage: this.parseJsonValue(profile.storage_json),
        icon: profile.icon,
        extensions: this.parseJsonValue(profile.extensions_json),
        flags: profile.flags,
        sourceBrowser: profile.source_browser,
        sourceOs: profile.source_os
      },
      fingerprint: fingerprint || undefined,
      proxy: proxy ? {
        label: proxy.label,
        type: proxy.type,
        host: proxy.host,
        port: proxy.port,
        username: proxy.username,
        passwordEncrypted: options.includeProxyCredentials && proxy.password
          ? this.encryptPassword(proxy.password, options.passphrase || "")
          : undefined
      } : undefined,
      cookieCount: options.includeCookies ? cookies.length : 0,
      hasCredentials: options.includeProxyCredentials && !!proxy?.password
    };

    const manifestJson = JSON.stringify(manifest, null, 2);
    const cookiesJson = options.includeCookies && cookies.length > 0
      ? JSON.stringify(cookies, null, 2)
      : "";
    const meta: BundleMeta = {
      checksums: {
        manifest: this.sha256(manifestJson),
        cookies: options.includeCookies ? this.sha256(cookiesJson) : ""
      }
    };

    return { manifest, manifestJson, cookiesJson, metaJson: JSON.stringify(meta, null, 2) };
  }

  async exportProfile(
    profile: Profile,
    fingerprint: Fingerprint | null,
    proxy: Proxy | null,
    cookies: Cookie[],
    options: BundleExportOptions
  ): Promise<Buffer> {
    const files = this.buildProfileFiles(profile, fingerprint, proxy, cookies, options);
    const zip = new AdmZip();
    zip.addFile("manifest.json", Buffer.from(files.manifestJson, "utf-8"));
    if (files.cookiesJson) {
      zip.addFile("cookies.json", Buffer.from(files.cookiesJson, "utf-8"));
    }
    zip.addFile("meta.json", Buffer.from(files.metaJson, "utf-8"));
    return zip.toBuffer();
  }

  /**
   * Export several profiles as one group: a group.json plus a folder per
   * profile holding that profile's own manifest and data.
   */
  async exportGroup(
    entries: BundleProfileSource[],
    options: BundleExportOptions,
    name: string
  ): Promise<Buffer> {
    const zip = new AdmZip();
    const group: GroupManifest = {
      formatVersion: 2,
      kind: "iris-group",
      name,
      exportedAt: Date.now(),
      appVersion: app.getVersion(),
      profiles: []
    };

    for (const entry of entries) {
      const folder = `profiles/${this.safeFolderName(entry.profile.name)}-${entry.profile.id.slice(0, 8)}`;
      const files = this.buildProfileFiles(
        entry.profile,
        entry.fingerprint,
        entry.proxy,
        entry.cookies,
        options
      );
      zip.addFile(`${folder}/manifest.json`, Buffer.from(files.manifestJson, "utf-8"));
      if (files.cookiesJson) {
        zip.addFile(`${folder}/cookies.json`, Buffer.from(files.cookiesJson, "utf-8"));
      }
      zip.addFile(`${folder}/meta.json`, Buffer.from(files.metaJson, "utf-8"));
      group.profiles.push({ folder, name: entry.profile.name });
    }

    zip.addFile("group.json", Buffer.from(JSON.stringify(group, null, 2), "utf-8"));
    return zip.toBuffer();
  }

  private parseJsonValue(value?: string | null): unknown {
    if (!value) return undefined;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  private parseJsonArray(value?: string | null): string[] | undefined {
    const parsed = this.parseJsonValue(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : undefined;
  }

  private safeFolderName(name: string): string {
    return name.replace(/[^a-z0-9._-]+/gi, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "profile";
  }

  async importBundle(bundlePath: string, passphrase?: string): Promise<BundleImportResult> {
    const result: BundleImportResult = {
      manifest: null as any,
      cookies: [],
      meta: null as any,
      valid: true,
      errors: []
    };

    try {
      const zip = new AdmZip(bundlePath);
      const groupEntry = zip.getEntry("group.json");

      if (groupEntry) {
        const group: GroupManifest = JSON.parse(groupEntry.getData().toString("utf-8"));
        if (group.kind !== "iris-group" || !Array.isArray(group.profiles)) {
          result.errors.push("Invalid group manifest");
          result.valid = false;
          return result;
        }

        const profiles = group.profiles.map((item) =>
          this.readProfile(zip, `${item.folder.replace(/\/+$/, "")}/`, passphrase)
        );
        result.group = { name: group.name, profiles };
        result.valid = profiles.every((profile) => profile.valid);
        result.errors = profiles.flatMap((profile) => profile.errors);
        if (profiles.length > 0) {
          result.manifest = profiles[0].manifest;
          result.cookies = profiles[0].cookies;
          result.meta = profiles[0].meta;
        }
        return result;
      }

      const single = this.readProfile(zip, "", passphrase);
      result.manifest = single.manifest;
      result.cookies = single.cookies;
      result.meta = single.meta;
      result.valid = single.valid;
      result.errors = single.errors;
    } catch (error) {
      result.errors.push(`Failed to parse bundle: ${(error as Error).message}`);
      result.valid = false;
    }

    return result;
  }

  private readProfile(zip: AdmZip, prefix: string, passphrase?: string): GroupProfileResult {
    const result: GroupProfileResult = {
      manifest: null as any,
      cookies: [],
      meta: null as any,
      valid: true,
      errors: []
    };

    const findEntry = (name: string) => {
      const direct = zip.getEntry(prefix + name);
      if (direct) return direct;
      const wanted = (prefix + name).replace(/\\/g, "/").toLowerCase();
      return zip.getEntries().find((entry) => entry.entryName.replace(/\\/g, "/").toLowerCase() === wanted);
    };

    const manifestEntry = findEntry("manifest.json");
    if (!manifestEntry) {
      result.errors.push(`Missing ${prefix}manifest.json`);
      result.valid = false;
      return result;
    }

    const metaEntry = findEntry("meta.json");
    if (!metaEntry) {
      result.errors.push(`Missing ${prefix}meta.json`);
      result.valid = false;
      return result;
    }

    const manifestJson = manifestEntry.getData().toString("utf-8");
    const manifest: BundleManifest = JSON.parse(manifestJson);
    if (manifest.formatVersion !== BundleService.CURRENT_FORMAT_VERSION) {
      result.errors.push(`Unsupported format version: ${manifest.formatVersion}`);
      result.valid = false;
    }
    result.manifest = manifest;

    const meta: BundleMeta = JSON.parse(metaEntry.getData().toString("utf-8"));
    result.meta = meta;
    if (this.sha256(manifestJson) !== meta.checksums.manifest) {
      result.errors.push("Manifest checksum mismatch - bundle may be corrupted");
      result.valid = false;
    }

    const cookiesEntry = findEntry("cookies.json");
    if (cookiesEntry) {
      const cookiesJson = cookiesEntry.getData().toString("utf-8");
      if (this.sha256(cookiesJson) !== meta.checksums.cookies) {
        result.errors.push("Cookies checksum mismatch");
        result.valid = false;
      }
      result.cookies = JSON.parse(cookiesJson);
    }

    if (manifest.proxy?.passwordEncrypted) {
      if (!passphrase) {
        result.errors.push("Bundle contains encrypted proxy credentials but no passphrase provided");
        result.valid = false;
      } else {
        try {
          (manifest.proxy as any).password = this.decryptPassword(manifest.proxy.passwordEncrypted, passphrase);
          delete manifest.proxy.passwordEncrypted;
        } catch {
          result.errors.push("Failed to decrypt proxy credentials - wrong passphrase");
          result.valid = false;
        }
      }
    }

    return result;
  }

  private encryptPassword(password: string, passphrase: string): string {
    const key = crypto.scryptSync(passphrase, "iris-salt", 32);
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    
    let encrypted = cipher.update(password, "utf-8");
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    
    const authTag = cipher.getAuthTag();
    
    return Buffer.concat([iv, authTag, encrypted]).toString("base64");
  }

  private decryptPassword(encryptedBase64: string, passphrase: string): string {
    const key = crypto.scryptSync(passphrase, "iris-salt", 32);
    const buffer = Buffer.from(encryptedBase64, "base64");
    
    const iv = buffer.slice(0, 16);
    const authTag = buffer.slice(16, 32);
    const encrypted = buffer.slice(32);
    
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encrypted);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    
    return decrypted.toString("utf-8");
  }

  private sha256(data: string): string {
    return crypto.createHash("sha256").update(data).digest("hex");
  }

  validateBundleFilename(filename: string): boolean {
    return filename.endsWith(".iris") || filename.endsWith(".zip");
  }
}
