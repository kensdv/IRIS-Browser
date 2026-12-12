import type { Proxy, ProxyCheckResult } from "../../../shared/ipc";

export const MAX_PROXIES = 1200;

export type ProxyStatusFilter = "all" | "working" | "failing" | "unchecked";
export type ProxySortKey = "name" | "country" | "status";

/* -------------------------------------------------------------------------- */
/* Country flags                                                              */
/* -------------------------------------------------------------------------- */

export function countryFlag(code?: string | null): string {
  if (!code) return "?";
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) return "?";
  return String.fromCodePoint(
    ...[...normalized].map((character) => 0x1f1e6 + character.charCodeAt(0) - 65)
  );
}

export function countryLabel(proxy: Pick<Proxy, "country" | "country_code">): string {
  if (proxy.country_code) return proxy.country_code.toUpperCase();
  return proxy.country || "";
}

/* -------------------------------------------------------------------------- */
/* Address + copy format                                                      */
/* -------------------------------------------------------------------------- */

export function formatHostPort(host: string, port: number | string): string {
  if (!host) return "";
  const wrapped = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  return `${wrapped}:${port}`;
}

export function formatProxyUrl(proxy: {
  type: string;
  host: string;
  port: number;
  username?: string;
  password?: string;
}): string {
  const auth = proxy.username
    ? `${proxy.username}${proxy.password ? `:${proxy.password}` : ""}@`
    : "";
  return `${proxy.type}://${auth}${formatHostPort(proxy.host, proxy.port)}`;
}

export function proxyAddress(proxy: Proxy): string {
  if (proxy.kind === "vpn") {
    return proxy.vpn_protocol ? `${proxy.vpn_protocol} config` : "VPN config";
  }
  if (!proxy.host) return "—";
  return formatHostPort(proxy.host, proxy.port);
}

export function proxyProtocol(proxy: Proxy): string {
  if (proxy.kind === "vpn") return proxy.vpn_protocol || "VPN";
  return proxy.type.toUpperCase();
}

/* -------------------------------------------------------------------------- */
/* Status                                                                     */
/* -------------------------------------------------------------------------- */

const VERIFIED_WINDOW_MS = 5 * 60 * 1000;

export function proxyStatusMeta(proxy: Proxy): {
  tone: "success" | "idle" | "danger";
  label: string;
  fresh: boolean;
} {
  const checkedAt = proxy.last_checked_at || 0;
  const fresh = checkedAt > 0 && Date.now() - checkedAt < VERIFIED_WINDOW_MS;

  if (proxy.last_status === "working") {
    return fresh
      ? { tone: "success", label: "Verified", fresh }
      : { tone: "idle", label: "Stale", fresh: false };
  }
  if (proxy.last_status === "not_working") {
    return { tone: "danger", label: "Failed", fresh };
  }
  return { tone: "idle", label: "Unchecked", fresh: false };
}

export function proxyStatusCategory(proxy: Proxy): Exclude<ProxyStatusFilter, "all"> {
  if (proxy.last_status === "working") return "working";
  if (proxy.last_status === "not_working") return "failing";
  return "unchecked";
}

export function relativeTime(timestamp?: number): string {
  if (!timestamp) return "Never";
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

export function mergeCheckResult(proxy: Proxy, result: ProxyCheckResult): Proxy {
  const geo: Partial<Proxy> = {};
  if (result.ip) geo.ip = result.ip;
  if (result.country) geo.country = result.country;
  if (result.country_code) geo.country_code = result.country_code;
  if (result.city) geo.city = result.city;
  if (result.isp) geo.isp = result.isp;
  if (result.connection_type) geo.connection_type = result.connection_type;
  if (result.timezone) geo.timezone = result.timezone;
  if (result.network_fingerprint) geo.network_fingerprint = result.network_fingerprint;
  if (typeof result.udp === "boolean") geo.udp = result.udp ? 1 : 0;

  return {
    ...proxy,
    ...geo,
    last_status: result.success ? "working" : "not_working",
    last_checked_at: Date.now()
  };
}

export function sortProxies(
  proxies: Proxy[],
  key: ProxySortKey,
  direction: "asc" | "desc"
): Proxy[] {
  const statusRank: Record<ReturnType<typeof proxyStatusCategory>, number> = {
    working: 0,
    unchecked: 1,
    failing: 2
  };

  const sorted = [...proxies].sort((a, b) => {
    let comparison = 0;
    if (key === "name") {
      comparison = a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
    } else if (key === "country") {
      comparison = countryLabel(a).localeCompare(countryLabel(b));
      if (comparison === 0) comparison = a.label.localeCompare(b.label);
    } else {
      comparison = statusRank[proxyStatusCategory(a)] - statusRank[proxyStatusCategory(b)];
      if (comparison === 0) comparison = a.label.localeCompare(b.label);
    }
    return direction === "asc" ? comparison : -comparison;
  });

  return sorted;
}

/* -------------------------------------------------------------------------- */
/* Clipboard                                                                  */
/* -------------------------------------------------------------------------- */

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Bulk parsing                                                               */
/* -------------------------------------------------------------------------- */

const URL_PROTOCOLS = new Set(["http", "https", "socks4", "socks5", "ssh"]);
const CSV_PROTOCOLS = URL_PROTOCOLS;

export interface ParsedProxyLine {
  line: number;
  raw: string;
  type: Proxy["type"];
  host: string;
  port: number;
  username?: string;
  password?: string;
  label?: string;
  error?: string;
}

function isPort(value: string): boolean {
  if (!/^\d{1,5}$/.test(value)) return false;
  const port = Number(value);
  return port > 0 && port <= 65535;
}

function looksLikeHost(value: string): boolean {
  return (
    value === "localhost" ||
    value.includes(".") ||
    value.includes(":") ||
    value.startsWith("[")
  );
}

function stripBrackets(value: string): string {
  return value.startsWith("[") && value.endsWith("]") ? value.slice(1, -1) : value;
}

function parseEndpoint(endpoint: string): { host: string; port: number } | null {
  const trimmed = endpoint.trim();
  if (!trimmed) return null;

  const bracketed = trimmed.match(/^\[([^\]]+)\]:(\d{1,5})$/);
  if (bracketed && isPort(bracketed[2])) {
    return { host: bracketed[1], port: Number(bracketed[2]) };
  }

  const simple = trimmed.match(/^([^:]+):(\d{1,5})$/);
  if (simple && isPort(simple[2])) {
    return { host: simple[1], port: Number(simple[2]) };
  }

  // Unbracketed IPv6 with a trailing port, e.g. 2001:db8::1:8080
  const ipv6 = trimmed.match(/^(.+):(\d{1,5})$/);
  if (ipv6 && ipv6[1].includes(":") && isPort(ipv6[2])) {
    return { host: ipv6[1], port: Number(ipv6[2]) };
  }

  return null;
}

function splitTokens(value: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let depth = 0;

  for (const character of value) {
    if (character === "[") depth += 1;
    else if (character === "]") depth = Math.max(0, depth - 1);

    const isSeparator =
      depth === 0 && (character === ":" || character === ";" || character === "," || /\s/.test(character));

    if (isSeparator) {
      if (current.trim()) tokens.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }

  if (current.trim()) tokens.push(current.trim());
  return tokens;
}

function parseUrlLine(raw: string, line: number): ParsedProxyLine {
  const base: ParsedProxyLine = { line, raw, type: "http", host: "", port: 0 };
  const trimmed = raw.trim();
  const protocolMatch = trimmed.match(/^([a-z][a-z0-9+.-]*):\/\/(.+)$/i);

  if (!protocolMatch) {
    return { ...base, error: "Missing protocol:// prefix" };
  }

  const type = protocolMatch[1].toLowerCase();
  if (!URL_PROTOCOLS.has(type)) {
    return { ...base, error: `Unknown protocol "${protocolMatch[1]}"` };
  }

  const rest = protocolMatch[2].trim();
  if (!rest) return { ...base, type: type as Proxy["type"], error: "Missing address" };

  const atIndex = rest.lastIndexOf("@");

  if (atIndex >= 0) {
    const beforeAt = rest.slice(0, atIndex);
    const afterAt = rest.slice(atIndex + 1);
    let parsedEndpoint = parseEndpoint(afterAt);
    let credentials = beforeAt;

    if (!parsedEndpoint) {
      // Also accept host:port@login:password.
      parsedEndpoint = parseEndpoint(beforeAt);
      credentials = afterAt;
    }

    if (!parsedEndpoint) {
      return { ...base, type: type as Proxy["type"], error: "Invalid host:port" };
    }

    const authParts = credentials
      .split(/[:;,]/)
      .map((part) => part.trim())
      .filter(Boolean);

    return {
      ...base,
      type: type as Proxy["type"],
      host: parsedEndpoint.host,
      port: parsedEndpoint.port,
      username: authParts[0] || undefined,
      password: authParts.length > 1 ? authParts.slice(1).join(":") : undefined
    };
  }

  const tokens = splitTokens(rest);
  if (tokens.length < 2) {
    return { ...base, type: type as Proxy["type"], error: "Expected host:port" };
  }

  const last = tokens[tokens.length - 1];
  const second = tokens[1];
  const lastIsPort = isPort(last);
  const secondIsPort = isPort(second);

  let host = "";
  let port = 0;
  let username: string | undefined;
  let password: string | undefined;

  if (tokens.length === 2 && lastIsPort) {
    host = stripBrackets(tokens[0]);
    port = Number(last);
  } else if (tokens.length >= 4) {
    if (secondIsPort && looksLikeHost(tokens[0])) {
      // ip:port:login:password
      host = stripBrackets(tokens[0]);
      port = Number(second);
      username = tokens[2];
      password = tokens.slice(3).join(":");
    } else if (lastIsPort) {
      // login:password:ip:port
      host = stripBrackets(tokens[tokens.length - 2]);
      port = Number(last);
      username = tokens[0];
      password = tokens.slice(1, tokens.length - 2).join(":");
    }
  } else if (tokens.length === 3) {
    if (secondIsPort && looksLikeHost(tokens[0])) {
      // ip:port:login
      host = stripBrackets(tokens[0]);
      port = Number(second);
      username = tokens[2];
    } else if (lastIsPort) {
      // login:ip:port
      host = stripBrackets(tokens[1]);
      port = Number(last);
      username = tokens[0];
    }
  }

  if (!host || !port) {
    return { ...base, type: type as Proxy["type"], error: "Could not read host and port" };
  }

  return { ...base, type: type as Proxy["type"], host, port, username, password };
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      cells.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }

  cells.push(current.trim());
  return cells;
}

function parseCsvLine(raw: string, line: number): ParsedProxyLine {
  const base: ParsedProxyLine = { line, raw, type: "http", host: "", port: 0 };
  const cells = splitCsvLine(raw);
  if (cells.length < 4) {
    return { ...base, error: "Expected label,protocol,host,port,login,password" };
  }

  const [label, protocol, host, portValue, username, password] = cells;
  const type = protocol.toLowerCase();
  if (!CSV_PROTOCOLS.has(type)) {
    return { ...base, label, error: `Unknown protocol "${protocol}"` };
  }
  if (!host) return { ...base, label, type: type as Proxy["type"], error: "Missing host" };
  if (!isPort(portValue)) return { ...base, label, type: type as Proxy["type"], error: "Invalid port" };

  return {
    ...base,
    label: label || undefined,
    type: type as Proxy["type"],
    host,
    port: Number(portValue),
    username: username || undefined,
    password: password || undefined
  };
}

export function parseBulkText(text: string, format: "url" | "csv"): ParsedProxyLine[] {
  const lines = text.split(/\r?\n/);
  const parsed: ParsedProxyLine[] = [];
  let firstCsvRow = true;

  lines.forEach((raw, index) => {
    if (!raw.trim()) return;
    const lineNumber = index + 1;

    if (format === "csv") {
      const cells = splitCsvLine(raw).map((cell) => cell.toLowerCase());
      const isHeader =
        firstCsvRow &&
        (cells[0] === "label" || cells[0] === "name") &&
        (cells[1] === "protocol" || cells[1] === "type");
      firstCsvRow = false;
      if (isHeader) return;
      parsed.push(parseCsvLine(raw, lineNumber));
      return;
    }

    parsed.push(parseUrlLine(raw, lineNumber));
  });

  return parsed;
}
