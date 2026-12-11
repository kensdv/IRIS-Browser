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
}

export class BundleService {
  private static CURRENT_FORMAT_VERSION = 1;

  async exportProfile(
    profile: Profile,
    fingerprint: Fingerprint | null,
    proxy: Proxy | null,
    cookies: Cookie[],
    options: BundleExportOptions
  ): Promise<Buffer> {
    const manifest: BundleManifest = {
      formatVersion: BundleService.CURRENT_FORMAT_VERSION,
      exportedAt: Date.now(),
      appVersion: app.getVersion(),
      profile: {
        name: profile.name,
        note: profile.note,
        startUrl: profile.start_url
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

    const zip = new AdmZip();

    const manifestJson = JSON.stringify(manifest, null, 2);
    zip.addFile("manifest.json", Buffer.from(manifestJson, "utf-8"));

    let cookiesJson = "";
    if (options.includeCookies && cookies.length > 0) {
      cookiesJson = JSON.stringify(cookies, null, 2);
      zip.addFile("cookies.json", Buffer.from(cookiesJson, "utf-8"));
    }

    const meta: BundleMeta = {
      checksums: {
        manifest: this.sha256(manifestJson),
        cookies: options.includeCookies ? this.sha256(cookiesJson) : ""
      }
    };
    const metaJson = JSON.stringify(meta, null, 2);
    zip.addFile("meta.json", Buffer.from(metaJson, "utf-8"));

    return zip.toBuffer();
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

      const manifestEntry = zip.getEntry("manifest.json");
      if (!manifestEntry) {
        result.errors.push("Missing manifest.json");
        result.valid = false;
        return result;
      }

      const metaEntry = zip.getEntry("meta.json");
      if (!metaEntry) {
        result.errors.push("Missing meta.json");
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

      const metaJson = metaEntry.getData().toString("utf-8");
      const meta: BundleMeta = JSON.parse(metaJson);
      result.meta = meta;

      if (this.sha256(manifestJson) !== meta.checksums.manifest) {
        result.errors.push("Manifest checksum mismatch - bundle may be corrupted");
        result.valid = false;
      }

      const cookiesEntry = zip.getEntry("cookies.json");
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
          } catch (error) {
            result.errors.push("Failed to decrypt proxy credentials - wrong passphrase");
            result.valid = false;
          }
        }
      }

    } catch (error) {
      result.errors.push(`Failed to parse bundle: ${(error as Error).message}`);
      result.valid = false;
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
