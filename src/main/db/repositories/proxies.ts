import { getDatabase } from "../index";
import { ProxyService } from "../../proxy";
import type { Proxy, CreateProxy, UpdateProxy } from "../../../shared/proxy";

const proxyService = new ProxyService();

const PROXY_COLUMNS = [
  "label",
  "type",
  "host",
  "port",
  "username",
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

export const proxiesRepository = {
  list: (): Proxy[] => {
    const db = getDatabase();
    const proxies = db.prepare("SELECT * FROM proxies ORDER BY label").all() as Proxy[];
    return proxies.map((p) => ({
      ...p,
      password: p.password ? proxyService.decryptPassword(p.password) : undefined
    }));
  },

  getById: (id: string): Proxy | undefined => {
    const db = getDatabase();
    const proxy = db.prepare("SELECT * FROM proxies WHERE id = ?").get(id) as Proxy | undefined;
    if (proxy && proxy.password) {
      proxy.password = proxyService.decryptPassword(proxy.password);
    }
    return proxy;
  },

  create: (data: CreateProxy): Proxy => {
    const db = getDatabase();
    const id = crypto.randomUUID();
    const encryptedPassword = data.password ? proxyService.encryptPassword(data.password) : null;

    const values: Record<string, unknown> = {
      label: data.label,
      type: data.type,
      host: data.host,
      port: data.port,
      username: data.username || null,
      kind: data.kind || "proxy",
      ip: data.ip ?? null,
      country: data.country ?? null,
      country_code: data.country_code ?? null,
      city: data.city ?? null,
      isp: data.isp ?? null,
      connection_type: data.connection_type ?? null,
      timezone: data.timezone ?? null,
      network_fingerprint: data.network_fingerprint ?? null,
      udp: data.udp ?? 0,
      ip_change_url: data.ip_change_url ?? null,
      vpn_protocol: data.vpn_protocol ?? null,
      vpn_config: data.vpn_config ?? null,
      network_os: data.network_os ?? null
    };

    const cols = ["id", "password", "last_status", ...PROXY_COLUMNS];
    const placeholders = cols.map(() => "?").join(", ");
    db.prepare(`INSERT INTO proxies (${cols.join(", ")}) VALUES (${placeholders})`).run(
      id,
      encryptedPassword,
      "unknown",
      ...PROXY_COLUMNS.map((column) => values[column])
    );

    return proxiesRepository.getById(id)!;
  },

  update: (id: string, data: UpdateProxy): Proxy | undefined => {
    const db = getDatabase();
    const updates: string[] = [];
    const values: any[] = [];

    for (const column of PROXY_COLUMNS) {
      if (Object.prototype.hasOwnProperty.call(data, column)) {
        updates.push(`${column} = ?`);
        values.push((data as Record<string, unknown>)[column] ?? null);
      }
    }
    if (data.password !== undefined) {
      updates.push("password = ?");
      values.push(data.password ? proxyService.encryptPassword(data.password) : null);
    }

    if (updates.length > 0) {
      values.push(id);
      db.prepare(`UPDATE proxies SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }

    return proxiesRepository.getById(id);
  },

  delete: (id: string): void => {
    const db = getDatabase();
    db.prepare("UPDATE profiles SET proxy_id = NULL WHERE proxy_id = ?").run(id);
    db.prepare("DELETE FROM proxies WHERE id = ?").run(id);
  },

  updateStatus: (id: string, status: Proxy["last_status"]): void => {
    const db = getDatabase();
    db.prepare("UPDATE proxies SET last_status = ?, last_checked_at = ? WHERE id = ?").run(status, Date.now(), id);
  },

  updateGeo: (id: string, geo: {
    ip?: string;
    country?: string;
    country_code?: string;
    city?: string;
    isp?: string;
    connection_type?: string;
    timezone?: string;
    network_fingerprint?: string;
    udp?: 0 | 1;
  }): void => {
    const db = getDatabase();
    db.prepare(`
      UPDATE proxies SET
        ip = COALESCE(?, ip),
        country = COALESCE(?, country),
        country_code = COALESCE(?, country_code),
        city = COALESCE(?, city),
        isp = COALESCE(?, isp),
        connection_type = COALESCE(?, connection_type),
        timezone = COALESCE(?, timezone),
        network_fingerprint = COALESCE(?, network_fingerprint),
        udp = COALESCE(?, udp),
        last_checked_at = ?
      WHERE id = ?
    `).run(
      geo.ip ?? null,
      geo.country ?? null,
      geo.country_code ?? null,
      geo.city ?? null,
      geo.isp ?? null,
      geo.connection_type ?? null,
      geo.timezone ?? null,
      geo.network_fingerprint ?? null,
      geo.udp ?? null,
      Date.now(),
      id
    );
  },

  usageCounts: (): Record<string, number> => {
    const db = getDatabase();
    const rows = db.prepare("SELECT proxy_id, COUNT(*) as count FROM profiles WHERE proxy_id IS NOT NULL GROUP BY proxy_id").all() as { proxy_id: string; count: number }[];
    return Object.fromEntries(rows.map((row) => [row.proxy_id, row.count]));
  }
};
