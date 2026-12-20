import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { app } from "electron";
import type {
  AuthResult,
  AuthSession,
  AuthStatus,
  AuthUser,
  DeviceSession,
  HeartbeatResult,
  LicenseSignInPayload,
  SignInPayload,
  SignUpPayload,
  TotpSetup
} from "../../shared/auth";

interface StoredLicense {
  key: string;
  email: string;
  name?: string;
  plan: AuthUser["plan"];
  status: "active" | "expired" | "revoked";
  maxInstances: number;
  expiresAt: number;
  createdAt: number;
  lastSeenAt?: number;
}

interface StoredUser {
  id: string;
  email: string;
  name: string;
  workspace: string;
  role: AuthUser["role"];
  plan: AuthUser["plan"];
  passwordHash: string;
  passwordSalt: string;
  createdAt: number;
  lastLoginAt?: number;
  licenseKey?: string;
  totpSecret?: string;
  totpEnabled?: boolean;
}

interface StoredSession {
  token: string;
  userId: string;
  licenseKey?: string;
  deviceId?: string;
  hostname?: string;
  platform?: string;
  appVersion?: string;
  createdAt: number;
  lastSeenAt?: number;
  expiresAt: number;
}

interface LocalStore {
  users: StoredUser[];
  sessions: StoredSession[];
  licenses: StoredLicense[];
}

const SESSION_DAYS = 30;
const ACTIVE_WINDOW_MS = 120_000;

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function normalizeEmail(value: string): string {
  return String(value || "").trim().toLowerCase();
}

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function makeLicenseKey(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const group = () => {
    const bytes = crypto.randomBytes(4);
    let out = "";
    for (let i = 0; i < 4; i++) out += alphabet[bytes[i] % alphabet.length];
    return out;
  };
  return `IRIS-${group()}-${group()}-${group()}`;
}

function normalizeLicenseKey(value: string): string {
  let raw = String(value || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!raw) return "";
  if (!raw.includes("-")) {
    const body = raw.startsWith("IRIS") ? raw.slice(4) : raw;
    if (body.length === 12) {
      raw = `IRIS-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
    }
  }
  return raw;
}

function base32Encode(buffer: Buffer): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.toUpperCase().replace(/=+$/g, "").replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = alphabet.indexOf(char);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totpCode(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const buf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  buf.writeUInt32BE(high, 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

function verifyTotp(secret: string | undefined, code: string | undefined): boolean {
  if (!secret || !code) return false;
  const clean = String(code).replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const step = Math.floor(Date.now() / 30_000);
  for (let delta = -1; delta <= 1; delta++) {
    if (totpCode(secret, step + delta) === clean) return true;
  }
  return false;
}

/**
 * Account + license service.
 *
 * Login is license-key based: a license is issued by the Telegram bot after
 * payment and stored in MongoDB (`licenses`). The same license works on any
 * IRIS installation, but only one active browser/workspace instance may use
 * it at a time. Sessions, device tracking, 2FA (TOTP) and encryption are
 * handled here. Without MongoDB a local encrypted store keeps everything
 * working offline.
 */
export class AuthService {
  private mongoClient: any = null;
  private mongoConnecting: Promise<any> | null = null;
  private mongoUri: string | null = null;
  private mongoDbName = "iris_browser";
  private deviceId = "";
  private hostname = os.hostname();
  private platform = `${os.platform()} ${os.arch()} · ${os.release()}`;
  private backendUrl = (() => {
    let url = process.env.IRIS_BACKEND_URL || "";
    if (!url.trim()) {
      try {
        const file = path.join(app.getPath("userData"), "backend-url.txt");
        if (fs.existsSync(file)) url = fs.readFileSync(file, "utf8").trim();
      } catch {
        // Optional config file.
      }
    }
    return url.trim().replace(/\/$/, "") || null;
  })();

  constructor() {
    let uri = process.env.IRIS_MONGODB_URI || process.env.MONGODB_URI || "";
    if (!uri.trim()) {
      try {
        const file = path.join(app.getPath("userData"), "mongodb-uri.txt");
        if (fs.existsSync(file)) uri = fs.readFileSync(file, "utf8").trim();
      } catch {
        // Ignore; local account store will be used.
      }
    }
    this.mongoUri = uri.trim() || null;
    this.mongoDbName = (process.env.IRIS_MONGODB_DB || "iris_browser").trim() || "iris_browser";
    try {
      const idFile = path.join(app.getPath("userData"), "device-id.txt");
      if (fs.existsSync(idFile)) {
        this.deviceId = fs.readFileSync(idFile, "utf8").trim();
      }
      if (!this.deviceId) {
        this.deviceId = crypto
          .createHash("sha256")
          .update(`${this.hostname}|${app.getPath("userData")}`)
          .digest("hex")
          .slice(0, 24);
        fs.writeFileSync(idFile, this.deviceId, "utf8");
      }
    } catch {
      this.deviceId = crypto.createHash("sha256").update(this.hostname).digest("hex").slice(0, 24);
    }
  }

  private get storePath(): string {
    return path.join(app.getPath("userData"), "auth-store.json");
  }

  private get encryptedStorePath(): string {
    return path.join(app.getPath("userData"), "auth-store.enc");
  }

  private get sessionPath(): string {
    return path.join(app.getPath("userData"), "auth-session.json");
  }

  private encryptionKey(): Buffer {
    return crypto
      .createHash("sha256")
      .update(`iris-auth-v1|${this.deviceId}|${app.getPath("userData")}`)
      .digest();
  }

  private encrypt(text: string): string {
    const key = this.encryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]).toString("base64");
  }

  private decrypt(payload: string): string {
    const key = this.encryptionKey();
    const raw = Buffer.from(payload, "base64");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  }

  private readLocal(): LocalStore {
    let parsed: any = null;
    try {
      if (fs.existsSync(this.encryptedStorePath)) {
        parsed = JSON.parse(this.decrypt(fs.readFileSync(this.encryptedStorePath, "utf8")));
      } else if (fs.existsSync(this.storePath)) {
        parsed = JSON.parse(fs.readFileSync(this.storePath, "utf8"));
      }
    } catch {
      parsed = null;
    }
    const store: LocalStore = {
      users: Array.isArray(parsed?.users) ? parsed.users : [],
      sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
      licenses: Array.isArray(parsed?.licenses) ? parsed.licenses : []
    };
    // Migrate older local accounts to license-based login and persist once.
    let migrated = false;
    for (const user of store.users) {
      if (!user.licenseKey) {
        user.licenseKey = makeLicenseKey();
        migrated = true;
      }
      if (!store.licenses.some((license) => license.key === user.licenseKey)) {
        store.licenses.push({
          key: user.licenseKey,
          email: user.email,
          name: user.name,
          plan: user.plan || "trial",
          status: "active",
          maxInstances: 1,
          expiresAt: Date.now() + 365 * 24 * 60 * 60 * 1000,
          createdAt: user.createdAt || Date.now()
        });
        migrated = true;
      }
    }
    if (migrated) {
      try {
        this.writeLocal(store);
      } catch {
        // Best effort.
      }
    }
    return store;
  }

  private writeLocal(store: LocalStore): void {
    try {
      fs.mkdirSync(path.dirname(this.encryptedStorePath), { recursive: true });
      fs.writeFileSync(this.encryptedStorePath, this.encrypt(JSON.stringify(store)), "utf8");
      try {
        fs.rmSync(this.storePath, { force: true });
      } catch {
        // Legacy plaintext file is optional.
      }
    } catch {
      // Best-effort persistence; the in-memory result is still returned.
    }
  }

  private readSessionToken(): string | null {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.sessionPath, "utf8"));
      return typeof parsed.token === "string" ? parsed.token : null;
    } catch {
      return null;
    }
  }

  private writeSessionToken(token: string | null, expiresAt?: number): void {
    try {
      fs.mkdirSync(path.dirname(this.sessionPath), { recursive: true });
      if (!token) fs.rmSync(this.sessionPath, { force: true });
      else fs.writeFileSync(this.sessionPath, JSON.stringify({ token, expiresAt }), "utf8");
    } catch {
      // Best-effort.
    }
  }

  private readSessionExpiry(): number | undefined {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.sessionPath, "utf8"));
      return typeof parsed.expiresAt === "number" ? parsed.expiresAt : undefined;
    } catch {
      return undefined;
    }
  }

  private async api(method: string, urlPath: string, body?: any, token?: string): Promise<{ status: number; json: any }> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${this.backendUrl}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    let json: any = null;
    try { json = await response.json(); } catch { json = null; }
    return { status: response.status, json };
  }

  private devicePayload() {
    return { deviceId: this.deviceId, hostname: this.hostname, platform: this.platform, appVersion: app.getVersion() };
  }

  private async getMongoDb(): Promise<any | null> {
    if (!this.mongoUri) return null;
    if (this.mongoClient) return this.mongoClient.db(this.mongoDbName);
    if (!this.mongoConnecting) {
      const { MongoClient } = require("mongodb");
      const client = new MongoClient(this.mongoUri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000
      });
      this.mongoConnecting = client
        .connect()
        .then(() => {
          this.mongoClient = client;
          return client;
        })
        .catch((error: Error) => {
          this.mongoConnecting = null;
          throw error;
        });
    }
    const client = await this.mongoConnecting;
    return client.db(this.mongoDbName);
  }

  private async tryMongo(): Promise<any | null> {
    if (!this.mongoUri) return null;
    try {
      return await this.getMongoDb();
    } catch {
      return null;
    }
  }

  async status(): Promise<AuthStatus> {
    if (this.backendUrl) {
      try {
        const res = await this.api("GET", "/health");
        if (res.status === 200 && res.json?.ok) {
          return { backend: "mongodb", mongoConfigured: true, database: res.json.database, message: "Connected to IRIS cloud backend." };
        }
        return { backend: "local", mongoConfigured: true, message: res.json?.error || "IRIS backend unavailable." };
      } catch (error) {
        return { backend: "local", mongoConfigured: true, message: `IRIS backend unreachable: ${(error as Error).message}` };
      }
    }
    if (!this.mongoUri) {
      return {
        backend: "local",
        mongoConfigured: false,
        message: "Set IRIS_MONGODB_URI to sync licenses and accounts with MongoDB."
      };
    }
    try {
      const db = await this.getMongoDb();
      await db.command({ ping: 1 });
      return { backend: "mongodb", mongoConfigured: true, database: this.mongoDbName };
    } catch (error) {
      return {
        backend: "local",
        mongoConfigured: true,
        database: this.mongoDbName,
        message: `MongoDB unavailable (${(error as Error).message}); using local license store.`
      };
    }
  }

  async signUp(payload: SignUpPayload): Promise<AuthResult> {
    if (this.backendUrl) {
      try {
        const res = await this.api("POST", "/v1/auth/signup", { ...payload, device: this.devicePayload() });
        if (res.status === 200 && res.json?.ok) {
          this.writeSessionToken(res.json.session.token, res.json.session.expiresAt);
          return { ok: true, session: { ...res.json.session, backend: "mongodb" } };
        }
        return { ok: false, error: res.json?.error || "Could not create account." };
      } catch (error) {
        return { ok: false, error: `Could not reach IRIS backend: ${(error as Error).message}` };
      }
    }
    const email = normalizeEmail(payload?.email || "");
    const password = String(payload?.password || "");
    const name = String(payload?.name || "").trim();
    const workspace = String(payload?.workspace || "").trim() || `${name.split(" ")[0] || "My"}'s workspace`;
    if (!validateEmail(email)) return { ok: false, error: "Enter a valid email address." };
    if (name.length < 2) return { ok: false, error: "Enter your name." };
    if (password.length < 8) return { ok: false, error: "Password must be at least 8 characters." };

    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = hashPassword(password, salt);
    const now = Date.now();
    const licenseKey = makeLicenseKey();
    const expiresAt = now + 365 * 24 * 60 * 60 * 1000;

    const db = await this.tryMongo();
    if (db) {
      try {
        const existing = await db.collection("users").findOne({ email });
        if (existing) return { ok: false, error: "An account with this email already exists." };
        const doc = {
          email,
          name,
          workspace,
          role: "owner",
          plan: "trial",
          licenseKey,
          passwordHash,
          passwordSalt: salt,
          totpEnabled: false,
          createdAt: now,
          lastLoginAt: now
        };
        const inserted = await db.collection("users").insertOne(doc);
        const workspaceDoc = await db.collection("workspaces").insertOne({
          name: workspace,
          ownerId: inserted.insertedId,
          plan: "trial",
          createdAt: now,
          updatedAt: now
        });
        await db.collection("users").updateOne(
          { _id: inserted.insertedId },
          { $set: { workspaceId: workspaceDoc.insertedId } }
        );
        await db.collection("licenses").insertOne({
          key: licenseKey,
          keyHash: crypto.createHash("sha256").update(licenseKey).digest("hex"),
          keyPrefix: licenseKey.slice(0, 9),
          keyEnc: this.encrypt(licenseKey),
          email,
          name,
          plan: "trial",
          status: "active",
          maxInstances: 1,
          expiresAt,
          createdAt: now,
          updatedAt: now
        });
        const user: AuthUser = {
          id: String(inserted.insertedId),
          email,
          name,
          workspace,
          role: "owner",
          plan: "trial",
          createdAt: now,
          lastLoginAt: now,
          backend: "mongodb",
          licenseKey,
          licenseExpiresAt: expiresAt,
          totpEnabled: false
        };
        const session = await this.createMongoSession(db, user, licenseKey);
        return { ok: true, session };
      } catch (error) {
        return { ok: false, error: `Could not create account in MongoDB: ${(error as Error).message}` };
      }
    }

    const store = this.readLocal();
    if (store.users.some((user) => user.email === email)) {
      return { ok: false, error: "An account with this email already exists." };
    }
    const stored: StoredUser = {
      id: crypto.randomUUID(),
      email,
      name,
      workspace,
      role: "owner",
      plan: "trial",
      passwordHash,
      passwordSalt: salt,
      createdAt: now,
      lastLoginAt: now,
      licenseKey,
      totpEnabled: false
    };
    store.users.push(stored);
    store.licenses.push({
      key: licenseKey,
      email,
      name,
      plan: "trial",
      status: "active",
      maxInstances: 1,
      expiresAt,
      createdAt: now
    });
    const session = this.createLocalSession(store, stored, licenseKey);
    this.writeLocal(store);
    this.writeSessionToken(session.token);
    return { ok: true, session };
  }

  async signIn(payload: SignInPayload): Promise<AuthResult> {
    if (this.backendUrl) {
      try {
        const res = await this.api("POST", "/v1/auth/login", { ...payload, device: this.devicePayload() });
        if (res.status === 200 && res.json?.ok) {
          this.writeSessionToken(res.json.session.token, res.json.session.expiresAt);
          return { ok: true, session: { ...res.json.session, backend: "mongodb" } };
        }
        return { ok: false, error: res.json?.error || "Could not sign in.", requires2fa: res.json?.requires2fa };
      } catch (error) {
        return { ok: false, error: `Could not reach IRIS backend: ${(error as Error).message}` };
      }
    }
    const email = normalizeEmail(payload?.email || "");
    const password = String(payload?.password || "");
    if (!validateEmail(email)) return { ok: false, error: "Enter a valid email address." };
    if (!password) return { ok: false, error: "Enter your password." };

    const db = await this.tryMongo();
    if (db) {
      try {
        const doc = await db.collection("users").findOne({ email });
        if (!doc) return { ok: false, error: "No account found for this email." };
        const candidate = hashPassword(password, doc.passwordSalt);
        const expected = String(doc.passwordHash || "");
        const a = Buffer.from(candidate, "hex");
        const b = Buffer.from(expected, "hex");
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return { ok: false, error: "Incorrect password." };
        }
        if (doc.totpEnabled) {
          if (!payload.totpCode) return { ok: false, error: "Enter your 2FA code.", requires2fa: true };
          if (!verifyTotp(doc.totpSecret, payload.totpCode)) {
            return { ok: false, error: "Invalid 2FA code.", requires2fa: true };
          }
        }
        const now = Date.now();
        await db.collection("users").updateOne({ _id: doc._id }, { $set: { lastLoginAt: now } });
        const license = doc.licenseKey ? await this.findMongoLicense(db, doc.licenseKey) : null;
        const user = this.mongoUser(doc, license);
        const session = await this.createMongoSession(db, user, doc.licenseKey);
        return { ok: true, session };
      } catch (error) {
        return { ok: false, error: `Could not sign in with MongoDB: ${(error as Error).message}` };
      }
    }

    const store = this.readLocal();
    const stored = store.users.find((user) => user.email === email);
    if (!stored) return { ok: false, error: "No account found for this email." };
    const candidate = hashPassword(password, stored.passwordSalt);
    const a = Buffer.from(candidate, "hex");
    const b = Buffer.from(stored.passwordHash, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: "Incorrect password." };
    }
    if (stored.totpEnabled) {
      if (!payload.totpCode) return { ok: false, error: "Enter your 2FA code.", requires2fa: true };
      if (!verifyTotp(stored.totpSecret, payload.totpCode)) {
        return { ok: false, error: "Invalid 2FA code.", requires2fa: true };
      }
    }
    stored.lastLoginAt = Date.now();
    const session = this.createLocalSession(store, stored, stored.licenseKey);
    this.writeLocal(store);
    this.writeSessionToken(session.token);
    return { ok: true, session };
  }

  async signInLicense(payload: LicenseSignInPayload): Promise<AuthResult> {
    if (this.backendUrl) {
      try {
        const res = await this.api("POST", "/v1/auth/license-login", { ...payload, device: this.devicePayload() });
        if (res.status === 200 && res.json?.ok) {
          this.writeSessionToken(res.json.session.token, res.json.session.expiresAt);
          return { ok: true, session: { ...res.json.session, backend: "mongodb" } };
        }
        return { ok: false, error: res.json?.error || "Could not verify license.", requires2fa: res.json?.requires2fa };
      } catch (error) {
        return { ok: false, error: `Could not reach IRIS backend: ${(error as Error).message}` };
      }
    }
    const key = normalizeLicenseKey(payload?.licenseKey || "");
    if (!key || !/^IRIS-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)) {
      return { ok: false, error: "Enter a valid IRIS license key (IRIS-XXXX-XXXX-XXXX)." };
    }
    const now = Date.now();

    const db = await this.tryMongo();
    if (db) {
      try {
        const license = await this.findMongoLicense(db, key);
        if (!license) return { ok: false, error: "License key not found. Check the key from the Telegram bot." };
        if (license.status && license.status !== "active") {
          return { ok: false, error: `This license is ${license.status}.` };
        }
        if (license.expiresAt && Number(license.expiresAt) < now) {
          return { ok: false, error: "This license has expired. Renew it with the Telegram bot." };
        }
        let doc = license.email
          ? await db.collection("users").findOne({ email: normalizeEmail(license.email) })
          : await db.collection("users").findOne({ licenseKey: key });
        if (!doc) {
          const email = normalizeEmail(license.email || `${key.replace(/[^A-Z0-9]/gi, "").toLowerCase()}@license.iris`);
          const inserted = await db.collection("users").insertOne({
            email,
            name: license.name || "IRIS User",
            workspace: license.workspace || "My workspace",
            role: "owner",
            plan: license.plan || "starter",
            licenseKey: key,
            passwordHash: "",
            passwordSalt: "",
            totpEnabled: false,
            createdAt: now,
            lastLoginAt: now
          });
          doc = { ...inserted, _id: inserted.insertedId, email, name: license.name || "IRIS User", workspace: "My workspace", plan: license.plan || "starter", licenseKey: key };
        } else if (!doc.licenseKey) {
          await db.collection("users").updateOne({ _id: doc._id }, { $set: { licenseKey: key } });
          doc.licenseKey = key;
        }
        if (doc.totpEnabled) {
          if (!payload.totpCode) return { ok: false, error: "Enter your 2FA code.", requires2fa: true };
          if (!verifyTotp(doc.totpSecret, payload.totpCode)) {
            return { ok: false, error: "Invalid 2FA code.", requires2fa: true };
          }
        }
        const maxInstances = Number(license.maxInstances || 1);
        const active = await db
          .collection("sessions")
          .find({
            licenseKey: key,
            deviceId: { $ne: this.deviceId },
            expiresAt: { $gt: now },
            lastSeenAt: { $gt: now - ACTIVE_WINDOW_MS }
          })
          .toArray();
        if (active.length >= maxInstances) {
          const where = active[0]?.hostname ? ` on "${active[0].hostname}"` : " on another device";
          return {
            ok: false,
            error: `This license is already active${where}. Sign out there or end that device session in Security.`
          };
        }
        await db.collection("users").updateOne({ _id: doc._id }, { $set: { lastLoginAt: now } });
        await db.collection("licenses").updateOne({ _id: license._id }, { $set: { lastSeenAt: now } });
        const user = this.mongoUser({ ...doc, lastLoginAt: now }, license);
        const session = await this.createMongoSession(db, user, key);
        return { ok: true, session };
      } catch (error) {
        return { ok: false, error: `Could not verify license in MongoDB: ${(error as Error).message}` };
      }
    }

    const store = this.readLocal();
    const license = store.licenses.find((item) => item.key === key);
    if (!license) return { ok: false, error: "License key not found. Check the key from the Telegram bot." };
    if (license.status !== "active") return { ok: false, error: `This license is ${license.status}.` };
    if (license.expiresAt < now) return { ok: false, error: "This license has expired. Renew it with the Telegram bot." };
    let user = store.users.find((item) => item.licenseKey === key || item.email === license.email);
    if (!user) {
      user = {
        id: crypto.randomUUID(),
        email: license.email || `${key.replace(/[^A-Z0-9]/gi, "").toLowerCase()}@license.iris`,
        name: license.name || "IRIS User",
        workspace: "My workspace",
        role: "owner",
        plan: license.plan || "starter",
        passwordHash: "",
        passwordSalt: "",
        createdAt: now,
        lastLoginAt: now,
        licenseKey: key,
        totpEnabled: false
      };
      store.users.push(user);
    }
    if (user.totpEnabled) {
      if (!payload.totpCode) return { ok: false, error: "Enter your 2FA code.", requires2fa: true };
      if (!verifyTotp(user.totpSecret, payload.totpCode)) {
        return { ok: false, error: "Invalid 2FA code.", requires2fa: true };
      }
    }
    store.sessions = store.sessions.filter((session) => session.expiresAt > now);
    const maxInstances = Number(license.maxInstances || 1);
    const active = store.sessions.filter(
      (session) =>
        session.licenseKey === key &&
        session.deviceId !== this.deviceId &&
        (session.lastSeenAt || session.createdAt) > now - ACTIVE_WINDOW_MS
    );
    if (active.length >= maxInstances) {
      const where = active[0]?.hostname ? ` on "${active[0].hostname}"` : " on another device";
      return {
        ok: false,
        error: `This license is already active${where}. Sign out there or end that device session in Security.`
      };
    }
    user.lastLoginAt = now;
    license.lastSeenAt = now;
    const session = this.createLocalSession(store, user, key);
    this.writeLocal(store);
    this.writeSessionToken(session.token);
    return { ok: true, session };
  }

  async getSession(): Promise<AuthSession | null> {
    if (this.backendUrl) {
      const token = this.readSessionToken();
      if (!token) return null;
      try {
        const res = await this.api("GET", "/v1/auth/me", undefined, token);
        if (res.status === 200 && res.json?.ok) {
          const user = res.json.user;
          return {
            token,
            user: { ...user, backend: "mongodb" },
            expiresAt: this.readSessionExpiry() || Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000,
            backend: "mongodb",
            licenseKey: res.json.license?.key || user.licenseKey,
            deviceId: res.json.device?.deviceId
          };
        }
        if (res.status === 401) this.writeSessionToken(null);
      } catch {
        // Keep the local token if the backend is temporarily unreachable.
      }
      return null;
    }
    const token = this.readSessionToken();
    if (!token) return null;
    const now = Date.now();

    const db = await this.tryMongo();
    if (db) {
      try {
        const sessionDoc = await db.collection("sessions").findOne({ token });
        if (sessionDoc && sessionDoc.expiresAt > now) {
          const doc = await db.collection("users").findOne({ _id: sessionDoc.userId });
          if (doc) {
            await db.collection("sessions").updateOne({ _id: sessionDoc._id }, { $set: { lastSeenAt: now } });
            const license = sessionDoc.licenseKey || doc.licenseKey
              ? await this.findMongoLicense(db, sessionDoc.licenseKey || doc.licenseKey)
              : null;
            return {
              token,
              expiresAt: sessionDoc.expiresAt,
              backend: "mongodb",
              licenseKey: sessionDoc.licenseKey || doc.licenseKey,
              deviceId: sessionDoc.deviceId || this.deviceId,
              user: this.mongoUser(doc, license)
            };
          }
        }
      } catch {
        // Fall through to the local session store.
      }
    }

    const store = this.readLocal();
    const session = store.sessions.find((item) => item.token === token && item.expiresAt > now);
    if (!session) return null;
    const user = store.users.find((item) => item.id === session.userId);
    if (!user) return null;
    session.lastSeenAt = now;
    const license = store.licenses.find((item) => item.key === (session.licenseKey || user.licenseKey));
    return {
      token,
      expiresAt: session.expiresAt,
      backend: "local",
      licenseKey: session.licenseKey || user.licenseKey,
      deviceId: session.deviceId || this.deviceId,
      user: this.localUser(user, license)
    };
  }

  async signOut(): Promise<void> {
    if (this.backendUrl) {
      const token = this.readSessionToken();
      if (token) {
        try { await this.api("POST", "/v1/auth/logout", {}, token); } catch { /* best effort */ }
      }
      this.writeSessionToken(null);
      return;
    }
    const token = this.readSessionToken();
    if (token) {
      const db = await this.tryMongo();
      if (db) {
        try {
          await db.collection("sessions").deleteOne({ token });
        } catch {
          // Local cleanup still runs below.
        }
      }
      const store = this.readLocal();
      store.sessions = store.sessions.filter((session) => session.token !== token);
      this.writeLocal(store);
    }
    this.writeSessionToken(null);
  }

  async heartbeat(): Promise<HeartbeatResult> {
    if (this.backendUrl) {
      const token = this.readSessionToken();
      if (!token) return { valid: false, reason: "Signed out." };
      try {
        const res = await this.api("POST", "/v1/auth/heartbeat", {}, token);
        if (res.status === 200 && res.json) return res.json;
        if (res.status === 401) return { valid: false, reason: res.json?.error || "Session ended." };
        return { valid: true };
      } catch {
        return { valid: true };
      }
    }
    const token = this.readSessionToken();
    if (!token) return { valid: false, reason: "Signed out." };
    const now = Date.now();
    const db = await this.tryMongo();
    if (db) {
      try {
        const sessionDoc = await db.collection("sessions").findOne({ token });
        if (!sessionDoc) return { valid: false, reason: "This session was ended on another device." };
        if (sessionDoc.expiresAt <= now) return { valid: false, reason: "Session expired. Sign in again." };
        await db.collection("sessions").updateOne({ _id: sessionDoc._id }, { $set: { lastSeenAt: now } });
        if (sessionDoc.licenseKey) {
          const license = await this.findMongoLicense(db, sessionDoc.licenseKey);
          if (!license) return { valid: false, reason: "License not found." };
          if (license.status && license.status !== "active") return { valid: false, reason: `License ${license.status}.` };
          if (license.expiresAt && Number(license.expiresAt) < now) return { valid: false, reason: "License expired." };
        }
        return { valid: true };
      } catch {
        // Fall through to local.
      }
    }
    const store = this.readLocal();
    const session = store.sessions.find((item) => item.token === token);
    if (!session) return { valid: false, reason: "This session was ended on another device." };
    if (session.expiresAt <= now) return { valid: false, reason: "Session expired. Sign in again." };
    session.lastSeenAt = now;
    const license = store.licenses.find((item) => item.key === session.licenseKey);
    if (license) {
      if (license.status !== "active") return { valid: false, reason: `License ${license.status}.` };
      if (license.expiresAt < now) return { valid: false, reason: "License expired." };
    }
    this.writeLocal(store);
    return { valid: true };
  }

  async listDevices(): Promise<DeviceSession[]> {
    if (this.backendUrl) {
      const token = this.readSessionToken();
      if (!token) return [];
      try {
        const res = await this.api("GET", "/v1/devices", undefined, token);
        return res.status === 200 && Array.isArray(res.json?.devices) ? res.json.devices : [];
      } catch {
        return [];
      }
    }
    const token = this.readSessionToken();
    if (!token) return [];
    const now = Date.now();
    const db = await this.tryMongo();
    if (db) {
      try {
        const current = await db.collection("sessions").findOne({ token });
        if (!current) return [];
        const query = current.licenseKey ? { licenseKey: current.licenseKey } : { userId: current.userId };
        const docs = await db.collection("sessions").find(query).sort({ lastSeenAt: -1 }).toArray();
        return docs
          .filter((doc: any) => doc.expiresAt > now)
          .map((doc: any) => ({
            id: String(doc._id),
            deviceId: doc.deviceId || (doc.token === token ? this.deviceId : "unknown"),
            hostname: doc.hostname || (doc.token === token ? this.hostname : "Unknown device"),
            platform: doc.platform || (doc.token === token ? this.platform : "Unknown"),
            appVersion: doc.appVersion,
            createdAt: doc.createdAt,
            lastSeenAt: doc.lastSeenAt || doc.createdAt,
            current: doc.token === token
          }));
      } catch {
        // Fall through to local.
      }
    }
    const store = this.readLocal();
    const current = store.sessions.find((item) => item.token === token);
    if (!current) return [];
    return store.sessions
      .filter((session) => session.expiresAt > now)
      .filter((session) =>
        current.licenseKey
          ? session.licenseKey === current.licenseKey
          : session.userId === current.userId
      )
      .sort((a, b) => (b.lastSeenAt || b.createdAt) - (a.lastSeenAt || a.createdAt))
      .map((session) => ({
        id: session.token,
        deviceId: session.deviceId || (session.token === token ? this.deviceId : "unknown"),
        hostname: session.hostname || (session.token === token ? this.hostname : "Unknown device"),
        platform: session.platform || (session.token === token ? this.platform : "Unknown"),
        appVersion: session.appVersion,
        createdAt: session.createdAt,
        lastSeenAt: session.lastSeenAt || session.createdAt,
        current: session.token === token
      }));
  }

  async revokeDevice(id: string): Promise<{ revokedCurrent: boolean }> {
    if (this.backendUrl) {
      const token = this.readSessionToken();
      if (!token) return { revokedCurrent: false };
      try {
        const res = await this.api("DELETE", `/v1/devices/${encodeURIComponent(id)}`, undefined, token);
        const revokedCurrent = Boolean(res.json?.revokedCurrent);
        if (revokedCurrent) this.writeSessionToken(null);
        return { revokedCurrent };
      } catch {
        return { revokedCurrent: false };
      }
    }
    const token = this.readSessionToken();
    const db = await this.tryMongo();
    if (db) {
      try {
        const current = token ? await db.collection("sessions").findOne({ token }) : null;
        if (current) {
          const target = id.match(/^[a-f0-9]{24}$/i)
            ? await db.collection("sessions").findOne({ _id: new (require("mongodb").ObjectId)(id) })
            : await db.collection("sessions").findOne({ token: id });
          if (target && String(target.userId) === String(current.userId)) {
            await db.collection("sessions").deleteOne({ _id: target._id });
            if (target.token === token) {
              this.writeSessionToken(null);
              return { revokedCurrent: true };
            }
            return { revokedCurrent: false };
          }
        }
      } catch {
        // Fall through to local.
      }
    }
    const store = this.readLocal();
    const current = store.sessions.find((item) => item.token === token);
    const target = store.sessions.find((session) => session.token === id || session.deviceId === id);
    if (current && target && (target.licenseKey === current.licenseKey || target.userId === current.userId)) {
      store.sessions = store.sessions.filter((session) => session !== target);
      this.writeLocal(store);
      if (target.token === token) {
        this.writeSessionToken(null);
        return { revokedCurrent: true };
      }
    }
    return { revokedCurrent: false };
  }

  async totpSetup(): Promise<TotpSetup> {
    if (this.backendUrl) {
      const token = this.readSessionToken();
      if (!token) throw new Error("Not signed in");
      const res = await this.api("POST", "/v1/auth/2fa/setup", {}, token);
      if (res.status !== 200 || !res.json?.ok) throw new Error(res.json?.error || "Could not start 2FA setup");
      return { secret: res.json.secret, otpauth: res.json.otpauth, enabled: Boolean(res.json.enabled) };
    }
    const token = this.readSessionToken();
    if (!token) throw new Error("Not signed in");
    const secret = base32Encode(crypto.randomBytes(20));
    const session = await this.getSession();
    if (!session) throw new Error("Not signed in");
    const email = session.user.email;
    const otpauth = `otpauth://totp/${encodeURIComponent(`IRIS Browser:${email}`)}?secret=${secret}&issuer=${encodeURIComponent("IRIS Browser")}&algorithm=SHA1&digits=6&period=30`;

    const db = await this.tryMongo();
    if (db) {
      try {
        const sessionDoc = await db.collection("sessions").findOne({ token });
        if (sessionDoc) {
          await db.collection("users").updateOne(
            { _id: sessionDoc.userId },
            { $set: { totpSecret: secret, totpPending: true } }
          );
          return { secret, otpauth, enabled: Boolean(session.user.totpEnabled) };
        }
      } catch {
        // Fall through to local.
      }
    }
    const store = this.readLocal();
    const stored = store.sessions.find((item) => item.token === token);
    if (stored) {
      const user = store.users.find((item) => item.id === stored.userId);
      if (user) {
        user.totpSecret = secret;
        this.writeLocal(store);
      }
    }
    return { secret, otpauth, enabled: Boolean(session.user.totpEnabled) };
  }

  async totpEnable(code: string): Promise<{ ok: boolean; error?: string }> {
    if (this.backendUrl) {
      const token = this.readSessionToken();
      if (!token) return { ok: false, error: "Not signed in" };
      const res = await this.api("POST", "/v1/auth/2fa/enable", { code }, token);
      return { ok: res.status === 200 && Boolean(res.json?.ok), error: res.json?.error };
    }
    const token = this.readSessionToken();
    if (!token) return { ok: false, error: "Not signed in" };
    const db = await this.tryMongo();
    if (db) {
      try {
        const sessionDoc = await db.collection("sessions").findOne({ token });
        if (sessionDoc) {
          const doc = await db.collection("users").findOne({ _id: sessionDoc.userId });
          if (!doc?.totpSecret) return { ok: false, error: "Start 2FA setup first." };
          if (!verifyTotp(doc.totpSecret, code)) return { ok: false, error: "Invalid 6-digit code." };
          await db.collection("users").updateOne(
            { _id: doc._id },
            { $set: { totpEnabled: true, totpPending: false } }
          );
          return { ok: true };
        }
      } catch (error) {
        return { ok: false, error: (error as Error).message };
      }
    }
    const store = this.readLocal();
    const session = store.sessions.find((item) => item.token === token);
    const user = session ? store.users.find((item) => item.id === session.userId) : null;
    if (!user?.totpSecret) return { ok: false, error: "Start 2FA setup first." };
    if (!verifyTotp(user.totpSecret, code)) return { ok: false, error: "Invalid 6-digit code." };
    user.totpEnabled = true;
    this.writeLocal(store);
    return { ok: true };
  }

  async totpDisable(code: string): Promise<{ ok: boolean; error?: string }> {
    if (this.backendUrl) {
      const token = this.readSessionToken();
      if (!token) return { ok: false, error: "Not signed in" };
      const res = await this.api("POST", "/v1/auth/2fa/disable", { code }, token);
      return { ok: res.status === 200 && Boolean(res.json?.ok), error: res.json?.error };
    }
    const token = this.readSessionToken();
    if (!token) return { ok: false, error: "Not signed in" };
    const db = await this.tryMongo();
    if (db) {
      try {
        const sessionDoc = await db.collection("sessions").findOne({ token });
        if (sessionDoc) {
          const doc = await db.collection("users").findOne({ _id: sessionDoc.userId });
          if (!doc) return { ok: false, error: "Account not found." };
          if (doc.totpEnabled && !verifyTotp(doc.totpSecret, code)) {
            return { ok: false, error: "Invalid 6-digit code." };
          }
          await db.collection("users").updateOne(
            { _id: doc._id },
            { $set: { totpEnabled: false, totpSecret: null, totpPending: false } }
          );
          return { ok: true };
        }
      } catch (error) {
        return { ok: false, error: (error as Error).message };
      }
    }
    const store = this.readLocal();
    const session = store.sessions.find((item) => item.token === token);
    const user = session ? store.users.find((item) => item.id === session.userId) : null;
    if (!user) return { ok: false, error: "Account not found." };
    if (user.totpEnabled && !verifyTotp(user.totpSecret, code)) {
      return { ok: false, error: "Invalid 6-digit code." };
    }
    user.totpEnabled = false;
    delete user.totpSecret;
    this.writeLocal(store);
    return { ok: true };
  }

  private async findMongoLicense(db: any, key: string): Promise<any | null> {
    const normalized = normalizeLicenseKey(key);
    return (
      (await db.collection("licenses").findOne({ key: normalized })) ||
      (await db.collection("licenses").findOne({ licenseKey: normalized }))
    );
  }

  private mongoUser(doc: any, license: any): AuthUser {
    return {
      id: String(doc._id),
      email: doc.email,
      name: doc.name || doc.email?.split("@")[0] || "IRIS User",
      workspace: doc.workspace || "My workspace",
      role: doc.role || "owner",
      plan: license?.plan || doc.plan || "trial",
      createdAt: doc.createdAt || Date.now(),
      lastLoginAt: doc.lastLoginAt,
      backend: "mongodb",
      licenseKey: license?.key || license?.licenseKey || doc.licenseKey,
      licenseExpiresAt: license?.expiresAt,
      totpEnabled: Boolean(doc.totpEnabled)
    };
  }

  private localUser(user: StoredUser, license?: StoredLicense): AuthUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      workspace: user.workspace,
      role: user.role,
      plan: license?.plan || user.plan,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      backend: "local",
      licenseKey: license?.key || user.licenseKey,
      licenseExpiresAt: license?.expiresAt,
      totpEnabled: Boolean(user.totpEnabled)
    };
  }

  private async createMongoSession(db: any, user: AuthUser, licenseKey?: string): Promise<AuthSession> {
    const token = crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    const expiresAt = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
    const { ObjectId } = require("mongodb");
    await db.collection("sessions").insertOne({
      token,
      userId: new ObjectId(user.id),
      licenseKey: licenseKey || user.licenseKey,
      deviceId: this.deviceId,
      hostname: this.hostname,
      platform: this.platform,
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
      appVersion: app.getVersion()
    });
    this.writeSessionToken(token);
    return {
      token,
      user,
      expiresAt,
      backend: "mongodb",
      licenseKey: licenseKey || user.licenseKey,
      deviceId: this.deviceId
    };
  }

  private createLocalSession(store: LocalStore, user: StoredUser, licenseKey?: string): AuthSession {
    const token = crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    const expiresAt = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
    store.sessions = store.sessions.filter((session) => session.expiresAt > now);
    store.sessions.push({
      token,
      userId: user.id,
      licenseKey: licenseKey || user.licenseKey,
      deviceId: this.deviceId,
      hostname: this.hostname,
      platform: this.platform,
      appVersion: app.getVersion(),
      createdAt: now,
      lastSeenAt: now,
      expiresAt
    });
    const license = store.licenses.find((item) => item.key === (licenseKey || user.licenseKey));
    return {
      token,
      expiresAt,
      backend: "local",
      licenseKey: licenseKey || user.licenseKey,
      deviceId: this.deviceId,
      user: this.localUser(user, license)
    };
  }
}

let _authService: AuthService | null = null;

export function getAuthService(): AuthService {
  if (!_authService) _authService = new AuthService();
  return _authService;
}
