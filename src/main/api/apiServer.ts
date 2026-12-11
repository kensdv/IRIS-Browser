import http from "http";
import { BrowserService } from "../browser";
import { profilesRepository, logRepository, proxiesRepository } from "../db/repositories";
import type { Profile } from "@shared/database";

export class ApiServer {
  private server: http.Server | null = null;
  private port: number;
  private token: string;
  private browserService: BrowserService;

  constructor(port: number, token: string) {
    this.port = port;
    this.token = token;
    this.browserService = new BrowserService();
  }

  start(): void {
    if (this.server) {
      return;
    }

    this.server = http.createServer((req, res) => {
      this.handleRequest(req, res);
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
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    const token = authHeader.substring(7);
    if (token !== this.token) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid token" }));
      return;
    }

    const url = new URL(req.url || "", `http://${req.headers.host}`);
    const path = url.pathname;

    try {
      if (path === "/api/v1/status" && req.method === "GET") {
        await this.handleStatus(req, res);
      } else if (path === "/api/v1/profiles" && req.method === "GET") {
        await this.handleListProfiles(req, res);
      } else if (path.match(/^\/api\/v1\/profiles\/[^/]+\/start$/) && req.method === "POST") {
        const profileId = path.split("/")[4];
        await this.handleStartProfile(req, res, profileId);
      } else if (path.match(/^\/api\/v1\/profiles\/[^/]+\/stop$/) && req.method === "POST") {
        const profileId = path.split("/")[4];
        await this.handleStopProfile(req, res, profileId);
      } else if (path.match(/^\/api\/v1\/profiles\/[^/]+\/ws$/) && req.method === "GET") {
        const profileId = path.split("/")[4];
        await this.handleGetWsEndpoint(req, res, profileId);
      } else {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Not found" }));
      }
    } catch (error) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: (error as Error).message }));
    }
  }

  private async handleStatus(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const instances = this.browserService.getAllInstances();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      status: "running",
      version: "1.0.0",
      activeProfiles: instances.length,
      instances: instances.map((i) => ({
        profileId: i.profileId,
        pid: i.pid,
        port: i.port,
        status: i.status
      }))
    }));
  }

  private async handleListProfiles(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const profiles = profilesRepository.list(false);
    const instances = this.browserService.getAllInstances();
    const instanceMap = new Map(instances.map((i) => [i.profileId, i]));

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      profiles: profiles.map((p: Profile) => ({
        id: p.id,
        name: p.name,
        note: p.note,
        status: p.status,
        folder_id: p.folder_id,
        start_url: p.start_url,
        proxy_id: p.proxy_id,
        fingerprint_mode: p.fingerprint_mode,
        last_launched_at: p.last_launched_at,
        running: instanceMap.has(p.id),
        cdpPort: instanceMap.get(p.id)?.port || null
      }))
    }));
  }

  private async handleStartProfile(req: http.IncomingMessage, res: http.ServerResponse, profileId: string): Promise<void> {
    const profile = profilesRepository.getById(profileId);
    if (!profile) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Profile not found" }));
      return;
    }

    const existingInstance = this.browserService.getInstance(profileId);
    if (existingInstance) {
      res.writeHead(409, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Profile already running", port: existingInstance.port, wsEndpoint: `ws://127.0.0.1:${existingInstance.port}` }));
      return;
    }

    const proxy = profile.proxy_id ? proxiesRepository.getById(profile.proxy_id) : undefined;
    const instance = this.browserService.launch(
      profileId,
      (profile.fingerprint_mode as any) || "preset",
      profile.fingerprint_preset_id || undefined,
      profile.fingerprint_json ? JSON.parse(profile.fingerprint_json) : undefined,
      profile.start_url,
      proxy
    );

    profilesRepository.updateLastLaunched(profileId);
    logRepository.add(profileId, "profile_launched", "Profile launched via API");

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      profileId,
      port: instance.port,
      wsEndpoint: `ws://127.0.0.1:${instance.port}`
    }));
  }

  private async handleStopProfile(req: http.IncomingMessage, res: http.ServerResponse, profileId: string): Promise<void> {
    const profile = profilesRepository.getById(profileId);
    if (!profile) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Profile not found" }));
      return;
    }

    this.browserService.stop(profileId);
    logRepository.add(profileId, "profile_stopped", "Profile stopped via API");

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true }));
  }

  private async handleGetWsEndpoint(req: http.IncomingMessage, res: http.ServerResponse, profileId: string): Promise<void> {
    const instance = this.browserService.getInstance(profileId);
    if (!instance) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Profile not running" }));
      return;
    }

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      profileId,
      wsEndpoint: `ws://127.0.0.1:${instance.port}`
    }));
  }
}
