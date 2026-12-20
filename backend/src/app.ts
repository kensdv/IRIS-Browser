import crypto from "crypto";
import fs from "fs";
import path from "path";
import Fastify, { FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { z } from "zod";
import { loadConfig, type BackendConfig } from "./config";
import { createStore, type Store, type Filter } from "./store";
import {
  FieldCipher,
  generateTotpSecret,
  hashPassword,
  isValidLicenseKey,
  makeLicenseKey,
  normalizeLicenseKey,
  randomToken,
  sha256,
  verifyPassword,
  verifyTotp
} from "./security";
import { registerTelegramRoutes } from "./telegram";
import {
  createPurchase,
  fulfillPurchase,
  getPlan,
  getPlans,
  issueLicense,
  paymentsSummary,
  publicPurchase,
  refundPurchase,
  seedPlans
} from "./commerce";

export interface AppDeps {
  config: BackendConfig;
  store: Store;
  cipher: FieldCipher;
}

interface AuthContext {
  token: string;
  session: any;
  user: any;
  license: any | null;
  workspace: any | null;
}

const now = () => Date.now();

function publicUser(user: any, license: any | null, cipher: FieldCipher) {
  return {
    id: user._id,
    email: user.email,
    name: user.name,
    workspace: user.workspace || "",
    role: user.role || "owner",
    plan: license?.plan || user.plan || "trial",
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    backend: "mongodb" as const,
    licenseKey: license ? cipher.decrypt(license.keyEnc) || undefined : undefined,
    licenseExpiresAt: license?.expiresAt,
    totpEnabled: Boolean(user.totpEnabled)
  };
}

function publicLicense(license: any, cipher: FieldCipher) {
  if (!license) return null;
  return {
    id: license._id,
    key: cipher.decrypt(license.keyEnc),
    keyPrefix: license.keyPrefix,
    email: license.email,
    name: license.name,
    plan: license.plan,
    planId: license.planId,
    planName: license.planName,
    status: license.status,
    purchaseId: license.purchaseId,
    telegramId: license.telegramId,
    maxInstances: license.maxInstances || 1,
    expiresAt: license.expiresAt,
    paymentId: license.paymentId,
    issuedBy: license.issuedBy,
    createdAt: license.createdAt,
    lastSeenAt: license.lastSeenAt
  };
}

function publicSession(session: any, token: string, user: any, license: any, cipher: FieldCipher) {
  return {
    token,
    user: publicUser(user, license, cipher),
    expiresAt: session.expiresAt,
    backend: "mongodb" as const,
    licenseKey: license ? cipher.decrypt(license.keyEnc) || undefined : undefined,
    deviceId: session.deviceId
  };
}

function deviceFromBody(request: any, body: any) {
  const device = body?.device || {};
  const ua = String(request.headers["user-agent"] || "IRIS");
  return {
    deviceId: String(device.deviceId || request.headers["x-device-id"] || sha256(ua).slice(0, 24)),
    hostname: String(device.hostname || request.headers["x-device-name"] || "Unknown device"),
    platform: String(device.platform || "unknown"),
    appVersion: String(device.appVersion || request.headers["x-app-version"] || "")
  };
}

async function audit(deps: AppDeps, workspaceId: string | null, userId: string | null, action: string, entity: string, entityId?: string, metadata?: any) {
  await deps.store.insert("auditLogs", {
    workspaceId,
    userId,
    action,
    entity,
    entityId: entityId || null,
    metadata: metadata || {},
    createdAt: now()
  });
}

async function findLicenseByKey(store: Store, licenseKey: string) {
  const key = normalizeLicenseKey(licenseKey);
  return store.findOne("licenses", { keyHash: sha256(key) });
}

async function findActiveOtherSessions(deps: AppDeps, license: any, deviceId: string) {
  const cutoff = now() - deps.config.activeWindowMs;
  const sessions = await deps.store.find("sessions", {
    licenseId: license._id,
    revokedAt: null,
    expiresAt: { $gt: now() }
  });
  return sessions.filter(
    (session) =>
      session.deviceId !== deviceId &&
      (session.lastSeenAt || session.createdAt) > cutoff
  );
}

async function createSession(deps: AppDeps, user: any, license: any, device: any) {
  const token = randomToken(32);
  const createdAt = now();
  const expiresAt = createdAt + deps.config.sessionDays * 24 * 60 * 60 * 1000;
  const session = await deps.store.insert("sessions", {
    tokenHash: sha256(token),
    userId: user._id,
    workspaceId: user.workspaceId,
    licenseId: license?._id || null,
    deviceId: device.deviceId,
    hostname: device.hostname,
    platform: device.platform,
    appVersion: device.appVersion,
    ip: undefined,
    location: undefined,
    createdAt,
    lastSeenAt: createdAt,
    expiresAt,
    revokedAt: null
  });
  return { token, session };
}

async function ensureWorkspace(deps: AppDeps, userId: string, name: string, plan: string) {
  const createdAt = now();
  return deps.store.insert("workspaces", {
    name: name || "My workspace",
    ownerId: userId,
    plan: plan || "trial",
    createdAt,
    updatedAt: createdAt
  });
}

async function requireAuth(request: any, reply: any, deps: AppDeps): Promise<AuthContext | null> {
  const header = String(request.headers.authorization || "");
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    reply.code(401).send({ ok: false, error: "Unauthorized" });
    return null;
  }
  const session = await deps.store.findOne("sessions", {
    tokenHash: sha256(token),
    revokedAt: null
  });
  if (!session || session.expiresAt <= now()) {
    reply.code(401).send({ ok: false, error: "Session expired or revoked" });
    return null;
  }
  const user = await deps.store.findOne("users", { _id: session.userId });
  if (!user) {
    reply.code(401).send({ ok: false, error: "User not found" });
    return null;
  }
  const license = session.licenseId
    ? await deps.store.findOne("licenses", { _id: session.licenseId })
    : user.licenseId
      ? await deps.store.findOne("licenses", { _id: user.licenseId })
      : null;
  if (license) {
    if (license.status !== "active") {
      reply.code(403).send({ ok: false, error: `License ${license.status}` });
      return null;
    }
    if (license.expiresAt && license.expiresAt < now()) {
      reply.code(403).send({ ok: false, error: "License expired" });
      return null;
    }
  }
  const workspace = await deps.store.findOne("workspaces", { _id: user.workspaceId });
  return { token, session, user, license, workspace };
}

function parse(schema: z.ZodTypeAny, body: any, reply: any): any | null {
  const result = schema.safeParse(body);
  if (!result.success) {
    reply.code(400).send({
      ok: false,
      error: result.error.issues[0]?.message || "Invalid request body"
    });
    return null;
  }
  return result.data;
}

function publicBase(request: any, config: BackendConfig): string {
  if (config.publicUrl) return config.publicUrl;
  const proto = String(request.headers["x-forwarded-proto"] || request.protocol || "http").split(",")[0];
  return `${proto}://${request.headers.host}`;
}

function signStorageToken(key: string, method: string, expires: number, secret: string): string {
  return crypto.createHmac("sha256", secret).update(`${method}|${key}|${expires}`).digest("hex");
}

const DEVICE_SCHEMA = z.object({
  deviceId: z.string().optional(),
  hostname: z.string().optional(),
  platform: z.string().optional(),
  appVersion: z.string().optional()
});

const SIGNUP_SCHEMA = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2),
  workspace: z.string().optional(),
  device: DEVICE_SCHEMA.optional()
});

const LOGIN_SCHEMA = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totpCode: z.string().optional(),
  device: DEVICE_SCHEMA.optional()
});

const LICENSE_LOGIN_SCHEMA = z.object({
  licenseKey: z.string().min(8),
  totpCode: z.string().optional(),
  device: DEVICE_SCHEMA.optional()
});

const PROFILE_FIELDS = [
  "name", "note", "folderId", "tagIds", "proxyId", "fingerprintMode", "fingerprintPresetId",
  "fingerprint", "startUrl", "startUrls", "status", "icon", "storage", "expectedGeo",
  "egressMode", "archiveKey", "archiveSize", "lastLaunchedAt", "launchCount", "templateId"
];

export async function buildApp(overrides?: Partial<AppDeps>): Promise<{ app: FastifyInstance; deps: AppDeps }> {
  const config = overrides?.config || loadConfig();
  const store = overrides?.store || (await createStore(config));
  const cipher = overrides?.cipher || new FieldCipher(config.encryptionKey);
  const deps: AppDeps = { config, store, cipher };
  await seedPlans(store);

  const app = Fastify({ logger: false, bodyLimit: 8 * 1024 * 1024 });
  await app.register(cors, { origin: true });
  await app.register(rateLimit, {
    max: 600,
    timeWindow: "1 minute",
    allowList: (req) => req.url.startsWith("/health")
  });

  app.addContentTypeParser(
    ["application/octet-stream", "application/zip", "application/x-zip-compressed", "binary/octet-stream"],
    { parseAs: "buffer" },
    (_req, body, done) => done(null, body)
  );

  app.setErrorHandler((error, _request, reply) => {
    const status = (error as any).statusCode || 500;
    reply.code(status).send({ ok: false, error: (error as Error).message || "Internal server error" });
  });

  /* ------------------------------------------------------------------ */
  /* Health                                                             */
  /* ------------------------------------------------------------------ */
  app.get("/health", async () => ({
    ok: true,
    service: "iris-backend",
    store: store.kind,
    database: store.kind === "mongodb" ? config.mongoDb : config.dataFile,
    time: new Date().toISOString()
  }));

  /* ------------------------------------------------------------------ */
  /* Auth                                                               */
  /* ------------------------------------------------------------------ */
  app.post("/v1/auth/signup", async (request: any, reply) => {
    const body = parse(SIGNUP_SCHEMA, request.body, reply);
    if (!body) return;
    const email = body.email.trim().toLowerCase();
    const existing = await store.findOne("users", { email });
    if (existing) return reply.code(409).send({ ok: false, error: "An account with this email already exists." });
    const { hash, salt } = hashPassword(body.password);
    const createdAt = now();
    const userId = crypto.randomUUID();
    const workspace = await ensureWorkspace(deps, userId, body.workspace || `${body.name.split(" ")[0]}'s workspace`, "trial");
    const { license } = await issueLicense(deps, {
      email,
      name: body.name,
      plan: "trial",
      issuedBy: "signup"
    });
    const user = await store.insert("users", {
      _id: userId,
      email,
      name: body.name.trim(),
      workspace: workspace.name,
      workspaceId: workspace._id,
      role: "owner",
      plan: "trial",
      licenseId: license._id,
      licenseKeyHash: license.keyHash,
      passwordHash: hash,
      passwordSalt: salt,
      totpEnabled: false,
      totpSecretEnc: null,
      status: "active",
      createdAt,
      updatedAt: createdAt,
      lastLoginAt: createdAt
    });
    const device = deviceFromBody(request, body);
    const { token, session } = await createSession(deps, user, license, device);
    await audit(deps, workspace._id, user._id, "auth.signup", "user", user._id);
    return {
      ok: true,
      session: publicSession(session, token, user, license, cipher),
      licenseKey: cipher.decrypt(license.keyEnc)
    };
  });

  app.post("/v1/auth/license-login", async (request: any, reply) => {
    const body = parse(LICENSE_LOGIN_SCHEMA, request.body, reply);
    if (!body) return;
    if (!isValidLicenseKey(body.licenseKey)) {
      return reply.code(400).send({ ok: false, error: "Enter a valid IRIS license key (IRIS-XXXX-XXXX-XXXX)." });
    }
    const license = await findLicenseByKey(store, body.licenseKey);
    if (!license) return reply.code(404).send({ ok: false, error: "License key not found. Check the key from the Telegram bot." });
    if (license.status !== "active") return reply.code(403).send({ ok: false, error: `This license is ${license.status}.` });
    if (license.expiresAt && license.expiresAt < now()) {
      return reply.code(403).send({ ok: false, error: "This license has expired. Renew it with the Telegram bot." });
    }
    let user = await store.findOne("users", { licenseId: license._id });
    if (!user && license.email) user = await store.findOne("users", { email: String(license.email).toLowerCase() });
    const createdAt = now();
    if (!user) {
      const userId = crypto.randomUUID();
      const workspace = await ensureWorkspace(deps, userId, `${license.name || "IRIS"} workspace`, license.plan || "starter");
      user = await store.insert("users", {
        _id: userId,
        email: license.email || `${license.keyPrefix.replace(/[^A-Z0-9]/gi, "").toLowerCase()}@license.iris`,
        name: license.name || "IRIS User",
        workspace: workspace.name,
        workspaceId: workspace._id,
        role: "owner",
        plan: license.plan || "starter",
        licenseId: license._id,
        licenseKeyHash: license.keyHash,
        passwordHash: "",
        passwordSalt: "",
        totpEnabled: false,
        totpSecretEnc: null,
        status: "active",
        createdAt,
        updatedAt: createdAt,
        lastLoginAt: createdAt
      });
    }
    if (user.totpEnabled) {
      const secret = cipher.decrypt(user.totpSecretEnc);
      if (!body.totpCode) return reply.code(401).send({ ok: false, error: "Enter your 2FA code.", requires2fa: true });
      if (!verifyTotp(secret, body.totpCode)) {
        return reply.code(401).send({ ok: false, error: "Invalid 2FA code.", requires2fa: true });
      }
    }
    const device = deviceFromBody(request, body);
    const active = await findActiveOtherSessions(deps, license, device.deviceId);
    if (active.length >= Number(license.maxInstances || 1)) {
      const where = active[0]?.hostname ? ` on "${active[0].hostname}"` : " on another device";
      return reply.code(409).send({
        ok: false,
        error: `This license is already active${where}. Sign out there or end that device session in Security.`
      });
    }
    await store.updateOne("users", { _id: user._id }, { $set: { lastLoginAt: now(), updatedAt: now() } });
    await store.updateOne("licenses", { _id: license._id }, { $set: { lastSeenAt: now(), updatedAt: now() } });
    const { token, session } = await createSession(deps, user, license, device);
    await audit(deps, user.workspaceId, user._id, "auth.license_login", "license", license._id);
    return { ok: true, session: publicSession(session, token, user, license, cipher) };
  });

  app.post("/v1/auth/login", async (request: any, reply) => {
    const body = parse(LOGIN_SCHEMA, request.body, reply);
    if (!body) return;
    const email = body.email.trim().toLowerCase();
    const user = await store.findOne("users", { email });
    if (!user) return reply.code(404).send({ ok: false, error: "No account found for this email." });
    if (!verifyPassword(body.password, user.passwordHash, user.passwordSalt)) {
      return reply.code(401).send({ ok: false, error: "Incorrect password." });
    }
    if (user.totpEnabled) {
      const secret = cipher.decrypt(user.totpSecretEnc);
      if (!body.totpCode) return reply.code(401).send({ ok: false, error: "Enter your 2FA code.", requires2fa: true });
      if (!verifyTotp(secret, body.totpCode)) {
        return reply.code(401).send({ ok: false, error: "Invalid 2FA code.", requires2fa: true });
      }
    }
    const license = user.licenseId ? await store.findOne("licenses", { _id: user.licenseId }) : null;
    if (license) {
      if (license.status !== "active") return reply.code(403).send({ ok: false, error: `License ${license.status}` });
      if (license.expiresAt && license.expiresAt < now()) return reply.code(403).send({ ok: false, error: "License expired" });
    }
    const device = deviceFromBody(request, body);
    if (license) {
      const active = await findActiveOtherSessions(deps, license, device.deviceId);
      if (active.length >= Number(license.maxInstances || 1)) {
        const where = active[0]?.hostname ? ` on "${active[0].hostname}"` : " on another device";
        return reply.code(409).send({
          ok: false,
          error: `This license is already active${where}. Sign out there or end that device session in Security.`
        });
      }
    }
    await store.updateOne("users", { _id: user._id }, { $set: { lastLoginAt: now(), updatedAt: now() } });
    const { token, session } = await createSession(deps, user, license, device);
    await audit(deps, user.workspaceId, user._id, "auth.login", "user", user._id);
    return { ok: true, session: publicSession(session, token, user, license, cipher) };
  });

  app.post("/v1/auth/refresh", async (request: any, reply) => {
    const body = parse(z.object({ token: z.string().min(10) }), request.body, reply);
    if (!body) return;
    const old = await store.findOne("sessions", { tokenHash: sha256(body.token), revokedAt: null });
    if (!old || old.expiresAt <= now()) return reply.code(401).send({ ok: false, error: "Session expired" });
    const user = await store.findOne("users", { _id: old.userId });
    if (!user) return reply.code(401).send({ ok: false, error: "User not found" });
    const license = old.licenseId ? await store.findOne("licenses", { _id: old.licenseId }) : null;
    const token = randomToken(32);
    const updated = await store.updateOne(
      "sessions",
      { _id: old._id },
      { $set: { tokenHash: sha256(token), lastSeenAt: now(), expiresAt: now() + config.sessionDays * 24 * 60 * 60 * 1000 } }
    );
    return { ok: true, session: publicSession(updated, token, user, license, cipher) };
  });

  app.get("/v1/auth/me", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    return {
      ok: true,
      user: publicUser(ctx.user, ctx.license, cipher),
      workspace: ctx.workspace,
      license: publicLicense(ctx.license, cipher),
      device: {
        deviceId: ctx.session.deviceId,
        hostname: ctx.session.hostname,
        platform: ctx.session.platform,
        appVersion: ctx.session.appVersion,
        current: true
      }
    };
  });

  app.post("/v1/auth/logout", async (request: any, reply) => {
    const header = String(request.headers.authorization || "");
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return { ok: true };
    await store.updateOne("sessions", { tokenHash: sha256(token) }, { $set: { revokedAt: now() } });
    return { ok: true };
  });

  app.post("/v1/auth/heartbeat", async (request: any) => {
    const header = String(request.headers.authorization || "");
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return { valid: false, reason: "Signed out." };
    const session = await store.findOne("sessions", { tokenHash: sha256(token), revokedAt: null });
    if (!session) return { valid: false, reason: "This session was ended on another device." };
    if (session.expiresAt <= now()) return { valid: false, reason: "Session expired. Sign in again." };
    const license = session.licenseId ? await store.findOne("licenses", { _id: session.licenseId }) : null;
    if (license) {
      if (license.status !== "active") return { valid: false, reason: `License ${license.status}.` };
      if (license.expiresAt && license.expiresAt < now()) return { valid: false, reason: "License expired." };
    }
    await store.updateOne("sessions", { _id: session._id }, { $set: { lastSeenAt: now() } });
    if (license) await store.updateOne("licenses", { _id: license._id }, { $set: { lastSeenAt: now() } });
    return { valid: true };
  });

  /* ------------------------------------------------------------------ */
  /* 2FA                                                                */
  /* ------------------------------------------------------------------ */
  app.post("/v1/auth/2fa/setup", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const secret = generateTotpSecret();
    await store.updateOne(
      "users",
      { _id: ctx.user._id },
      { $set: { totpSecretEnc: cipher.encrypt(secret), totpPending: true, updatedAt: now() } }
    );
    const otpauth = `otpauth://totp/${encodeURIComponent(`IRIS Browser:${ctx.user.email}`)}?secret=${secret}&issuer=${encodeURIComponent("IRIS Browser")}&algorithm=SHA1&digits=6&period=30`;
    return { ok: true, secret, otpauth, enabled: Boolean(ctx.user.totpEnabled) };
  });

  app.post("/v1/auth/2fa/enable", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const body = parse(z.object({ code: z.string().min(6) }), request.body, reply);
    if (!body) return;
    const secret = cipher.decrypt(ctx.user.totpSecretEnc);
    if (!secret) return reply.code(400).send({ ok: false, error: "Start 2FA setup first." });
    if (!verifyTotp(secret, body.code)) return reply.code(400).send({ ok: false, error: "Invalid 6-digit code." });
    await store.updateOne(
      "users",
      { _id: ctx.user._id },
      { $set: { totpEnabled: true, totpPending: false, updatedAt: now() } }
    );
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "auth.2fa_enabled", "user", ctx.user._id);
    return { ok: true };
  });

  app.post("/v1/auth/2fa/disable", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const body = parse(z.object({ code: z.string().optional() }), request.body, reply);
    if (!body) return;
    if (ctx.user.totpEnabled) {
      const secret = cipher.decrypt(ctx.user.totpSecretEnc);
      if (!verifyTotp(secret, body.code)) return reply.code(400).send({ ok: false, error: "Invalid 6-digit code." });
    }
    await store.updateOne(
      "users",
      { _id: ctx.user._id },
      { $set: { totpEnabled: false, totpSecretEnc: null, totpPending: false, updatedAt: now() } }
    );
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "auth.2fa_disabled", "user", ctx.user._id);
    return { ok: true };
  });

  /* ------------------------------------------------------------------ */
  /* Devices                                                            */
  /* ------------------------------------------------------------------ */
  app.get("/v1/devices", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const filter: Filter = ctx.session.licenseId
      ? { licenseId: ctx.session.licenseId, revokedAt: null }
      : { userId: ctx.user._id, revokedAt: null };
    const sessions = await store.find("sessions", filter, { sort: { lastSeenAt: -1 } });
    return {
      ok: true,
      devices: sessions
        .filter((session) => session.expiresAt > now())
        .map((session) => ({
          id: session._id,
          deviceId: session.deviceId,
          hostname: session.hostname || "Unknown device",
          platform: session.platform || "Unknown",
          appVersion: session.appVersion,
          createdAt: session.createdAt,
          lastSeenAt: session.lastSeenAt || session.createdAt,
          current: session._id === ctx.session._id
        }))
    };
  });

  app.delete("/v1/devices/:id", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const id = String(request.params.id);
    const target = await store.findOne("sessions", { _id: id });
    if (!target || (target.userId !== ctx.user._id && target.licenseId !== ctx.session.licenseId)) {
      return reply.code(404).send({ ok: false, error: "Device session not found" });
    }
    await store.updateOne("sessions", { _id: id }, { $set: { revokedAt: now() } });
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "device.revoked", "session", id);
    return { ok: true, revokedCurrent: id === ctx.session._id };
  });

  /* ------------------------------------------------------------------ */
  /* Workspaces                                                         */
  /* ------------------------------------------------------------------ */
  app.get("/v1/workspaces", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const owned = await store.find("workspaces", { ownerId: ctx.user._id }, { sort: { createdAt: -1 } });
    return { ok: true, workspaces: owned, currentWorkspaceId: ctx.user.workspaceId };
  });

  app.post("/v1/workspaces", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const body = parse(z.object({ name: z.string().min(1), plan: z.string().optional() }), request.body, reply);
    if (!body) return;
    const workspace = await ensureWorkspace(deps, ctx.user._id, body.name, body.plan || ctx.license?.plan || "trial");
    return { ok: true, workspace };
  });

  app.patch("/v1/workspaces/:id", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const id = String(request.params.id);
    const workspace = await store.findOne("workspaces", { _id: id });
    if (!workspace || workspace.ownerId !== ctx.user._id) return reply.code(404).send({ ok: false, error: "Workspace not found" });
    const body = parse(z.object({ name: z.string().min(1).optional(), plan: z.string().optional() }), request.body, reply);
    if (!body) return;
    const updates: any = { updatedAt: now() };
    if (body.name) updates.name = body.name;
    if (body.plan) updates.plan = body.plan;
    const updated = await store.updateOne("workspaces", { _id: id }, { $set: updates });
    return { ok: true, workspace: updated };
  });

  /* ------------------------------------------------------------------ */
  /* Profiles                                                           */
  /* ------------------------------------------------------------------ */
  app.get("/v1/profiles", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const q: any = request.query || {};
    const filter: Filter = { workspaceId: ctx.user.workspaceId };
    if (q.folderId) filter.folderId = q.folderId;
    if (q.tagId) filter.tagIds = q.tagId;
    if (q.q) filter.name = { $regex: String(q.q) };
    const limit = Math.min(500, Math.max(1, Number(q.limit || 100)));
    const skip = Math.max(0, Number(q.skip || 0));
    const profiles = await store.find("profiles", filter, { sort: { updatedAt: -1 }, limit, skip });
    const total = await store.count("profiles", { workspaceId: ctx.user.workspaceId });
    return { ok: true, profiles, total };
  });

  app.post("/v1/profiles", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const body = request.body || {};
    if (!body.name || typeof body.name !== "string") return reply.code(400).send({ ok: false, error: "Profile name is required" });
    const createdAt = now();
    const doc: any = {
      workspaceId: ctx.user.workspaceId,
      ownerId: ctx.user._id,
      name: body.name.slice(0, 120),
      note: body.note || "",
      folderId: body.folderId || null,
      tagIds: Array.isArray(body.tagIds) ? body.tagIds : [],
      proxyId: body.proxyId || null,
      fingerprintMode: body.fingerprintMode || "preset",
      fingerprintPresetId: body.fingerprintPresetId || null,
      fingerprint: body.fingerprint || null,
      startUrl: body.startUrl || "",
      startUrls: body.startUrls || [],
      status: body.status || "active",
      icon: body.icon || null,
      storage: body.storage || {},
      expectedGeo: body.expectedGeo || null,
      egressMode: body.egressMode || "proxy",
      archiveKey: body.archiveKey || null,
      archiveSize: body.archiveSize || 0,
      launchCount: 0,
      createdAt,
      updatedAt: createdAt
    };
    const profile = await store.insert("profiles", doc);
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "profile.created", "profile", profile._id, { name: profile.name });
    return { ok: true, profile };
  });

  app.get("/v1/profiles/:id", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const profile = await store.findOne("profiles", { _id: String(request.params.id), workspaceId: ctx.user.workspaceId });
    if (!profile) return reply.code(404).send({ ok: false, error: "Profile not found" });
    return { ok: true, profile };
  });

  app.patch("/v1/profiles/:id", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const id = String(request.params.id);
    const profile = await store.findOne("profiles", { _id: id, workspaceId: ctx.user.workspaceId });
    if (!profile) return reply.code(404).send({ ok: false, error: "Profile not found" });
    const body = request.body || {};
    const updates: any = { updatedAt: now() };
    for (const key of PROFILE_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(body, key)) updates[key] = body[key];
    }
    if (updates.name) updates.name = String(updates.name).slice(0, 120);
    const updated = await store.updateOne("profiles", { _id: id }, { $set: updates });
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "profile.updated", "profile", id);
    return { ok: true, profile: updated };
  });

  app.delete("/v1/profiles/:id", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const id = String(request.params.id);
    const profile = await store.findOne("profiles", { _id: id, workspaceId: ctx.user.workspaceId });
    if (!profile) return reply.code(404).send({ ok: false, error: "Profile not found" });
    await store.deleteOne("profiles", { _id: id });
    await store.deleteMany("profileShares", { profileId: id });
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "profile.deleted", "profile", id);
    return { ok: true };
  });

  app.post("/v1/profiles/:id/archive", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const id = String(request.params.id);
    const profile = await store.findOne("profiles", { _id: id, workspaceId: ctx.user.workspaceId });
    if (!profile) return reply.code(404).send({ ok: false, error: "Profile not found" });
    const body = request.body || {};
    const key = `workspaces/${ctx.user.workspaceId}/profiles/${id}/${now()}-${randomToken(4)}.zip`;
    const expires = now() + 15 * 60 * 1000;
    const token = signStorageToken(key, "PUT", expires, config.tokenSecret);
    const uploadUrl = `${publicBase(request, config)}/v1/storage/${encodeURIComponent(key)}?method=PUT&expires=${expires}&token=${token}`;
    await store.updateOne("profiles", { _id: id }, { $set: { archiveKey: key, archiveSize: Number(body.size || 0), updatedAt: now() } });
    return { ok: true, key, uploadUrl, method: "PUT", expiresAt: expires, headers: { "Content-Type": body.contentType || "application/zip" } };
  });

  app.get("/v1/profiles/:id/archive", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const id = String(request.params.id);
    const profile = await store.findOne("profiles", { _id: id, workspaceId: ctx.user.workspaceId });
    if (!profile) return reply.code(404).send({ ok: false, error: "Profile not found" });
    if (!profile.archiveKey) return reply.code(404).send({ ok: false, error: "No archive uploaded for this profile" });
    const expires = now() + 15 * 60 * 1000;
    const token = signStorageToken(profile.archiveKey, "GET", expires, config.tokenSecret);
    const downloadUrl = `${publicBase(request, config)}/v1/storage/${encodeURIComponent(profile.archiveKey)}?method=GET&expires=${expires}&token=${token}`;
    return { ok: true, key: profile.archiveKey, downloadUrl, expiresAt: expires };
  });

  /* ------------------------------------------------------------------ */
  /* Storage (local signed URLs; swap for R2 presign in production)     */
  /* ------------------------------------------------------------------ */
  app.put("/v1/storage/*", async (request: any, reply) => {
    const key = decodeURIComponent(String(request.params["*"] || ""));
    const q: any = request.query || {};
    if (q.method !== "PUT") return reply.code(400).send({ ok: false, error: "Invalid method" });
    if (Number(q.expires) < now()) return reply.code(403).send({ ok: false, error: "Upload URL expired" });
    if (signStorageToken(key, "PUT", Number(q.expires), config.tokenSecret) !== q.token) {
      return reply.code(403).send({ ok: false, error: "Invalid upload signature" });
    }
    const safeKey = key.replace(/\\/g, "/").replace(/\.\.+/g, "");
    const target = path.join(config.storageDir, safeKey);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const payload = Buffer.isBuffer(request.body) ? request.body : Buffer.from(String(request.body || ""));
    fs.writeFileSync(target, payload);
    return { ok: true, key: safeKey, size: payload.length };
  });

  app.get("/v1/storage/*", async (request: any, reply) => {
    const key = decodeURIComponent(String(request.params["*"] || ""));
    const q: any = request.query || {};
    if (q.method !== "GET") return reply.code(400).send({ ok: false, error: "Invalid method" });
    if (Number(q.expires) < now()) return reply.code(403).send({ ok: false, error: "Download URL expired" });
    if (signStorageToken(key, "GET", Number(q.expires), config.tokenSecret) !== q.token) {
      return reply.code(403).send({ ok: false, error: "Invalid download signature" });
    }
    const safeKey = key.replace(/\\/g, "/").replace(/\.\.+/g, "");
    const target = path.join(config.storageDir, safeKey);
    if (!fs.existsSync(target)) return reply.code(404).send({ ok: false, error: "File not found" });
    const data = fs.readFileSync(target);
    reply.header("Content-Type", "application/zip");
    return reply.send(data);
  });

  /* ------------------------------------------------------------------ */
  /* Workspace resources: folders, tags, proxies, extensions, tasks     */
  /* ------------------------------------------------------------------ */
  const registerResource = (
    name: string,
    collection: string,
    fields: string[],
    options: { proxy?: boolean; onDelete?: (ctx: AuthContext, id: string) => Promise<void>; defaultSort?: Record<string, 1 | -1> } = {}
  ) => {
    app.get(`/v1/${name}`, async (request: any, reply) => {
      const ctx = await requireAuth(request, reply, deps);
      if (!ctx) return;
      const q: any = request.query || {};
      const filter: Filter = { workspaceId: ctx.user.workspaceId };
      if (q.profileId) filter.profileId = q.profileId;
      if (q.status) filter.status = q.status;
      if (q.q) filter.name = { $regex: String(q.q) };
      const list = await store.find(collection, filter, {
        sort: options.defaultSort || { updatedAt: -1 },
        limit: Math.min(500, Math.max(1, Number(q.limit || 300)))
      });
      const mapped = list.map((doc) => {
        if (!options.proxy) return doc;
        return { ...doc, password: cipher.decrypt(doc.passwordEnc) };
      });
      return { ok: true, items: mapped, [name]: mapped };
    });

    app.get(`/v1/${name}/:id`, async (request: any, reply) => {
      const ctx = await requireAuth(request, reply, deps);
      if (!ctx) return;
      const doc = await store.findOne(collection, { _id: String(request.params.id), workspaceId: ctx.user.workspaceId });
      if (!doc) return reply.code(404).send({ ok: false, error: "Not found" });
      return { ok: true, item: options.proxy ? { ...doc, password: cipher.decrypt(doc.passwordEnc) } : doc };
    });

    app.post(`/v1/${name}`, async (request: any, reply) => {
      const ctx = await requireAuth(request, reply, deps);
      if (!ctx) return;
      const body = request.body || {};
      if (fields.includes("name") && !body.name) return reply.code(400).send({ ok: false, error: "name is required" });
      const createdAt = now();
      const doc: any = { workspaceId: ctx.user.workspaceId, createdAt, updatedAt: createdAt };
      for (const key of fields) {
        if (Object.prototype.hasOwnProperty.call(body, key)) doc[key] = body[key];
      }
      if (options.proxy) {
        doc.passwordEnc = body.password ? cipher.encrypt(String(body.password)) : null;
        delete doc.password;
        if (doc.kind !== "vpn") doc.kind = doc.kind || "proxy";
      }
      const inserted = await store.insert(collection, doc);
      await audit(deps, ctx.user.workspaceId, ctx.user._id, `${name}.created`, name, inserted._id);
      return { ok: true, item: options.proxy ? { ...inserted, password: body.password || "" } : inserted };
    });

    app.patch(`/v1/${name}/:id`, async (request: any, reply) => {
      const ctx = await requireAuth(request, reply, deps);
      if (!ctx) return;
      const id = String(request.params.id);
      const existing = await store.findOne(collection, { _id: id, workspaceId: ctx.user.workspaceId });
      if (!existing) return reply.code(404).send({ ok: false, error: "Not found" });
      const body = request.body || {};
      const updates: any = { updatedAt: now() };
      for (const key of fields) {
        if (Object.prototype.hasOwnProperty.call(body, key)) updates[key] = body[key];
      }
      if (options.proxy && Object.prototype.hasOwnProperty.call(body, "password")) {
        updates.passwordEnc = body.password ? cipher.encrypt(String(body.password)) : null;
        delete updates.password;
      }
      const updated = await store.updateOne(collection, { _id: id }, { $set: updates });
      await audit(deps, ctx.user.workspaceId, ctx.user._id, `${name}.updated`, name, id);
      return { ok: true, item: options.proxy ? { ...updated, password: body.password ?? cipher.decrypt(updated.passwordEnc) } : updated };
    });

    app.delete(`/v1/${name}/:id`, async (request: any, reply) => {
      const ctx = await requireAuth(request, reply, deps);
      if (!ctx) return;
      const id = String(request.params.id);
      const existing = await store.findOne(collection, { _id: id, workspaceId: ctx.user.workspaceId });
      if (!existing) return reply.code(404).send({ ok: false, error: "Not found" });
      await store.deleteOne(collection, { _id: id });
      if (options.onDelete) await options.onDelete(ctx, id);
      await audit(deps, ctx.user.workspaceId, ctx.user._id, `${name}.deleted`, name, id);
      return { ok: true };
    });
  };

  registerResource("folders", "folders", ["name", "color", "icon", "sortOrder"], { defaultSort: { sortOrder: 1 } });
  registerResource("tags", "tags", ["name", "color"], { defaultSort: { name: 1 } });
  registerResource(
    "proxies",
    "proxies",
    [
      "label", "kind", "type", "host", "port", "username", "country", "country_code", "city",
      "timezone", "ip", "vpn_protocol", "vpn_config", "ip_change_url", "network_os",
      "last_status", "last_checked_at", "last_latency_ms"
    ],
    {
      proxy: true,
      onDelete: async (ctx, id) => {
        const profiles = await store.find("profiles", { workspaceId: ctx.user.workspaceId, proxyId: id });
        for (const profile of profiles) {
          await store.updateOne("profiles", { _id: profile._id }, { $set: { proxyId: null, updatedAt: now() } });
        }
      }
    }
  );
  registerResource("extensions", "extensions", ["name", "version", "description", "icon_url", "source", "url", "path", "auto_update", "enabled"]);
  registerResource("templates", "templates", [
    "name", "note", "icon", "os", "os_version", "screen", "fingerprint_mode", "fingerprint_preset_id",
    "fingerprint_json", "proxy_id", "proxy_ids_json", "folder_id", "tag_ids_json", "start_urls_json",
    "bookmarks_json", "storage_json", "dns", "flags", "disable_images_kb", "local_cache",
    "protect_api_delete", "password_hash", "extensions_json", "active", "sort_order"
  ]);
  registerResource("tasks", "tasks", ["profileId", "name", "description", "dueAt", "status", "resolvedAt"], {
    defaultSort: { dueAt: 1 }
  });

  /* ------------------------------------------------------------------ */
  /* Profile sharing (no-password links + roles)                        */
  /* ------------------------------------------------------------------ */
  app.post("/v1/profiles/:id/share", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const profileId = String(request.params.id);
    const profile = await store.findOne("profiles", { _id: profileId, workspaceId: ctx.user.workspaceId });
    if (!profile) return reply.code(404).send({ ok: false, error: "Profile not found" });
    const body = parse(
      z.object({
        email: z.string().email(),
        role: z.enum(["full_access", "edit", "run"]).default("run"),
        permissions: z.record(z.string(), z.boolean()).optional(),
        expiresAt: z.number().optional()
      }),
      request.body,
      reply
    );
    if (!body) return;
    const token = randomToken(24);
    const share = await store.insert("profileShares", {
      profileId,
      workspaceId: ctx.user.workspaceId,
      granteeEmail: body.email.trim().toLowerCase(),
      role: body.role,
      permissions: body.permissions || { run: true, edit: body.role !== "run", share: body.role === "full_access", delete: body.role === "full_access" },
      tokenHash: sha256(token),
      expiresAt: body.expiresAt || null,
      revokedAt: null,
      createdAt: now(),
      createdBy: ctx.user._id
    });
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "profile.shared", "profile", profileId, { email: body.email, role: body.role });
    return { ok: true, share, token, link: `${publicBase(request, config)}/share/${token}` };
  });

  app.get("/v1/profiles/:id/shares", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const profileId = String(request.params.id);
    const shares = await store.find("profileShares", { profileId, workspaceId: ctx.user.workspaceId, revokedAt: null }, { sort: { createdAt: -1 } });
    return { ok: true, shares: shares.map(({ tokenHash, ...rest }) => rest) };
  });

  app.delete("/v1/profiles/:id/shares/:shareId", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const share = await store.findOne("profileShares", {
      _id: String(request.params.shareId),
      profileId: String(request.params.id),
      workspaceId: ctx.user.workspaceId
    });
    if (!share) return reply.code(404).send({ ok: false, error: "Share not found" });
    await store.updateOne("profileShares", { _id: share._id }, { $set: { revokedAt: now() } });
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "profile.unshared", "profile", String(request.params.id));
    return { ok: true };
  });

  app.post("/v1/shares/accept", async (request: any, reply) => {
    const body = parse(z.object({ token: z.string().min(10) }), request.body, reply);
    if (!body) return;
    const share = await store.findOne("profileShares", { tokenHash: sha256(body.token), revokedAt: null });
    if (!share) return reply.code(404).send({ ok: false, error: "Share link is invalid or revoked" });
    if (share.expiresAt && share.expiresAt < now()) return reply.code(410).send({ ok: false, error: "Share link expired" });
    const profile = await store.findOne("profiles", { _id: share.profileId });
    if (!profile) return reply.code(404).send({ ok: false, error: "Profile no longer exists" });
    return { ok: true, profile, role: share.role, permissions: share.permissions };
  });

  /* ------------------------------------------------------------------ */
  /* Team & invitations (no-password invites)                           */
  /* ------------------------------------------------------------------ */
  app.get("/v1/team/members", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const members = await store.find("teamMembers", { workspaceId: ctx.user.workspaceId }, { sort: { createdAt: -1 } });
    return {
      ok: true,
      members: members.map(({ inviteTokenHash, ...rest }) => rest),
      owner: { id: ctx.user._id, email: ctx.user.email, name: ctx.user.name, role: "owner" }
    };
  });

  app.post("/v1/team/invite", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const body = parse(
      z.object({
        email: z.string().email(),
        role: z.enum(["admin", "member"]).default("member"),
        folderIds: z.array(z.string()).optional(),
        permissions: z.record(z.string(), z.boolean()).optional()
      }),
      request.body,
      reply
    );
    if (!body) return;
    const email = body.email.trim().toLowerCase();
    const existing = await store.findOne("teamMembers", { workspaceId: ctx.user.workspaceId, email, status: { $ne: "disabled" } });
    if (existing) return reply.code(409).send({ ok: false, error: "This email is already invited." });
    const token = randomToken(24);
    const member = await store.insert("teamMembers", {
      workspaceId: ctx.user.workspaceId,
      email,
      role: body.role,
      status: "invited",
      folderIds: body.folderIds || [],
      permissions: body.permissions || { run: true, edit: body.role === "admin", share: body.role === "admin", delete: false },
      inviteTokenHash: sha256(token),
      invitedBy: ctx.user._id,
      createdAt: now(),
      acceptedAt: null
    });
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "team.invited", "teamMember", member._id, { email });
    const { inviteTokenHash, ...rest } = member;
    return { ok: true, member: rest, token, link: `${publicBase(request, config)}/invite/${token}` };
  });

  app.post("/v1/team/accept", async (request: any, reply) => {
    const body = parse(z.object({ token: z.string().min(10) }), request.body, reply);
    if (!body) return;
    const member = await store.findOne("teamMembers", { inviteTokenHash: sha256(body.token) });
    if (!member) return reply.code(404).send({ ok: false, error: "Invitation not found" });
    if (member.status === "disabled") return reply.code(410).send({ ok: false, error: "Invitation revoked" });
    const updated = await store.updateOne(
      "teamMembers",
      { _id: member._id },
      { $set: { status: "active", acceptedAt: now(), updatedAt: now() } }
    );
    return { ok: true, workspaceId: updated.workspaceId, member: updated };
  });

  app.patch("/v1/team/members/:id", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const id = String(request.params.id);
    const member = await store.findOne("teamMembers", { _id: id, workspaceId: ctx.user.workspaceId });
    if (!member) return reply.code(404).send({ ok: false, error: "Member not found" });
    const body = parse(
      z.object({
        role: z.enum(["admin", "member"]).optional(),
        status: z.enum(["active", "invited", "disabled"]).optional(),
        folderIds: z.array(z.string()).optional(),
        permissions: z.record(z.string(), z.boolean()).optional()
      }),
      request.body,
      reply
    );
    if (!body) return;
    const updated = await store.updateOne("teamMembers", { _id: id }, { $set: { ...body, updatedAt: now() } });
    return { ok: true, member: updated };
  });

  app.delete("/v1/team/members/:id", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const id = String(request.params.id);
    const member = await store.findOne("teamMembers", { _id: id, workspaceId: ctx.user.workspaceId });
    if (!member) return reply.code(404).send({ ok: false, error: "Member not found" });
    await store.updateOne("teamMembers", { _id: id }, { $set: { status: "disabled", updatedAt: now() } });
    await audit(deps, ctx.user.workspaceId, ctx.user._id, "team.removed", "teamMember", id);
    return { ok: true };
  });

  /* ------------------------------------------------------------------ */
  /* Licenses (bot/admin)                                               */
  /* ------------------------------------------------------------------ */
  const requireBot = (request: any, reply: any): boolean => {
    const secret = String(request.headers["x-bot-secret"] || "");
    if (secret !== config.botSecret) {
      reply.code(401).send({ ok: false, error: "Invalid bot secret" });
      return false;
    }
    return true;
  };

  app.post("/v1/licenses/issue", async (request: any, reply) => {
    if (!requireBot(request, reply)) return;
    const body = parse(
      z.object({
        email: z.string().email().optional(),
        name: z.string().optional(),
        plan: z.string().optional(),
        maxInstances: z.number().int().min(1).optional(),
        expiresAt: z.number().optional(),
        paymentId: z.string().optional(),
        telegramId: z.string().optional(),
        issuedBy: z.string().optional()
      }),
      request.body,
      reply
    );
    if (!body) return;
    if (body.paymentId) {
      const existing = await store.findOne("licenses", { paymentId: body.paymentId });
      if (existing) return { ok: true, license: publicLicense(existing, cipher), licenseKey: cipher.decrypt(existing.keyEnc), existing: true };
    }
    const { license, key } = await issueLicense(deps, { ...body, issuedBy: body.issuedBy || "telegram-bot" });
    await audit(deps, null, null, "license.issued", "license", license._id, { plan: license.plan, email: license.email });
    return { ok: true, license: publicLicense(license, cipher), licenseKey: key };
  });

  app.get("/v1/licenses/:id", async (request: any, reply) => {
    if (!requireBot(request, reply)) return;
    const license = await store.findOne("licenses", { _id: String(request.params.id) });
    if (!license) return reply.code(404).send({ ok: false, error: "License not found" });
    return { ok: true, license: publicLicense(license, cipher) };
  });

  app.post("/v1/licenses/:id/revoke", async (request: any, reply) => {
    if (!requireBot(request, reply)) return;
    const id = String(request.params.id);
    const license = await store.findOne("licenses", { _id: id });
    if (!license) return reply.code(404).send({ ok: false, error: "License not found" });
    await store.updateOne("licenses", { _id: id }, { $set: { status: "revoked", updatedAt: now() } });
    const sessions = await store.find("sessions", { licenseId: id, revokedAt: null });
    for (const session of sessions) {
      await store.updateOne("sessions", { _id: session._id }, { $set: { revokedAt: now() } });
    }
    await audit(deps, null, null, "license.revoked", "license", id);
    return { ok: true };
  });

  /* ------------------------------------------------------------------ */
  /* Plans, purchases and payment manager                               */
  /* ------------------------------------------------------------------ */
  app.get("/v1/plans", async () => ({ ok: true, plans: await getPlans(store) }));

  app.post("/v1/plans", async (request: any, reply) => {
    if (!requireBot(request, reply)) return;
    const body = request.body || {};
    if (!body.id || !body.name) return reply.code(400).send({ ok: false, error: "id and name are required" });
    const existing = await store.findOne("plans", { id: String(body.id) });
    const doc = {
      id: String(body.id),
      name: String(body.name),
      description: String(body.description || ""),
      priceCents: Number(body.priceCents || 0),
      currency: body.currency || "USD",
      stars: Number(body.stars || 0),
      durationDays: Number(body.durationDays || 365),
      maxInstances: Math.max(1, Number(body.maxInstances || 1)),
      features: Array.isArray(body.features) ? body.features : [],
      active: body.active !== false,
      sortOrder: Number(body.sortOrder || 99),
      updatedAt: now()
    };
    const plan = existing
      ? await store.updateOne("plans", { _id: existing._id }, { $set: doc })
      : await store.insert("plans", { ...doc, createdAt: now() });
    return { ok: true, plan };
  });

  app.post("/v1/purchases", async (request: any, reply) => {
    const body = request.body || {};
    let auth: AuthContext | null = null;
    const header = String(request.headers.authorization || "");
    if (header.startsWith("Bearer ")) {
      auth = await requireAuth(request, reply, deps);
      if (!auth) return;
    }
    const plan = await getPlan(store, String(body.planId || body.plan || "standard"));
    if (!plan) return reply.code(404).send({ ok: false, error: "Plan not found" });
    const { purchase } = await createPurchase(deps, {
      planId: plan.id,
      email: body.email || auth?.user.email,
      name: body.name || auth?.user.name,
      telegramId: body.telegramId,
      chatId: body.chatId,
      provider: body.provider || "api",
      metadata: body.metadata
    });
    return { ok: true, purchase: publicPurchase(purchase, cipher), plan };
  });

  app.get("/v1/purchases", async (request: any, reply) => {
    const q: any = request.query || {};
    const header = String(request.headers.authorization || "");
    const bot = String(request.headers["x-bot-secret"] || "") === config.botSecret;
    let filter: Filter = {};
    if (!bot) {
      if (!header.startsWith("Bearer ")) return reply.code(401).send({ ok: false, error: "Unauthorized" });
      const ctx = await requireAuth(request, reply, deps);
      if (!ctx) return;
      filter = { $or: [{ email: ctx.user.email }, { telegramId: ctx.user.telegramId || "__none__" }] };
    }
    if (q.status) filter.status = String(q.status);
    if (q.planId) filter.planId = String(q.planId);
    if (q.telegramId) filter.telegramId = String(q.telegramId);
    if (q.email) filter.email = String(q.email).toLowerCase();
    const limit = Math.min(200, Math.max(1, Number(q.limit || 50)));
    const purchases = await store.find("purchases", filter, { sort: { createdAt: -1 }, limit });
    return { ok: true, purchases: purchases.map((item) => publicPurchase(item, cipher)) };
  });

  app.get("/v1/purchases/:id", async (request: any, reply) => {
    const purchase = await store.findOne("purchases", { _id: String(request.params.id) });
    if (!purchase) return reply.code(404).send({ ok: false, error: "Purchase not found" });
    const bot = String(request.headers["x-bot-secret"] || "") === config.botSecret;
    if (!bot) {
      const ctx = await requireAuth(request, reply, deps);
      if (!ctx) return;
      if (purchase.email && purchase.email !== ctx.user.email) {
        return reply.code(403).send({ ok: false, error: "Forbidden" });
      }
    }
    return { ok: true, purchase: publicPurchase(purchase, cipher) };
  });

  app.post("/v1/purchases/:id/cancel", async (request: any, reply) => {
    const purchase = await store.findOne("purchases", { _id: String(request.params.id) });
    if (!purchase) return reply.code(404).send({ ok: false, error: "Purchase not found" });
    if (purchase.status === "fulfilled" || purchase.status === "refunded") {
      return reply.code(409).send({ ok: false, error: `Purchase is already ${purchase.status}` });
    }
    const updated = await store.updateOne(
      "purchases",
      { _id: purchase._id },
      { $set: { status: "cancelled", cancelledAt: now(), updatedAt: now() } }
    );
    return { ok: true, purchase: publicPurchase(updated, cipher) };
  });

  app.post("/v1/purchases/:id/fulfill", async (request: any, reply) => {
    if (!requireBot(request, reply)) return;
    const body = request.body || {};
    try {
      const result = await fulfillPurchase(deps, String(request.params.id), {
        provider: body.provider,
        providerPaymentId: body.providerPaymentId,
        amount: body.amount,
        currency: body.currency,
        telegramId: body.telegramId,
        email: body.email,
        name: body.name
      });
      return {
        ok: true,
        purchase: publicPurchase(result.purchase, cipher),
        license: publicLicense(result.license, cipher),
        licenseKey: result.key,
        alreadyFulfilled: result.alreadyFulfilled
      };
    } catch (error) {
      return reply.code(404).send({ ok: false, error: (error as Error).message });
    }
  });

  app.post("/v1/purchases/:id/refund", async (request: any, reply) => {
    if (!requireBot(request, reply)) return;
    const body = request.body || {};
    try {
      const result = await refundPurchase(deps, String(request.params.id), body.reason || "refunded");
      return {
        ok: true,
        purchase: publicPurchase(result.purchase, cipher),
        license: result.license ? publicLicense(result.license, cipher) : null,
        alreadyRefunded: result.alreadyRefunded
      };
    } catch (error) {
      return reply.code(404).send({ ok: false, error: (error as Error).message });
    }
  });

  app.get("/v1/payments", async (request: any, reply) => {
    const q: any = request.query || {};
    const bot = String(request.headers["x-bot-secret"] || "") === config.botSecret;
    let filter: Filter = {};
    if (!bot) {
      const ctx = await requireAuth(request, reply, deps);
      if (!ctx) return;
      filter = { workspaceId: ctx.user.workspaceId };
    }
    if (q.status) filter.status = String(q.status);
    if (q.provider) filter.provider = String(q.provider);
    if (q.email) filter.email = String(q.email).toLowerCase();
    if (q.purchaseId) filter.purchaseId = String(q.purchaseId);
    const limit = Math.min(500, Math.max(1, Number(q.limit || 100)));
    const payments = await store.find("payments", filter, { sort: { createdAt: -1 }, limit });
    return { ok: true, payments };
  });

  app.get("/v1/payments/summary", async (request: any, reply) => {
    if (!requireBot(request, reply)) return;
    return { ok: true, summary: await paymentsSummary(store) };
  });

  app.post("/v1/payments", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const body = parse(
      z.object({
        provider: z.string().default("manual"),
        providerPaymentId: z.string().optional(),
        amount: z.number(),
        currency: z.string().default("USD"),
        plan: z.string().default("standard"),
        status: z.enum(["pending", "paid", "failed", "refunded"]).default("pending")
      }),
      request.body,
      reply
    );
    if (!body) return;
    const payment = await store.insert("payments", {
      workspaceId: ctx.user.workspaceId,
      userId: ctx.user._id,
      ...body,
      createdAt: now(),
      updatedAt: now()
    });
    return { ok: true, payment };
  });

  app.post("/v1/payments/webhook", async (request: any, reply) => {
    const secret = String(request.headers["x-webhook-secret"] || "");
    if (secret !== config.paymentSecret) return reply.code(401).send({ ok: false, error: "Invalid webhook secret" });
    const body = parse(
      z.object({
        provider: z.string().default("telegram"),
        providerPaymentId: z.string(),
        email: z.string().email().optional(),
        name: z.string().optional(),
        telegramId: z.string().optional(),
        amount: z.number().default(0),
        currency: z.string().default("USD"),
        plan: z.string().default("standard"),
        planId: z.string().optional(),
        purchaseId: z.string().optional(),
        status: z.enum(["pending", "paid", "failed", "refunded"]).default("paid")
      }),
      request.body,
      reply
    );
    if (!body) return;
    const existingPayment = await store.findOne("payments", { providerPaymentId: body.providerPaymentId });
    if (existingPayment?.licenseId) {
      const existingLicense = await store.findOne("licenses", { _id: existingPayment.licenseId });
      const existingPurchase = existingPayment.purchaseId
        ? await store.findOne("purchases", { _id: existingPayment.purchaseId })
        : null;
      return {
        ok: true,
        payment: existingPayment,
        purchase: publicPurchase(existingPurchase, cipher),
        license: publicLicense(existingLicense, cipher),
        licenseKey: cipher.decrypt(existingLicense?.keyEnc),
        idempotent: true
      };
    }

    let purchase: any = body.purchaseId ? await store.findOne("purchases", { _id: body.purchaseId }) : null;
    if (body.status === "refunded") {
      if (purchase) {
        const refunded = await refundPurchase(deps, purchase._id, "webhook");
        return { ok: true, purchase: publicPurchase(refunded.purchase, cipher), license: refunded.license ? publicLicense(refunded.license, cipher) : null };
      }
      const payment = existingPayment
        ? await store.updateOne("payments", { _id: existingPayment._id }, { $set: { ...body, updatedAt: now() } })
        : await store.insert("payments", { ...body, workspaceId: null, createdAt: now(), updatedAt: now() });
      return { ok: true, payment };
    }

    if (!purchase) {
      const plan = await getPlan(store, body.planId || body.plan || "standard");
      const created = await createPurchase(deps, {
        planId: plan?.id || body.plan || "standard",
        email: body.email,
        name: body.name,
        telegramId: body.telegramId,
        provider: body.provider,
        amount: body.amount,
        currency: body.currency,
        metadata: { providerPaymentId: body.providerPaymentId }
      });
      purchase = created.purchase;
    }

    if (body.status === "paid") {
      const result = await fulfillPurchase(deps, purchase._id, {
        provider: body.provider,
        providerPaymentId: body.providerPaymentId,
        amount: body.amount,
        currency: body.currency,
        telegramId: body.telegramId,
        email: body.email,
        name: body.name
      });
      return {
        ok: true,
        payment: result.payment,
        purchase: publicPurchase(result.purchase, cipher),
        license: publicLicense(result.license, cipher),
        licenseKey: result.key,
        alreadyFulfilled: result.alreadyFulfilled
      };
    }

    const payment = existingPayment
      ? await store.updateOne("payments", { _id: existingPayment._id }, { $set: { ...body, purchaseId: purchase._id, updatedAt: now() } })
      : await store.insert("payments", { ...body, purchaseId: purchase._id, workspaceId: null, createdAt: now(), updatedAt: now() });
    return { ok: true, payment, purchase: publicPurchase(purchase, cipher) };
  });

  /* ------------------------------------------------------------------ */
  /* Audit logs                                                         */
  /* ------------------------------------------------------------------ */
  app.get("/v1/audit-logs", async (request: any, reply) => {
    const ctx = await requireAuth(request, reply, deps);
    if (!ctx) return;
    const q: any = request.query || {};
    const limit = Math.min(500, Math.max(1, Number(q.limit || 100)));
    const logs = await store.find("auditLogs", { workspaceId: ctx.user.workspaceId }, { sort: { createdAt: -1 }, limit });
    return { ok: true, logs };
  });

  /* ------------------------------------------------------------------ */
  /* Telegram bot webhook                                               */
  /* ------------------------------------------------------------------ */
  registerTelegramRoutes(app, deps);

  return { app, deps };
}
