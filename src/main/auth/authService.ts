import crypto from "crypto";
import fs from "fs";
import path from "path";
import { app } from "electron";
import type {
  AuthResult,
  AuthSession,
  AuthStatus,
  AuthUser,
  SignInPayload,
  SignUpPayload
} from "../../shared/auth";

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
}

interface StoredSession {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface LocalStore {
  users: StoredUser[];
  sessions: StoredSession[];
}

const SESSION_DAYS = 30;

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function normalizeEmail(value: string): string {
  return String(value || "").trim().toLowerCase();
}

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/**
 * Account service for the IRIS sign-up / sign-in experience.
 *
 * When IRIS_MONGODB_URI (or MONGODB_URI) is set, users and sessions are
 * stored in MongoDB collections `users` and `sessions`. Without a URI the
 * same API runs against a local JSON store so the desktop app remains fully
 * usable offline and during development.
 */
export class AuthService {
  private mongoClient: any = null;
  private mongoConnecting: Promise<any> | null = null;
  private mongoUri: string | null = null;
  private mongoDbName = "iris_browser";

  constructor() {
    let uri = process.env.IRIS_MONGODB_URI || process.env.MONGODB_URI || "";
    if (!uri.trim()) {
      // Optional simple config file next to the local database so the URI can
      // be configured without environment variables on Windows.
      try {
        const file = path.join(app.getPath("userData"), "mongodb-uri.txt");
        if (fs.existsSync(file)) uri = fs.readFileSync(file, "utf8").trim();
      } catch {
        // Ignore; local account store will be used.
      }
    }
    this.mongoUri = uri.trim() || null;
    this.mongoDbName = (process.env.IRIS_MONGODB_DB || "iris_browser").trim() || "iris_browser";
  }

  private get storePath(): string {
    return path.join(app.getPath("userData"), "auth-store.json");
  }

  private get sessionPath(): string {
    return path.join(app.getPath("userData"), "auth-session.json");
  }

  private readLocal(): LocalStore {
    try {
      const raw = fs.readFileSync(this.storePath, "utf8");
      const parsed = JSON.parse(raw);
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : []
      };
    } catch {
      return { users: [], sessions: [] };
    }
  }

  private writeLocal(store: LocalStore): void {
    try {
      fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
      fs.writeFileSync(this.storePath, JSON.stringify(store, null, 2), "utf8");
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

  private writeSessionToken(token: string | null): void {
    try {
      fs.mkdirSync(path.dirname(this.sessionPath), { recursive: true });
      if (!token) {
        fs.rmSync(this.sessionPath, { force: true });
      } else {
        fs.writeFileSync(this.sessionPath, JSON.stringify({ token }), "utf8");
      }
    } catch {
      // Best-effort.
    }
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

  async status(): Promise<AuthStatus> {
    if (!this.mongoUri) {
      return {
        backend: "local",
        mongoConfigured: false,
        message: "Set IRIS_MONGODB_URI to sync accounts with MongoDB."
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
        message: `MongoDB unavailable (${(error as Error).message}); using local account store.`
      };
    }
  }

  async signUp(payload: SignUpPayload): Promise<AuthResult> {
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
          passwordHash,
          passwordSalt: salt,
          createdAt: now,
          lastLoginAt: now
        };
        const inserted = await db.collection("users").insertOne(doc);
        const user: AuthUser = {
          id: String(inserted.insertedId),
          email,
          name,
          workspace,
          role: "owner",
          plan: "trial",
          createdAt: now,
          lastLoginAt: now,
          backend: "mongodb"
        };
        const session = await this.createMongoSession(db, user);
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
      lastLoginAt: now
    };
    store.users.push(stored);
    const session = this.createLocalSession(store, stored);
    this.writeLocal(store);
    this.writeSessionToken(session.token);
    return { ok: true, session };
  }

  async signIn(payload: SignInPayload): Promise<AuthResult> {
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
        const now = Date.now();
        await db.collection("users").updateOne({ _id: doc._id }, { $set: { lastLoginAt: now } });
        const user: AuthUser = {
          id: String(doc._id),
          email: doc.email,
          name: doc.name || email.split("@")[0],
          workspace: doc.workspace || "My workspace",
          role: doc.role || "owner",
          plan: doc.plan || "trial",
          createdAt: doc.createdAt || now,
          lastLoginAt: now,
          backend: "mongodb"
        };
        const session = await this.createMongoSession(db, user);
        return { ok: true, session };
      } catch (error) {
        return { ok: false, error: `Could not sign in with MongoDB: ${(error as Error).message}` };
      }
    }

    const store = this.readLocal();
    const stored = store.users.find((user) => user.email === email);
    if (!stored) return { ok: false, error: "No account found for this email." };
    const candidate = hashPassword(password, stored.passwordSalt);
    const expected = stored.passwordHash;
    const a = Buffer.from(candidate, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: "Incorrect password." };
    }
    stored.lastLoginAt = Date.now();
    const session = this.createLocalSession(store, stored);
    this.writeLocal(store);
    this.writeSessionToken(session.token);
    return { ok: true, session };
  }

  async getSession(): Promise<AuthSession | null> {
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
            return {
              token,
              expiresAt: sessionDoc.expiresAt,
              backend: "mongodb",
              user: {
                id: String(doc._id),
                email: doc.email,
                name: doc.name || doc.email.split("@")[0],
                workspace: doc.workspace || "My workspace",
                role: doc.role || "owner",
                plan: doc.plan || "trial",
                createdAt: doc.createdAt || now,
                lastLoginAt: doc.lastLoginAt,
                backend: "mongodb"
              }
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
    return {
      token,
      expiresAt: session.expiresAt,
      backend: "local",
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        workspace: user.workspace,
        role: user.role,
        plan: user.plan,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
        backend: "local"
      }
    };
  }

  async signOut(): Promise<void> {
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

  private async tryMongo(): Promise<any | null> {
    if (!this.mongoUri) return null;
    try {
      return await this.getMongoDb();
    } catch {
      return null;
    }
  }

  private async createMongoSession(db: any, user: AuthUser): Promise<AuthSession> {
    const token = crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    const expiresAt = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
    const { ObjectId } = require("mongodb");
    await db.collection("sessions").insertOne({
      token,
      userId: new ObjectId(user.id),
      email: user.email,
      createdAt: now,
      expiresAt,
      device: `${process.platform}-${process.arch}`,
      appVersion: app.getVersion()
    });
    this.writeSessionToken(token);
    return { token, user, expiresAt, backend: "mongodb" };
  }

  private createLocalSession(store: LocalStore, user: StoredUser): AuthSession {
    const token = crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    const expiresAt = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
    store.sessions = store.sessions.filter((session) => session.expiresAt > now);
    store.sessions.push({ token, userId: user.id, createdAt: now, expiresAt });
    return {
      token,
      expiresAt,
      backend: "local",
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        workspace: user.workspace,
        role: user.role,
        plan: user.plan,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
        backend: "local"
      }
    };
  }
}

let _authService: AuthService | null = null;

export function getAuthService(): AuthService {
  if (!_authService) _authService = new AuthService();
  return _authService;
}
