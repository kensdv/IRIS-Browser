import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { BackendConfig } from "./config";

export type Filter = Record<string, any>;
export interface FindOptions {
  sort?: Record<string, 1 | -1>;
  limit?: number;
  skip?: number;
}

export interface Store {
  kind: "mongodb" | "json";
  init(): Promise<void>;
  insert(collection: string, doc: Record<string, any>): Promise<any>;
  findOne(collection: string, filter: Filter): Promise<any | null>;
  find(collection: string, filter: Filter, options?: FindOptions): Promise<any[]>;
  updateOne(collection: string, filter: Filter, update: Record<string, any>): Promise<any | null>;
  deleteOne(collection: string, filter: Filter): Promise<boolean>;
  deleteMany(collection: string, filter: Filter): Promise<number>;
  count(collection: string, filter: Filter): Promise<number>;
  close(): Promise<void>;
}

function getPath(obj: any, key: string): any {
  if (key.includes(".")) {
    return key.split(".").reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
  }
  return obj?.[key];
}

function setPath(obj: any, key: string, value: any): void {
  const parts = key.split(".");
  let target = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (target[parts[i]] == null || typeof target[parts[i]] !== "object") target[parts[i]] = {};
    target = target[parts[i]];
  }
  target[parts[parts.length - 1]] = value;
}

function unsetPath(obj: any, key: string): void {
  const parts = key.split(".");
  let target = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (target[parts[i]] == null) return;
    target = target[parts[i]];
  }
  delete target[parts[parts.length - 1]];
}

function matchesValue(actual: any, condition: any): boolean {
  if (condition === null) return actual === null || actual === undefined;
  if (condition instanceof Date) return new Date(actual).getTime() === condition.getTime();
  if (typeof condition !== "object" || Array.isArray(condition)) {
    if (Array.isArray(actual)) return actual.includes(condition);
    return actual === condition;
  }
  for (const [op, expected] of Object.entries(condition)) {
    if (op === "$ne") {
      if (actual === expected) return false;
    } else if (op === "$gt") {
      if (!((actual as any) > (expected as any))) return false;
    } else if (op === "$gte") {
      if (!((actual as any) >= (expected as any))) return false;
    } else if (op === "$lt") {
      if (!((actual as any) < (expected as any))) return false;
    } else if (op === "$lte") {
      if (!((actual as any) <= (expected as any))) return false;
    } else if (op === "$in") {
      if (!Array.isArray(expected) || !expected.includes(actual)) return false;
    } else if (op === "$nin") {
      if (Array.isArray(expected) && expected.includes(actual)) return false;
    } else if (op === "$exists") {
      const exists = actual !== undefined;
      if (exists !== Boolean(expected)) return false;
    } else if (op === "$regex") {
      const re = expected instanceof RegExp ? expected : new RegExp(String(expected), "i");
      if (!re.test(String(actual ?? ""))) return false;
    } else if (op === "$options") {
      continue;
    } else if (op === "$not") {
      if (matchesValue(actual, expected)) return false;
    } else if (op === "$elemMatch") {
      if (!Array.isArray(actual) || !actual.some((item) => matchesValue(item, expected))) return false;
    } else {
      // Nested plain object equality
      if (JSON.stringify(actual) !== JSON.stringify(condition)) return false;
      break;
    }
  }
  return true;
}

export function matchesFilter(doc: any, filter: Filter = {}): boolean {
  if (!filter) return true;
  for (const [key, condition] of Object.entries(filter)) {
    if (key === "$or") {
      if (!Array.isArray(condition) || !condition.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === "$and") {
      if (!Array.isArray(condition) || !condition.every((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    const actual = getPath(doc, key);
    if (!matchesValue(actual, condition)) return false;
  }
  return true;
}

function applyUpdate(doc: any, update: Record<string, any>): any {
  const next = JSON.parse(JSON.stringify(doc));
  for (const [op, value] of Object.entries(update)) {
    if (op === "$set") {
      for (const [key, val] of Object.entries(value || {})) setPath(next, key, val);
    } else if (op === "$unset") {
      for (const key of Object.keys(value || {})) unsetPath(next, key);
    } else if (op === "$inc") {
      for (const [key, val] of Object.entries(value || {})) {
        setPath(next, key, Number(getPath(next, key) || 0) + Number(val));
      }
    } else if (op === "$push") {
      for (const [key, val] of Object.entries(value || {})) {
        const arr = getPath(next, key);
        const items = Array.isArray(arr) ? [...arr] : [];
        if (val && typeof val === "object" && "$each" in val) items.push(...(val as any).$each);
        else items.push(val);
        setPath(next, key, items);
      }
    } else if (op === "$pull") {
      for (const [key, val] of Object.entries(value || {})) {
        const arr = getPath(next, key);
        if (Array.isArray(arr)) setPath(next, key, arr.filter((item) => !matchesValue(item, val)));
      }
    } else if (!op.startsWith("$")) {
      setPath(next, op, value);
    }
  }
  return next;
}

/** File-backed store used when MONGODB_URI is not configured. Good for dev/tests. */
export class JsonStore implements Store {
  kind = "json" as const;
  private data: Record<string, any[]> = {};
  private loaded = false;

  constructor(private file: string) {}

  async init(): Promise<void> {
    try {
      if (fs.existsSync(this.file)) {
        this.data = JSON.parse(fs.readFileSync(this.file, "utf8")) || {};
      }
    } catch {
      this.data = {};
    }
    this.loaded = true;
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), "utf8");
    } catch {
      // Best effort.
    }
  }

  private coll(name: string): any[] {
    if (!this.loaded) throw new Error("Store not initialized");
    if (!this.data[name]) this.data[name] = [];
    return this.data[name];
  }

  async insert(collection: string, doc: Record<string, any>): Promise<any> {
    const next = { ...doc, _id: doc._id || crypto.randomUUID() };
    this.coll(collection).push(JSON.parse(JSON.stringify(next)));
    this.persist();
    return JSON.parse(JSON.stringify(next));
  }

  async findOne(collection: string, filter: Filter): Promise<any | null> {
    const found = this.coll(collection).find((doc) => matchesFilter(doc, filter));
    return found ? JSON.parse(JSON.stringify(found)) : null;
  }

  async find(collection: string, filter: Filter, options: FindOptions = {}): Promise<any[]> {
    let list = this.coll(collection).filter((doc) => matchesFilter(doc, filter));
    if (options.sort) {
      const entries = Object.entries(options.sort);
      list = [...list].sort((a, b) => {
        for (const [key, dir] of entries) {
          const av = getPath(a, key);
          const bv = getPath(b, key);
          if (av === bv) continue;
          if (av == null) return 1;
          if (bv == null) return -1;
          return (av < bv ? -1 : 1) * dir;
        }
        return 0;
      });
    }
    if (options.skip) list = list.slice(options.skip);
    if (options.limit != null) list = list.slice(0, options.limit);
    return list.map((doc) => JSON.parse(JSON.stringify(doc)));
  }

  async updateOne(collection: string, filter: Filter, update: Record<string, any>): Promise<any | null> {
    const list = this.coll(collection);
    const idx = list.findIndex((doc) => matchesFilter(doc, filter));
    if (idx < 0) return null;
    const next = applyUpdate(list[idx], update);
    list[idx] = JSON.parse(JSON.stringify(next));
    this.persist();
    return JSON.parse(JSON.stringify(next));
  }

  async deleteOne(collection: string, filter: Filter): Promise<boolean> {
    const list = this.coll(collection);
    const idx = list.findIndex((doc) => matchesFilter(doc, filter));
    if (idx < 0) return false;
    list.splice(idx, 1);
    this.persist();
    return true;
  }

  async deleteMany(collection: string, filter: Filter): Promise<number> {
    const list = this.coll(collection);
    const before = list.length;
    this.data[collection] = list.filter((doc) => !matchesFilter(doc, filter));
    const removed = before - this.data[collection].length;
    if (removed > 0) this.persist();
    return removed;
  }

  async count(collection: string, filter: Filter): Promise<number> {
    return this.coll(collection).filter((doc) => matchesFilter(doc, filter)).length;
  }

  async close(): Promise<void> {
    this.persist();
  }
}

export class MongoStore implements Store {
  kind = "mongodb" as const;
  private client: any;
  private db: any;

  constructor(private uri: string, private dbName: string) {}

  async init(): Promise<void> {
    const { MongoClient } = require("mongodb");
    this.client = new MongoClient(this.uri, {
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000
    });
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    await this.ensureIndexes();
  }

  private async ensureIndexes(): Promise<void> {
    const idx = async (collection: string, keys: any, options: any = {}) => {
      try {
        await this.db.collection(collection).createIndex(keys, options);
      } catch {
        // Index creation is best-effort when data already conflicts.
      }
    };
    await idx("users", { email: 1 }, { unique: true });
    await idx("users", { licenseKeyHash: 1 }, { sparse: true });
    await idx("users", { workspaceId: 1 });
    await idx("workspaces", { ownerId: 1 });
    await idx("licenses", { keyHash: 1 }, { unique: true });
    await idx("licenses", { email: 1 });
    await idx("licenses", { paymentId: 1 }, { sparse: true });
    await idx("sessions", { tokenHash: 1 }, { unique: true });
    await idx("sessions", { licenseId: 1, deviceId: 1, lastSeenAt: -1 });
    await idx("sessions", { userId: 1 });
    await idx("sessions", { expiresAt: 1 }, { expireAfterSeconds: 0 });
    await idx("profiles", { workspaceId: 1, updatedAt: -1 });
    await idx("profiles", { workspaceId: 1, folderId: 1 });
    await idx("proxies", { workspaceId: 1 });
    await idx("folders", { workspaceId: 1 });
    await idx("tags", { workspaceId: 1 });
    await idx("tasks", { workspaceId: 1, dueAt: 1 });
    await idx("extensions", { workspaceId: 1 });
    await idx("templates", { workspaceId: 1 });
    await idx("profileShares", { tokenHash: 1 }, { unique: true });
    await idx("profileShares", { profileId: 1, workspaceId: 1 });
    await idx("teamMembers", { workspaceId: 1, email: 1 });
    await idx("payments", { workspaceId: 1, createdAt: -1 });
    await idx("payments", { providerPaymentId: 1 }, { sparse: true });
    await idx("auditLogs", { workspaceId: 1, createdAt: -1 });
  }

  private coll(name: string): any {
    return this.db.collection(name);
  }

  private normalize(doc: any): any {
    return doc ? { ...doc, _id: String(doc._id) } : null;
  }

  async insert(collection: string, doc: Record<string, any>): Promise<any> {
    const next = { ...doc, _id: doc._id || crypto.randomUUID() };
    await this.coll(collection).insertOne(next);
    return { ...next };
  }

  async findOne(collection: string, filter: Filter): Promise<any | null> {
    return this.normalize(await this.coll(collection).findOne(filter));
  }

  async find(collection: string, filter: Filter, options: FindOptions = {}): Promise<any[]> {
    let cursor = this.coll(collection).find(filter);
    if (options.sort) cursor = cursor.sort(options.sort);
    if (options.skip) cursor = cursor.skip(options.skip);
    if (options.limit != null) cursor = cursor.limit(options.limit);
    const docs = await cursor.toArray();
    return docs.map((doc: any) => this.normalize(doc));
  }

  async updateOne(collection: string, filter: Filter, update: Record<string, any>): Promise<any | null> {
    const result = await this.coll(collection).findOneAndUpdate(filter, update, {
      returnDocument: "after"
    });
    if (result && result.value !== undefined) return this.normalize(result.value);
    return this.normalize(result);
  }

  async deleteOne(collection: string, filter: Filter): Promise<boolean> {
    const result = await this.coll(collection).deleteOne(filter);
    return result.deletedCount > 0;
  }

  async deleteMany(collection: string, filter: Filter): Promise<number> {
    const result = await this.coll(collection).deleteMany(filter);
    return result.deletedCount;
  }

  async count(collection: string, filter: Filter): Promise<number> {
    return this.coll(collection).countDocuments(filter);
  }

  async close(): Promise<void> {
    if (this.client) await this.client.close();
  }
}

export async function createStore(config: BackendConfig): Promise<Store> {
  if (config.mongoUri) {
    const store = new MongoStore(config.mongoUri, config.mongoDb);
    await store.init();
    return store;
  }
  const store = new JsonStore(config.dataFile);
  await store.init();
  return store;
}
