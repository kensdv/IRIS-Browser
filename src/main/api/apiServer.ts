import http from "http";
import { BrowserService, RunningInstance } from "../browser";
import { CookieParser } from "../cookies";
import { ProxyService } from "../proxy";
import { WalletVaultService } from "../wallets";
import {
  profilesRepository,
  foldersRepository,
  tagsRepository,
  proxiesRepository,
  cookiesRepository,
  logRepository,
  templatesRepository,
  tasksRepository,
  extensionsRepository,
  apiTokensRepository
} from "../db/repositories";
import type {
  Profile,
  CreateProfile,
  UpdateProfile,
  CreateFolder,
  UpdateFolder,
  CreateTag,
  UpdateTag,
  CreateProxy,
  UpdateProxy,
  CreateTemplate,
  CreateTask,
  CreateExtension
} from "@shared/database";
import type { ParsedCookie } from "@shared/cookies";
import type { Fingerprint, FingerprintMode } from "@shared/fingerprint";

const API_VERSION = "v1";
const SOFTWARE_VERSION = "1.0.0";
const RATE_LIMIT_MAX = 120;
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_BODY_BYTES = 5 * 1024 * 1024;

/**
 * Profiles created through the one-time endpoint are ephemeral. This set lives
 * at module scope so every ApiServer instance shares the same lifecycle.
 */
const oneTimeProfileIds = new Set<string>();

class HttpError extends Error {
  status: number;
  details?: Record<string, unknown>;

  constructor(status: number, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}

const PROFILE_FIELDS = [
  "name",
  "note",
  "folder_id",
  "status",
  "fingerprint_mode",
  "fingerprint_preset_id",
  "fingerprint_json",
  "proxy_id",
  "start_url",
  "source_browser",
  "source_os",
  "machine_hostname",
  "imported_at",
  "egress_mode",
  "expected_geo_json",
  "egress_warning_disabled",
  "icon",
  "start_urls_json",
  "bookmarks_json",
  "storage_json",
  "dns",
  "flags",
  "disable_images_kb",
  "local_cache",
  "protect_api_delete",
  "password_hash",
  "password_protected",
  "template_id",
  "pinned_tag_id",
  "extensions_json"
] as const;

const PROFILE_JSON_FIELDS = [
  "fingerprint_json",
  "expected_geo_json",
  "start_urls_json",
  "bookmarks_json",
  "storage_json",
  "extensions_json"
] as const;

const FOLDER_FIELDS = ["name", "color", "sort_order", "allow_move_without_access"] as const;
const TAG_FIELDS = ["name", "color"] as const;
const PROXY_FIELDS = [
  "label",
  "type",
  "host",
  "port",
  "username",
  "password",
  "kind",
  "ip",
  "country",
  "country_code",
  "city",
  "isp",
  "connection_type",
  "timezone",
  "network_fingerprint",
  "udp",
  "ip_change_url",
  "vpn_protocol",
  "vpn_config",
  "network_os"
] as const;
const TEMPLATE_FIELDS = [
  "name",
  "note",
  "icon",
  "os",
  "os_version",
  "screen",
  "fingerprint_mode",
  "fingerprint_preset_id",
  "fingerprint_json",
  "proxy_id",
  "proxy_ids_json",
  "folder_id",
  "tag_ids_json",
  "start_urls_json",
  "bookmarks_json",
  "storage_json",
  "dns",
  "flags",
  "disable_images_kb",
  "local_cache",
  "protect_api_delete",
  "password_hash",
  "extensions_json",
  "active",
  "sort_order"
] as const;
const TASK_FIELDS = ["name", "description", "due_at", "status"] as const;
const EXTENSION_FIELDS = [
  "name",
  "version",
  "description",
  "icon_url",
  "source",
  "url",
  "path",
  "auto_update"
] as const;

export class ApiServer {
  private server: http.Server | null = null;
  private port: number;
  private token: string;
  private browserService: BrowserService;
  private startedAt: number = Date.now();
  private rateLimits = new Map<string, { count: number; resetAt: number }>();
  private readonly cookieParser = new CookieParser();
  private readonly proxyService = new ProxyService();
  private readonly walletVaultService = new WalletVaultService(() => undefined);

  constructor(port: number, token: string, browserService?: BrowserService) {
    this.port = port;
    this.token = token;
    this.browserService = browserService ?? new BrowserService();

    // One-time profiles are purged as soon as their browser process exits.
    this.browserService.on("status", (event: { profileId: string; status: string }) => {
      if (event.status === "stopped" || event.status === "crashed") {
        this.purgeOneTimeProfile(event.profileId);
      }
    });
  }

  start(): void {
    if (this.server) {
      return;
    }

    this.startedAt = Date.now();
    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    this.server.listen(this.port, "127.0.0.1", () => {
      console.log(`[IRIS] API server listening on http://127.0.0.1:${this.port}`);
    });
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
      console.log("[IRIS] API server stopped");
    }
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    this.applyCors(req, res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const authHeader = req.headers.authorization;
    const hasAuthHeader = Boolean(authHeader);
    const token = this.authenticate(req);

    if (!token) {
      this.sendJson(res, 401, { error: hasAuthHeader ? "Invalid token" : "Unauthorized" });
      return;
    }

    if (!this.enforceRateLimit(token, res)) {
      return;
    }

    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
      await this.route(req, res, url);
    } catch (error) {
      if (error instanceof HttpError) {
        this.sendJson(res, error.status, { error: error.message, ...(error.details || {}) });
        return;
      }
      this.sendJson(res, 500, { error: (error as Error).message || "Internal server error" });
    }
  }

  private applyCors(req: http.IncomingMessage, res: http.ServerResponse): void {
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Max-Age", "86400");
  }

  private authenticate(req: http.IncomingMessage): string | null {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return null;
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      return null;
    }

    if (token === this.token) {
      return token;
    }

    // Also accept tokens created through the api_tokens table. The settings
    // token remains the primary token for backwards compatibility.
    try {
      const stored = apiTokensRepository.list().find((item) => item.token === token);
      if (stored) {
        apiTokensRepository.touch(stored.id);
        return token;
      }
    } catch {
      // The database may not be ready during very early startup.
    }

    return null;
  }

  private enforceRateLimit(token: string, res: http.ServerResponse): boolean {
    const now = Date.now();
    const entry = this.rateLimits.get(token);

    if (!entry || now >= entry.resetAt) {
      this.rateLimits.set(token, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
      return true;
    }

    if (entry.count >= RATE_LIMIT_MAX) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      this.sendJson(res, 429, {
        error: "Rate limit exceeded",
        limit: RATE_LIMIT_MAX,
        windowMs: RATE_LIMIT_WINDOW_MS,
        retryAfter
      });
      return false;
    }

    entry.count += 1;
    return true;
  }

  private async route(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length < 3 || segments[0] !== "api" || segments[1] !== API_VERSION) {
      throw new HttpError(404, "Not found");
    }

    const resource = segments[2];
    const id = segments[3];
    const sub = segments[4];
    const extra = segments[5];
    const method = req.method || "GET";

    switch (resource) {
      case "status":
        this.assertMethod(method, "GET");
        await this.handleStatus(req, res);
        return;
      case "health":
        this.assertMethod(method, "GET");
        await this.handleHealth(req, res);
        return;
      case "profiles":
        await this.handleProfilesRoute(req, res, url, id, sub, extra);
        return;
      case "folders":
        await this.handleFoldersRoute(req, res, id);
        return;
      case "tags":
        await this.handleTagsRoute(req, res, id);
        return;
      case "proxies":
        await this.handleProxiesRoute(req, res, id, sub);
        return;
      case "templates":
        await this.handleTemplatesRoute(req, res, id, sub);
        return;
      case "tasks":
        await this.handleTasksRoute(req, res, url, id, sub);
        return;
      case "extensions":
        await this.handleExtensionsRoute(req, res, id);
        return;
      case "wallet_vault":
        await this.handleWalletVaultRoute(req, res, url);
        return;
      default:
        throw new HttpError(404, "Not found");
    }
  }

  private async handleWalletVaultRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL
  ): Promise<void> {
    const method = req.method || "GET";
    if (method === "GET") {
      const profileId = String(url.searchParams.get("profileId") || "").trim();
      if (!profileId) throw new HttpError(400, "profileId is required");
      this.sendJson(res, 200, { wallets: this.walletVaultService.list(profileId) });
      return;
    }
    this.assertMethod(method, "POST");
    const body = this.asObject(await this.readJsonBody(req));
    const profileId = String(body.profileId || "").trim();
    if (!profileId) throw new HttpError(400, "profileId is required");
    const extensionId = body.extensionId ? String(body.extensionId).trim() : "";
    const password = body.password !== undefined ? String(body.password) : undefined;
    const wordlist = body.wordlist !== undefined ? String(body.wordlist) : "";
    try {
      if (extensionId && password !== undefined) {
        const result = await this.walletVaultService.decrypt(profileId, extensionId, password);
        this.sendJson(res, 200, { result });
        return;
      }
      if (extensionId) {
        const result = await this.walletVaultService.extract(profileId, extensionId);
        this.sendJson(res, 200, { result });
        return;
      }
      if (body.decrypt === true || wordlist) {
        const requestId = String(body.requestId || `api-wallet-${Date.now()}`);
        const result = await this.walletVaultService.decryptAll(profileId, wordlist, requestId, () => {});
        this.sendJson(res, 200, { result });
        return;
      }
      this.sendJson(res, 200, { wallets: this.walletVaultService.list(profileId) });
    } catch (error) {
      throw new HttpError(400, (error as Error).message || "Wallet vault request failed");
    }
  }

  /** Accept proxy payloads that put scheme/host:port in the host field. */
  private normalizeProxyPayload<T extends { type?: string; host?: string; port?: number }>(data: T): T {
    if (!data || typeof data !== "object") return data;
    const host = String(data.host || "").trim();
    const schemeMatch = host.match(/^(socks5|socks4|socks|http|https|ssh):\/\/(.+)$/i);
    if (schemeMatch) {
      data.host = schemeMatch[2];
      if (!data.type) (data as any).type = schemeMatch[1].toLowerCase() === "socks" ? "socks5" : schemeMatch[1].toLowerCase();
    }
    const portText = String(data.port ?? "");
    if (!/^\d{1,5}$/.test(portText)) {
      const match = String(data.host || "").match(/^(.+?):(\d{1,5})$/);
      if (match) {
        data.host = match[1];
        (data as any).port = Number(match[2]);
      }
    } else {
      (data as any).port = Number(data.port);
    }
    return data;
  }

  private async handleProfilesRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    id?: string,
    sub?: string,
    extra?: string
  ): Promise<void> {
    const method = req.method || "GET";

    if (!id) {
      if (method === "GET") {
        await this.handleListProfiles(req, res, url);
        return;
      }
      if (method === "POST") {
        await this.handleCreateProfile(req, res);
        return;
      }
      throw new HttpError(404, "Not found");
    }

    if (id === "batch") {
      this.assertMethod(method, "POST");
      await this.handleBatchProfiles(req, res);
      return;
    }

    if (id === "one-time") {
      this.assertMethod(method, "POST");
      await this.handleOneTimeProfile(req, res);
      return;
    }

    if (!sub) {
      if (method === "GET") {
        await this.handleGetProfile(req, res, id);
        return;
      }
      if (method === "PATCH") {
        await this.handleUpdateProfile(req, res, id);
        return;
      }
      if (method === "DELETE") {
        await this.handleDeleteProfile(req, res, url, id);
        return;
      }
      throw new HttpError(404, "Not found");
    }

    if (sub === "start") {
      this.assertMethod(method, "POST");
      await this.handleStartProfile(req, res, id);
      return;
    }

    if (sub === "stop") {
      this.assertMethod(method, "POST");
      await this.handleStopProfile(req, res, id);
      return;
    }

    if (sub === "ws") {
      this.assertMethod(method, "GET");
      await this.handleGetWsEndpoint(req, res, id);
      return;
    }

    if (sub === "clone") {
      this.assertMethod(method, "POST");
      await this.handleCloneProfile(req, res, id);
      return;
    }

    if (sub === "cookies") {
      if (extra === "export") {
        this.assertMethod(method, "GET");
        await this.handleExportCookies(req, res, url, id);
        return;
      }
      if (method === "GET") {
        await this.handleGetCookies(req, res, id);
        return;
      }
      if (method === "PUT") {
        await this.handlePutCookies(req, res, url, id);
        return;
      }
      throw new HttpError(404, "Not found");
    }

    throw new HttpError(404, "Not found");
  }

  private async handleFoldersRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    id?: string
  ): Promise<void> {
    const method = req.method || "GET";

    if (!id) {
      if (method === "GET") {
        this.sendJson(res, 200, { folders: foldersRepository.list() });
        return;
      }
      if (method === "POST") {
        const body = this.asObject(await this.readJsonBody(req));
        const name = this.requireString(body.name, "name");
        const data = this.pickFields(body, FOLDER_FIELDS) as unknown as CreateFolder;
        data.name = name;
        const folder = foldersRepository.create(data);
        logRepository.add(null, "folder_created", `Created folder: ${folder.name}`);
        this.sendJson(res, 201, { folder });
        return;
      }
      throw new HttpError(404, "Not found");
    }

    const folder = foldersRepository.getById(id);
    if (!folder) {
      throw new HttpError(404, "Folder not found");
    }

    if (method === "PATCH") {
      const body = this.asObject(await this.readJsonBody(req));
      if (Object.prototype.hasOwnProperty.call(body, "name")) {
        this.requireString(body.name, "name");
      }
      const data = this.pickFields(body, FOLDER_FIELDS) as unknown as UpdateFolder;
      this.sendJson(res, 200, { folder: foldersRepository.update(id, data) });
      return;
    }

    if (method === "DELETE") {
      foldersRepository.delete(id);
      logRepository.add(null, "folder_deleted", `Deleted folder: ${folder.name}`);
      this.sendJson(res, 200, { success: true });
      return;
    }

    throw new HttpError(404, "Not found");
  }

  private async handleTagsRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    id?: string
  ): Promise<void> {
    const method = req.method || "GET";

    if (!id) {
      if (method === "GET") {
        this.sendJson(res, 200, { tags: tagsRepository.list() });
        return;
      }
      if (method === "POST") {
        const body = this.asObject(await this.readJsonBody(req));
        const name = this.requireString(body.name, "name");
        const data = this.pickFields(body, TAG_FIELDS) as unknown as CreateTag;
        data.name = name;
        const tag = tagsRepository.create(data);
        logRepository.add(null, "tag_created", `Created tag: ${tag.name}`);
        this.sendJson(res, 201, { tag });
        return;
      }
      throw new HttpError(404, "Not found");
    }

    const tag = tagsRepository.getById(id);
    if (!tag) {
      throw new HttpError(404, "Tag not found");
    }

    if (method === "PATCH") {
      const body = this.asObject(await this.readJsonBody(req));
      if (Object.prototype.hasOwnProperty.call(body, "name")) {
        this.requireString(body.name, "name");
      }
      const data = this.pickFields(body, TAG_FIELDS) as unknown as UpdateTag;
      this.sendJson(res, 200, { tag: tagsRepository.update(id, data) });
      return;
    }

    if (method === "DELETE") {
      tagsRepository.delete(id);
      logRepository.add(null, "tag_deleted", `Deleted tag: ${tag.name}`);
      this.sendJson(res, 200, { success: true });
      return;
    }

    throw new HttpError(404, "Not found");
  }

  private async handleProxiesRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    id?: string,
    sub?: string
  ): Promise<void> {
    const method = req.method || "GET";

    if (!id) {
      if (method === "GET") {
        this.sendJson(res, 200, { proxies: proxiesRepository.list() });
        return;
      }
      if (method === "POST") {
        const body = this.asObject(await this.readJsonBody(req));
        const data = this.normalizeProxyPayload(
          this.pickFields(body, PROXY_FIELDS) as unknown as CreateProxy
        );
        this.validateProxy(data, true);
        const proxy = proxiesRepository.create(data);
        logRepository.add(null, "proxy_added", `Added proxy: ${proxy.label}`);
        this.sendJson(res, 201, { proxy });
        return;
      }
      throw new HttpError(404, "Not found");
    }

    const proxy = proxiesRepository.getById(id);
    if (!proxy) {
      throw new HttpError(404, "Proxy not found");
    }

    if (sub === "check") {
      this.assertMethod(method, "POST");
      const result = await this.proxyService.checkProxy(proxy);
      proxiesRepository.updateStatus(id, result.success ? "working" : "not_working");
      this.sendJson(res, 200, { result });
      return;
    }

    if (sub) {
      throw new HttpError(404, "Not found");
    }

    if (method === "PATCH") {
      const body = this.asObject(await this.readJsonBody(req));
      const data = this.normalizeProxyPayload(
        this.pickFields(body, PROXY_FIELDS) as unknown as UpdateProxy
      );
      this.validateProxy(data, false);
      this.sendJson(res, 200, { proxy: proxiesRepository.update(id, data) });
      return;
    }

    if (method === "DELETE") {
      proxiesRepository.delete(id);
      logRepository.add(null, "proxy_deleted", `Deleted proxy: ${proxy.label}`);
      this.sendJson(res, 200, { success: true });
      return;
    }

    throw new HttpError(404, "Not found");
  }

  private async handleTemplatesRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    id?: string,
    sub?: string
  ): Promise<void> {
    const method = req.method || "GET";

    if (!id) {
      if (method === "GET") {
        this.sendJson(res, 200, { templates: templatesRepository.list() });
        return;
      }
      if (method === "POST") {
        const body = this.asObject(await this.readJsonBody(req));
        const name = this.requireString(body.name, "name");
        const data = this.pickFields(body, TEMPLATE_FIELDS) as unknown as CreateTemplate;
        data.name = name;
        const template = templatesRepository.create(data);
        this.sendJson(res, 201, { template });
        return;
      }
      throw new HttpError(404, "Not found");
    }

    const template = templatesRepository.getById(id);
    if (!template) {
      throw new HttpError(404, "Template not found");
    }

    if (sub === "activate") {
      this.assertMethod(method, "POST");
      templatesRepository.setActive(id, true);
      this.sendJson(res, 200, { template: templatesRepository.getById(id) });
      return;
    }

    if (sub) {
      throw new HttpError(404, "Not found");
    }

    if (method === "PATCH") {
      const body = this.asObject(await this.readJsonBody(req));
      if (Object.prototype.hasOwnProperty.call(body, "name")) {
        this.requireString(body.name, "name");
      }
      const data = this.pickFields(body, TEMPLATE_FIELDS) as unknown as Partial<CreateTemplate>;
      this.sendJson(res, 200, { template: templatesRepository.update(id, data) });
      return;
    }

    if (method === "DELETE") {
      templatesRepository.delete(id);
      this.sendJson(res, 200, { success: true });
      return;
    }

    throw new HttpError(404, "Not found");
  }

  private async handleTasksRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    id?: string,
    sub?: string
  ): Promise<void> {
    const method = req.method || "GET";

    if (!id) {
      if (method === "GET") {
        const profileId = url.searchParams.get("profile_id") || undefined;
        this.sendJson(res, 200, { tasks: tasksRepository.list(profileId) });
        return;
      }
      if (method === "POST") {
        const body = this.asObject(await this.readJsonBody(req));
        const profileId = this.requireString(body.profile_id, "profile_id");
        if (!profilesRepository.getById(profileId)) {
          throw new HttpError(404, "Profile not found");
        }
        const data: CreateTask = {
          profile_id: profileId,
          name: this.requireString(body.name, "name"),
          description: body.description === undefined || body.description === null
            ? undefined
            : String(body.description),
          due_at: this.parseTimestamp(body.due_at, "due_at")
        };
        const task = tasksRepository.create(data);
        this.sendJson(res, 201, { task });
        return;
      }
      throw new HttpError(404, "Not found");
    }

    const task = tasksRepository.getById(id);
    if (!task) {
      throw new HttpError(404, "Task not found");
    }

    if (sub === "resolve") {
      this.assertMethod(method, "POST");
      tasksRepository.resolve(id);
      this.sendJson(res, 200, { task: tasksRepository.getById(id) });
      return;
    }

    if (sub) {
      throw new HttpError(404, "Not found");
    }

    if (method === "PATCH") {
      const body = this.asObject(await this.readJsonBody(req));
      const data = this.pickFields(body, TASK_FIELDS) as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(data, "due_at")) {
        data.due_at = this.parseTimestamp(data.due_at, "due_at");
      }
      if (Object.prototype.hasOwnProperty.call(data, "status")) {
        const status = String(data.status);
        if (!["upcoming", "triggered", "resolved"].includes(status)) {
          throw new HttpError(400, "status must be one of upcoming, triggered, resolved");
        }
      }
      if (Object.prototype.hasOwnProperty.call(data, "name")) {
        this.requireString(data.name, "name");
      }
      this.sendJson(res, 200, {
        task: tasksRepository.update(id, data as Partial<CreateTask> & { status?: "upcoming" | "triggered" | "resolved" })
      });
      return;
    }

    if (method === "DELETE") {
      tasksRepository.delete(id);
      this.sendJson(res, 200, { success: true });
      return;
    }

    throw new HttpError(404, "Not found");
  }

  private async handleExtensionsRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    id?: string
  ): Promise<void> {
    const method = req.method || "GET";

    if (!id) {
      if (method === "GET") {
        this.sendJson(res, 200, { extensions: extensionsRepository.list() });
        return;
      }
      if (method === "POST") {
        const body = this.asObject(await this.readJsonBody(req));
        const data = this.pickFields(body, EXTENSION_FIELDS) as unknown as CreateExtension;
        this.validateExtension(data);
        const extension = extensionsRepository.create(data);
        this.sendJson(res, 201, { extension });
        return;
      }
      throw new HttpError(404, "Not found");
    }

    const extension = extensionsRepository.getById(id);
    if (!extension) {
      throw new HttpError(404, "Extension not found");
    }

    if (method === "DELETE") {
      extensionsRepository.delete(id);
      this.sendJson(res, 200, { success: true });
      return;
    }

    throw new HttpError(404, "Not found");
  }

  private async handleStatus(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const instances = this.browserService.getAllInstances();
    this.sendJson(res, 200, {
      status: "running",
      version: SOFTWARE_VERSION,
      apiVersion: API_VERSION,
      uptime: Math.floor((Date.now() - this.startedAt) / 1000),
      activeProfiles: instances.length,
      counts: this.getCounts(),
      instances: instances.map((instance) => ({
        profileId: instance.profileId,
        pid: instance.pid,
        port: instance.port,
        status: instance.status
      }))
    });
  }

  private async handleHealth(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    this.sendJson(res, 200, {
      status: "ok",
      version: SOFTWARE_VERSION,
      apiVersion: API_VERSION,
      uptime: Math.floor((Date.now() - this.startedAt) / 1000),
      timestamp: new Date().toISOString()
    });
  }

  private getCounts(): Record<string, number> {
    try {
      const profiles = profilesRepository.list();
      const archived = profiles.filter((profile) => profile.archived === 1).length;
      return {
        profiles: profiles.length,
        activeProfiles: profiles.length - archived,
        archivedProfiles: archived,
        folders: foldersRepository.list().length,
        tags: tagsRepository.list().length,
        proxies: proxiesRepository.list().length,
        templates: templatesRepository.list().length,
        tasks: tasksRepository.list().length,
        extensions: extensionsRepository.list().length
      };
    } catch {
      return {};
    }
  }

  private async handleListProfiles(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL
  ): Promise<void> {
    const params = url.searchParams;
    const archived = this.parseArchived(params.get("archived"));
    const search = (params.get("search") || params.get("q") || "").trim();
    const folderIdRaw = params.get("folder_id");
    const tagIds = [
      ...(params.get("tag_id") || "").split(","),
      ...(params.get("tag_ids") || "").split(",")
    ].map((value) => value.trim()).filter(Boolean);

    let profiles = search
      ? profilesRepository.search(search, archived)
      : profilesRepository.list(archived);

    if (folderIdRaw !== null) {
      const normalized = folderIdRaw.trim();
      const folderId = normalized === "" || normalized === "null" || normalized === "none" || normalized === "root"
        ? null
        : normalized;
      profiles = profiles.filter((profile) => (profile.folder_id ?? null) === folderId);
    }

    if (tagIds.length > 0) {
      profiles = profiles.filter((profile) => {
        const profileTags = profilesRepository.getTags(profile.id) as { id: string }[];
        return profileTags.some((tag) => tagIds.includes(tag.id));
      });
    }

    const sort = params.get("sort");
    if (sort) {
      profiles = this.sortProfiles(profiles, sort, params.get("order") || undefined);
    }

    const total = profiles.length;
    const offset = this.parseNonNegativeInt(params.get("offset"), "offset", 0) ?? 0;
    const limit = params.get("limit") === null
      ? undefined
      : this.parseNonNegativeInt(params.get("limit"), "limit", undefined);

    if (offset > 0) {
      profiles = profiles.slice(offset);
    }
    if (limit !== undefined) {
      profiles = profiles.slice(0, limit);
    }

    const instances = this.browserService.getAllInstances();
    const instanceMap = new Map(instances.map((instance) => [instance.profileId, instance]));

    this.sendJson(res, 200, {
      profiles: profiles.map((profile: Profile) => ({
        id: profile.id,
        name: profile.name,
        note: profile.note,
        status: profile.status,
        folder_id: profile.folder_id,
        start_url: profile.start_url,
        proxy_id: profile.proxy_id,
        fingerprint_mode: profile.fingerprint_mode,
        last_launched_at: profile.last_launched_at,
        running: instanceMap.has(profile.id),
        cdpPort: instanceMap.get(profile.id)?.port || null
      })),
      total,
      limit: limit ?? null,
      offset
    });
  }

  private async handleCreateProfile(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    const body = this.asObject(await this.readJsonBody(req));
    const name = this.requireString(body.name, "name");
    this.normalizeJsonFields(body, PROFILE_JSON_FIELDS);
    this.validateProfileFields(body);

    const data = this.pickFields(body, PROFILE_FIELDS) as unknown as CreateProfile;
    data.name = name;

    const profile = profilesRepository.create(data);
    const tagIds = this.parseTagIds(body.tags);
    for (const tagId of tagIds) {
      profilesRepository.addTag(profile.id, tagId);
    }

    logRepository.add(profile.id, "profile_created", `Created profile: ${profile.name}`);
    this.sendJson(res, 201, {
      profile,
      tags: profilesRepository.getTags(profile.id)
    });
  }

  private async handleGetProfile(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    profileId: string
  ): Promise<void> {
    const profile = this.requireProfile(profileId);
    const instance = this.browserService.getInstance(profileId);
    this.sendJson(res, 200, {
      profile,
      tags: profilesRepository.getTags(profileId),
      instance: instance ? this.serializeInstance(instance) : null
    });
  }

  private async handleUpdateProfile(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    profileId: string
  ): Promise<void> {
    const profile = this.requireProfile(profileId);
    const body = this.asObject(await this.readJsonBody(req));

    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      this.requireString(body.name, "name");
    }
    this.normalizeJsonFields(body, PROFILE_JSON_FIELDS);
    this.validateProfileFields(body);

    const data = this.pickFields(body, PROFILE_FIELDS) as unknown as UpdateProfile;
    const updated = profilesRepository.update(profile.id, data);

    if (Object.prototype.hasOwnProperty.call(body, "tags")) {
      const tagIds = this.parseTagIds(body.tags);
      const existing = profilesRepository.getTags(profileId) as { id: string }[];
      for (const tag of existing) {
        profilesRepository.removeTag(profileId, tag.id);
      }
      for (const tagId of tagIds) {
        profilesRepository.addTag(profileId, tagId);
      }
    }

    logRepository.add(profileId, "profile_updated", "Profile updated via API");
    this.sendJson(res, 200, {
      profile: updated,
      tags: profilesRepository.getTags(profileId)
    });
  }

  private async handleDeleteProfile(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    profileId: string
  ): Promise<void> {
    const profile = this.requireProfile(profileId);

    if (profile.protect_api_delete === 1) {
      throw new HttpError(409, "Profile is protected from API deletion");
    }

    const permanent = this.parseBoolean(url.searchParams.get("permanent"), false);

    if (permanent) {
      if (this.browserService.getInstance(profileId)) {
        this.browserService.stop(profileId);
        // Wait for the browser process to release its data directory before
        // removing it; cleanupProfileData refuses while the instance is alive.
        for (let attempt = 0; attempt < 20; attempt++) {
          if (!this.browserService.getInstance(profileId)) break;
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      }
      profilesRepository.purge(profileId);
      oneTimeProfileIds.delete(profileId);
      try {
        this.browserService.cleanupProfileData(profileId);
      } catch {
        try {
          await require("fs/promises").rm(
            require("path").join(
              require("electron").app.getPath("userData"),
              "profiles",
              profileId
            ),
            { recursive: true, force: true }
          );
        } catch {
          // The process may still be shutting down.
        }
      }
      logRepository.add(profileId, "profile_purged", "Profile permanently deleted via API");
      this.sendJson(res, 200, { success: true, permanent: true });
      return;
    }

    profilesRepository.softDelete(profileId);
    logRepository.add(profileId, "profile_deleted", "Profile moved to trash via API");
    this.sendJson(res, 200, { success: true, permanent: false });
  }

  private async handleStartProfile(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    profileId: string
  ): Promise<void> {
    const profile = this.requireProfile(profileId);
    const instance = await this.startProfile(profile);
    this.sendJson(res, 200, this.serializeInstance(instance));
  }

  private async handleStopProfile(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    profileId: string
  ): Promise<void> {
    const profile = this.requireProfile(profileId);
    const instance = this.browserService.getInstance(profileId);
    const stopped = this.browserService.stop(profileId);

    if (stopped) {
      logRepository.add(profileId, "profile_stopped", "Profile stopped via API");
    } else if (oneTimeProfileIds.has(profileId)) {
      // Already exited before the stop request; purge immediately.
      this.purgeOneTimeProfile(profileId);
    }

    this.sendJson(res, 200, {
      success: true,
      stopped,
      profileId,
      pid: instance?.pid ?? null,
      port: instance?.port ?? null,
      wsEndpoint: instance ? `ws://127.0.0.1:${instance.port}` : null
    });
  }

  private async handleGetWsEndpoint(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    profileId: string
  ): Promise<void> {
    this.requireProfile(profileId);
    const instance = this.browserService.getInstance(profileId);
    if (!instance) {
      throw new HttpError(404, "Profile not running");
    }

    this.sendJson(res, 200, {
      profileId,
      wsEndpoint: `ws://127.0.0.1:${instance.port}`
    });
  }

  private async handleCloneProfile(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    profileId: string
  ): Promise<void> {
    this.requireProfile(profileId);
    const body = this.asObject(await this.readJsonBody(req));
    const count = body.count === undefined || body.count === null
      ? 1
      : this.parseInteger(body.count, "count", 1, 100);

    const clones = profilesRepository.clone(profileId, count);
    logRepository.add(profileId, "profile_cloned", `Cloned profile ${clones.length} time(s) via API`);
    this.sendJson(res, 201, { profiles: clones, count: clones.length });
  }

  private async handleBatchProfiles(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    const body = this.asObject(await this.readJsonBody(req));
    const ids = this.parseStringArray(body.ids, "ids");
    const action = this.requireString(body.action, "action");
    const payload = body.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
      ? body.payload as Record<string, unknown>
      : {};

    if (!["start", "stop", "delete", "tag", "folder"].includes(action)) {
      throw new HttpError(400, "action must be one of start, stop, delete, tag, folder");
    }

    const results: Array<Record<string, unknown>> = [];

    for (const profileId of ids) {
      try {
        const profile = this.requireProfile(profileId);

        switch (action) {
          case "start": {
            const instance = await this.startProfile(profile);
            results.push({ id: profileId, success: true, instance: this.serializeInstance(instance) });
            break;
          }
          case "stop": {
            const stopped = this.browserService.stop(profileId);
            if (!stopped && oneTimeProfileIds.has(profileId)) {
              this.purgeOneTimeProfile(profileId);
            }
            results.push({ id: profileId, success: true, stopped });
            break;
          }
          case "delete": {
            if (profile.protect_api_delete === 1) {
              throw new HttpError(409, "Profile is protected from API deletion");
            }
            const permanent = this.parseBoolean(payload.permanent, false);
            if (permanent) {
              if (this.browserService.getInstance(profileId)) {
                this.browserService.stop(profileId);
              }
              profilesRepository.purge(profileId);
              oneTimeProfileIds.delete(profileId);
            } else {
              profilesRepository.softDelete(profileId);
            }
            results.push({ id: profileId, success: true, permanent });
            break;
          }
          case "tag": {
            const tagIds = this.parseTagIds(payload.tag_ids ?? payload.tag_id);
            if (tagIds.length === 0) {
              throw new HttpError(400, "payload.tag_id or payload.tag_ids is required");
            }
            const remove = this.parseBoolean(payload.remove, false)
              || payload.mode === "remove"
              || payload.action === "remove";
            for (const tagId of tagIds) {
              if (remove) {
                profilesRepository.removeTag(profileId, tagId);
              } else {
                profilesRepository.addTag(profileId, tagId);
              }
            }
            results.push({ id: profileId, success: true, tagIds, remove });
            break;
          }
          case "folder": {
            if (!Object.prototype.hasOwnProperty.call(payload, "folder_id")) {
              throw new HttpError(400, "payload.folder_id is required (use null for root)");
            }
            const folderId = payload.folder_id === null || payload.folder_id === ""
              ? null
              : this.requireString(payload.folder_id, "payload.folder_id");
            profilesRepository.moveToFolder(profileId, folderId);
            results.push({ id: profileId, success: true, folder_id: folderId });
            break;
          }
        }
      } catch (error) {
        results.push({
          id: profileId,
          success: false,
          error: error instanceof HttpError ? error.message : (error as Error).message
        });
      }
    }

    logRepository.add(null, `profiles_batch_${action}`, `Batch ${action} on ${ids.length} profiles via API`);
    this.sendJson(res, 200, {
      success: results.every((result) => result.success === true),
      results
    });
  }

  private async handleOneTimeProfile(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    const body = this.asObject(await this.readJsonBody(req));
    const modeRaw = body.fingerprint_mode === undefined || body.fingerprint_mode === null
      ? "random"
      : String(body.fingerprint_mode);

    if (!["preset", "random", "manual"].includes(modeRaw)) {
      throw new HttpError(400, "fingerprint_mode must be one of preset, random, manual");
    }

    const fingerprintMode = modeRaw as FingerprintMode;
    if (fingerprintMode === "preset" && !body.fingerprint_preset_id) {
      throw new HttpError(400, "fingerprint_preset_id is required for preset mode");
    }
    if (fingerprintMode === "manual" && !body.fingerprint_json) {
      throw new HttpError(400, "fingerprint_json is required for manual mode");
    }

    const proxyId = body.proxy_id === undefined || body.proxy_id === null || body.proxy_id === ""
      ? undefined
      : this.requireString(body.proxy_id, "proxy_id");
    if (proxyId && !proxiesRepository.getById(proxyId)) {
      throw new HttpError(404, "Proxy not found");
    }

    const startUrl = body.start_url === undefined || body.start_url === null
      ? undefined
      : this.requireString(body.start_url, "start_url");

    this.normalizeJsonFields(body, PROFILE_JSON_FIELDS);

    const data: CreateProfile = {
      name: `One-time ${new Date().toISOString()}`,
      note: "One-time ephemeral profile",
      status: "active",
      fingerprint_mode: fingerprintMode,
      fingerprint_preset_id: body.fingerprint_preset_id === undefined ? undefined : String(body.fingerprint_preset_id),
      fingerprint_json: body.fingerprint_json === undefined ? undefined : String(body.fingerprint_json),
      proxy_id: proxyId,
      start_url: startUrl
    };

    const profile = profilesRepository.create(data);
    oneTimeProfileIds.add(profile.id);

    try {
      const instance = await this.startProfile(profile);
      this.sendJson(res, 201, {
        profile,
        instance: this.serializeInstance(instance),
        ephemeral: true
      });
    } catch (error) {
      oneTimeProfileIds.delete(profile.id);
      try {
        profilesRepository.purge(profile.id);
      } catch {
        // Best effort cleanup.
      }
      throw error;
    }
  }

  private async handleGetCookies(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    profileId: string
  ): Promise<void> {
    this.requireProfile(profileId);
    this.sendJson(res, 200, { cookies: cookiesRepository.list(profileId) });
  }

  private async handlePutCookies(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    profileId: string
  ): Promise<void> {
    this.requireProfile(profileId);
    const body = await this.readJsonBody(req);
    const source = Array.isArray(body)
      ? body
      : this.asObject(body);

    const rawCookies = Array.isArray(source)
      ? source
      : source.cookies;

    if (!Array.isArray(rawCookies)) {
      throw new HttpError(400, "Request body must be an array of cookies or an object with a cookies array");
    }

    const policyRaw = (url.searchParams.get("policy") || (!Array.isArray(source) && typeof source.policy === "string" ? source.policy : "overwrite"));
    if (!["skip", "overwrite", "keep_both"].includes(policyRaw)) {
      throw new HttpError(400, "policy must be one of skip, overwrite, keep_both");
    }

    const replace = url.searchParams.get("replace") === null
      ? (!Array.isArray(source) && source.replace === false ? false : true)
      : this.parseBoolean(url.searchParams.get("replace"), true);

    if (replace) {
      cookiesRepository.clearProfile(profileId);
    }

    const cookies = rawCookies.map((cookie, index) => this.normalizeCookie(cookie, index));
    const result = cookiesRepository.batchUpsert(
      profileId,
      cookies,
      policyRaw as "skip" | "overwrite" | "keep_both"
    );

    logRepository.add(profileId, "cookies_imported", `Imported ${result.added + result.updated} cookies via API`);

    this.sendJson(res, 200, {
      success: true,
      replace,
      result,
      cookies: cookiesRepository.list(profileId)
    });
  }

  private async handleExportCookies(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    profileId: string
  ): Promise<void> {
    this.requireProfile(profileId);
    const format = (url.searchParams.get("format") || "json").toLowerCase();
    const cookies = cookiesRepository.list(profileId);

    if (format === "json") {
      this.sendText(
        res,
        200,
        JSON.stringify(cookies, null, 2),
        "application/json; charset=utf-8",
        `profile-${profileId}-cookies.json`
      );
      return;
    }

    if (format === "netscape") {
      this.sendText(
        res,
        200,
        this.cookieParser.exportToNetscape(cookies),
        "text/plain; charset=utf-8",
        `profile-${profileId}-cookies.txt`
      );
      return;
    }

    throw new HttpError(400, "format must be json or netscape");
  }

  private async startProfile(profile: Profile): Promise<RunningInstance> {
    const existing = this.browserService.getInstance(profile.id);
    if (existing) {
      throw new HttpError(409, "Profile already running", {
        port: existing.port,
        pid: existing.pid,
        wsEndpoint: `ws://127.0.0.1:${existing.port}`
      });
    }

    const proxy = profile.proxy_id ? proxiesRepository.getById(profile.proxy_id) : undefined;

    let manualFingerprint: Fingerprint | undefined;
    if (profile.fingerprint_json) {
      try {
        manualFingerprint = JSON.parse(profile.fingerprint_json) as Fingerprint;
      } catch {
        throw new HttpError(400, "Invalid fingerprint_json");
      }
    }

    try {
      const instance = this.browserService.launch(
        profile.id,
        (profile.fingerprint_mode as FingerprintMode) || "preset",
        profile.fingerprint_preset_id || undefined,
        manualFingerprint,
        profile.start_url,
        proxy
      );

      profilesRepository.updateLastLaunched(profile.id);
      logRepository.add(profile.id, "profile_launched", "Profile launched via API");
      return instance;
    } catch (error) {
      if (error instanceof HttpError) {
        throw error;
      }
      throw new HttpError(500, (error as Error).message || "Failed to launch profile");
    }
  }

  private purgeOneTimeProfile(profileId: string): void {
    if (!oneTimeProfileIds.delete(profileId)) {
      return;
    }

    try {
      profilesRepository.purge(profileId);
    } catch (error) {
      console.error(`[IRIS] Failed to purge one-time profile ${profileId}:`, error);
    }

    try {
      this.browserService.cleanupProfileData(profileId);
    } catch {
      // The browser process may still be releasing its data directory.
    }

    try {
      logRepository.add(profileId, "profile_purged", "One-time profile auto-deleted");
    } catch {
      // Logging is best-effort.
    }
  }

  private serializeInstance(instance: RunningInstance): Record<string, unknown> {
    return {
      profileId: instance.profileId,
      pid: instance.pid,
      port: instance.port,
      wsEndpoint: `ws://127.0.0.1:${instance.port}`,
      status: instance.status,
      startedAt: instance.startedAt
    };
  }

  private sortProfiles(profiles: Profile[], sort: string, order?: string): Profile[] {
    let field = sort;
    let direction = order;

    if (field.startsWith("-")) {
      field = field.substring(1);
      direction = "desc";
    }

    const colonIndex = field.indexOf(":");
    if (colonIndex !== -1) {
      direction = direction || field.substring(colonIndex + 1);
      field = field.substring(0, colonIndex);
    }

    const multiplier = (direction || "desc").toLowerCase() === "asc" ? 1 : -1;

    switch (field) {
      case "name":
        return [...profiles].sort((a, b) => a.name.localeCompare(b.name) * multiplier);
      case "created":
      case "created_at":
        return [...profiles].sort((a, b) => (a.created_at - b.created_at) * multiplier);
      case "last_launched":
      case "last_launched_at":
        return [...profiles].sort((a, b) => ((a.last_launched_at || 0) - (b.last_launched_at || 0)) * multiplier);
      case "status":
        return [...profiles].sort((a, b) => a.status.localeCompare(b.status) * multiplier);
      default:
        return profiles;
    }
  }

  private requireProfile(profileId: string): Profile {
    const profile = profilesRepository.getById(profileId);
    if (!profile) {
      throw new HttpError(404, "Profile not found");
    }
    return profile;
  }

  private validateProfileFields(body: Record<string, unknown>): void {
    if (Object.prototype.hasOwnProperty.call(body, "status")) {
      const status = String(body.status);
      if (!["active", "stopped", "error", "draft"].includes(status)) {
        throw new HttpError(400, "status must be one of active, stopped, error, draft");
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "fingerprint_mode")) {
      const mode = String(body.fingerprint_mode);
      if (!["preset", "random", "manual", "remote"].includes(mode)) {
        throw new HttpError(400, "fingerprint_mode must be one of preset, random, manual, remote");
      }
    }

    for (const field of ["folder_id", "proxy_id", "template_id", "pinned_tag_id"]) {
      if (Object.prototype.hasOwnProperty.call(body, field)
        && body[field] !== null
        && typeof body[field] !== "string") {
        throw new HttpError(400, `${field} must be a string or null`);
      }
    }
  }

  private validateProxy(data: CreateProxy | UpdateProxy, requireCore: boolean): void {
    if (requireCore) {
      if (!data.label || typeof data.label !== "string") {
        throw new HttpError(400, "label is required");
      }
      if (!data.type || !["http", "https", "socks4", "socks5", "ssh"].includes(data.type)) {
        throw new HttpError(400, "type must be one of http, https, socks4, socks5, ssh");
      }
      if (!data.host || typeof data.host !== "string") {
        throw new HttpError(400, "host is required");
      }
      if (typeof data.port !== "number" || !Number.isInteger(data.port) || data.port < 1 || data.port > 65535) {
        throw new HttpError(400, "port must be an integer between 1 and 65535");
      }
    }

    if (data.type !== undefined && !["http", "https", "socks4", "socks5", "ssh"].includes(data.type)) {
      throw new HttpError(400, "type must be one of http, https, socks4, socks5, ssh");
    }
    if (data.port !== undefined && (typeof data.port !== "number" || !Number.isInteger(data.port) || data.port < 1 || data.port > 65535)) {
      throw new HttpError(400, "port must be an integer between 1 and 65535");
    }
  }

  private validateExtension(data: CreateExtension): void {
    if (!data.name || typeof data.name !== "string") {
      throw new HttpError(400, "name is required");
    }
    if (!data.source || !["webstore", "file", "folder"].includes(data.source)) {
      throw new HttpError(400, "source must be one of webstore, file, folder");
    }
  }

  private normalizeCookie(cookie: unknown, index: number): ParsedCookie {
    if (!cookie || typeof cookie !== "object" || Array.isArray(cookie)) {
      throw new HttpError(400, `cookies[${index}] must be an object`);
    }

    const source = cookie as Record<string, unknown>;
    const domain = typeof source.domain === "string" ? source.domain.trim() : "";
    const name = typeof source.name === "string" ? source.name.trim() : "";

    if (!domain) {
      throw new HttpError(400, `cookies[${index}].domain is required`);
    }
    if (!name) {
      throw new HttpError(400, `cookies[${index}].name is required`);
    }

    const expiresValue = source.expires ?? source.expirationDate;
    let expires: number | undefined;
    if (expiresValue !== undefined && expiresValue !== null && expiresValue !== "") {
      const parsed = typeof expiresValue === "number" ? expiresValue : Number(expiresValue);
      if (!Number.isFinite(parsed)) {
        throw new HttpError(400, `cookies[${index}].expires must be a number`);
      }
      if (parsed > 0) {
        // API clients send expiry in seconds (browser extension format) while
        // the database and CDP use milliseconds. Storing seconds made every
        // API-imported cookie expire in 1970.
        expires = parsed < 1_000_000_000_000 ? Math.round(parsed * 1000) : Math.round(parsed);
      }
    }

    const sameSiteRaw = String(source.sameSite ?? source.same_site ?? "lax").toLowerCase();
    let sameSite: ParsedCookie["sameSite"] = "lax";
    if (sameSiteRaw === "strict") {
      sameSite = "strict";
    } else if (sameSiteRaw === "none" || sameSiteRaw === "no_restriction") {
      sameSite = "none";
    }

    return {
      domain,
      name,
      value: source.value === undefined || source.value === null ? "" : String(source.value),
      path: typeof source.path === "string" && source.path ? source.path : "/",
      expires,
      httpOnly: this.parseBoolean(source.httpOnly ?? source.http_only, false),
      secure: this.parseBoolean(source.secure, false),
      sameSite
    };
  }

  private parseTagIds(value: unknown): string[] {
    if (value === undefined || value === null) {
      return [];
    }
    if (typeof value === "string") {
      return value.split(",").map((tagId) => tagId.trim()).filter(Boolean);
    }
    if (Array.isArray(value)) {
      return value.map((tagId) => {
        if (typeof tagId !== "string" || !tagId.trim()) {
          throw new HttpError(400, "tags must be an array of tag ids");
        }
        return tagId.trim();
      });
    }
    throw new HttpError(400, "tags must be an array of tag ids");
  }

  private parseStringArray(value: unknown, field: string): string[] {
    if (!Array.isArray(value) || value.length === 0) {
      throw new HttpError(400, `${field} must be a non-empty array`);
    }
    return value.map((item) => {
      if (typeof item !== "string" || !item.trim()) {
        throw new HttpError(400, `${field} must contain non-empty strings`);
      }
      return item.trim();
    });
  }

  private parseArchived(value: string | null): boolean | undefined {
    if (value === null) {
      return false;
    }
    const normalized = value.trim().toLowerCase();
    if (normalized === "" || normalized === "all" || normalized === "any") {
      return undefined;
    }
    if (["1", "true", "yes"].includes(normalized)) {
      return true;
    }
    if (["0", "false", "no"].includes(normalized)) {
      return false;
    }
    throw new HttpError(400, "archived must be true, false, or all");
  }

  private parseBoolean(value: unknown, fallback: boolean): boolean {
    if (value === undefined || value === null || value === "") {
      return fallback;
    }
    if (typeof value === "boolean") {
      return value;
    }
    if (typeof value === "number") {
      return value !== 0;
    }
    const normalized = String(value).trim().toLowerCase();
    if (["1", "true", "yes", "on"].includes(normalized)) {
      return true;
    }
    if (["0", "false", "no", "off"].includes(normalized)) {
      return false;
    }
    return fallback;
  }

  private parseNonNegativeInt(value: string | null, field: string, fallback: number | undefined): number | undefined {
    if (value === null) {
      return fallback;
    }
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new HttpError(400, `${field} must be a non-negative integer`);
    }
    return parsed;
  }

  private parseInteger(value: unknown, field: string, min: number, max: number): number {
    const parsed = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      throw new HttpError(400, `${field} must be an integer between ${min} and ${max}`);
    }
    return parsed;
  }

  private parseTimestamp(value: unknown, field: string): number {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim()) {
      const numeric = Number(value);
      if (Number.isFinite(numeric)) {
        return numeric;
      }
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
    throw new HttpError(400, `${field} must be a timestamp or ISO date`);
  }

  private requireString(value: unknown, field: string): string {
    if (typeof value !== "string" || !value.trim()) {
      throw new HttpError(400, `${field} is required`);
    }
    return value.trim();
  }

  private asObject(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new HttpError(400, "Request body must be a JSON object");
    }
    return value as Record<string, unknown>;
  }

  private pickFields<K extends string>(
    source: Record<string, unknown>,
    keys: readonly K[]
  ): Partial<Record<K, unknown>> {
    const result: Partial<Record<K, unknown>> = {};
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(source, key)) {
        result[key] = source[key];
      }
    }
    return result;
  }

  private normalizeJsonFields(source: Record<string, unknown>, keys: readonly string[]): void {
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(source, key)) {
        continue;
      }
      const value = source[key];
      if (value === undefined || value === null || typeof value === "string") {
        continue;
      }
      source[key] = JSON.stringify(value);
    }
  }

  private assertMethod(method: string, expected: string): void {
    if (method !== expected) {
      throw new HttpError(404, "Not found");
    }
  }

  private async readJsonBody(req: http.IncomingMessage): Promise<unknown> {
    const chunks: Buffer[] = [];
    let size = 0;

    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > MAX_BODY_BYTES) {
        throw new HttpError(413, "Request body too large");
      }
      chunks.push(buffer);
    }

    if (size === 0) {
      return undefined;
    }

    const text = Buffer.concat(chunks).toString("utf8").trim();
    if (!text) {
      return undefined;
    }

    try {
      return JSON.parse(text);
    } catch {
      throw new HttpError(400, "Invalid JSON body");
    }
  }

  private sendJson(
    res: http.ServerResponse,
    status: number,
    data: unknown,
    extraHeaders?: http.OutgoingHttpHeaders
  ): void {
    const body = JSON.stringify(data);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body),
      ...(extraHeaders || {})
    });
    res.end(body);
  }

  private sendText(
    res: http.ServerResponse,
    status: number,
    text: string,
    contentType: string,
    filename?: string
  ): void {
    const headers: http.OutgoingHttpHeaders = {
      "Content-Type": contentType,
      "Content-Length": Buffer.byteLength(text)
    };
    if (filename) {
      headers["Content-Disposition"] = `attachment; filename="${filename}"`;
    }
    res.writeHead(status, headers);
    res.end(text);
  }
}
