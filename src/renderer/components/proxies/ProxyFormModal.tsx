import React, { useEffect, useRef, useState } from "react";
import { Copy, RefreshCw, Upload } from "lucide-react";
import {
  Button,
  Input,
  Modal,
  SegmentedControl,
  Select,
  StatusDot,
  Textarea
} from "../ui";
import { cn } from "../../lib/utils";
import type { CreateProxy, Proxy, ProxyCheckResult } from "../../../shared/ipc";
import { copyText, countryFlag, formatProxyUrl } from "./helpers";

type ProxyTab = "proxy" | "vpn";

interface FormState {
  label: string;
  type: Proxy["type"];
  host: string;
  port: string;
  username: string;
  password: string;
  ip_change_url: string;
  vpn_protocol: string;
  vpn_config: string;
  network_os: string;
}

const EMPTY_FORM: FormState = {
  label: "",
  type: "http",
  host: "",
  port: "",
  username: "",
  password: "",
  ip_change_url: "",
  vpn_protocol: "WireGuard",
  vpn_config: "",
  network_os: "Windows 11"
};

const VPN_PROTOCOLS = ["WireGuard", "AmneziaWG", "OpenVPN", "VLESS"];

const NETWORK_OS_OPTIONS = [
  "Windows 11",
  "Windows 10",
  "macOS Sonoma",
  "macOS Ventura",
  "Ubuntu 22.04",
  "Android 14",
  "iOS 17"
];

interface ProxyFormModalProps {
  open: boolean;
  proxy: Proxy | null;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}

export function ProxyFormModal({ open, proxy, onClose, onChanged }: ProxyFormModalProps) {
  const [tab, setTab] = useState<ProxyTab>("proxy");
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [savedProxy, setSavedProxy] = useState<Proxy | null>(null);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<ProxyCheckResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTab(proxy?.kind === "vpn" ? "vpn" : "proxy");
    setCurrentId(proxy?.id ?? null);
    setSavedProxy(proxy);
    setCheckResult(null);
    setCopied(false);
    setError(null);
    setForm(
      proxy
        ? {
            label: proxy.label,
            type: proxy.type,
            host: proxy.host,
            port: proxy.port ? String(proxy.port) : "",
            username: proxy.username || "",
            password: proxy.password || "",
            ip_change_url: proxy.ip_change_url || "",
            vpn_protocol: proxy.vpn_protocol || "WireGuard",
            vpn_config: proxy.vpn_config || "",
            network_os: proxy.network_os || "Windows 11"
          }
        : EMPTY_FORM
    );
  }, [open, proxy]);

  const update = (patch: Partial<FormState>) => setForm((current) => ({ ...current, ...patch }));

  const isVpn = tab === "vpn";
  const portNumber = Number(form.port);
  const portValid = Number.isInteger(portNumber) && portNumber > 0 && portNumber <= 65535;
  const canSave = isVpn
    ? form.label.trim().length > 0 && Boolean(form.vpn_protocol) && form.vpn_config.trim().length > 0
    : form.label.trim().length > 0 && form.host.trim().length > 0 && portValid;

  const buildPayload = (): CreateProxy => {
    if (isVpn) {
      return {
        label: form.label.trim(),
        type: "http",
        host: "",
        port: 0,
        username: form.username.trim() || undefined,
        password: form.password || undefined,
        kind: "vpn",
        ip_change_url: undefined,
        vpn_protocol: form.vpn_protocol,
        vpn_config: form.vpn_config,
        network_os: form.network_os || undefined
      };
    }

    return {
      label: form.label.trim(),
      type: form.type,
      host: form.host.trim(),
      port: portNumber,
      username: form.username.trim() || undefined,
      password: form.password || undefined,
      kind: "proxy",
      ip_change_url: form.ip_change_url.trim() || undefined,
      vpn_protocol: undefined,
      vpn_config: undefined,
      network_os: undefined
    };
  };

  const persist = async (): Promise<Proxy> => {
    const payload = buildPayload();
    let saved: Proxy | undefined;

    if (currentId) {
      saved = await window.iris.proxies.update(currentId, payload);
    } else {
      saved = await window.iris.proxies.create(payload);
      setCurrentId(saved.id);
    }

    if (!saved) throw new Error("Could not save this connection");
    setSavedProxy(saved);
    await Promise.resolve(onChanged());
    return saved;
  };

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await persist();
      onClose();
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleCheck = async () => {
    if (!canSave || isVpn) return;
    setChecking(true);
    setCheckResult(null);
    setError(null);
    try {
      const saved = await persist();
      const result = await window.iris.proxies.check(saved.id);

      if (result.success) {
        const geo: Partial<CreateProxy> = {};
        if (result.ip) geo.ip = result.ip;
        if (result.country) geo.country = result.country;
        if (result.country_code) geo.country_code = result.country_code;
        if (result.city) geo.city = result.city;
        if (result.isp) geo.isp = result.isp;
        if (result.connection_type) geo.connection_type = result.connection_type;
        if (result.timezone) geo.timezone = result.timezone;
        if (result.network_fingerprint) geo.network_fingerprint = result.network_fingerprint;
        if (typeof result.udp === "boolean") geo.udp = result.udp ? 1 : 0;
        if (Object.keys(geo).length > 0) {
          await window.iris.proxies.update(saved.id, geo);
        }
      }

      setCheckResult(result);
      await Promise.resolve(onChanged());
    } catch (checkError) {
      setCheckResult({
        proxyId: currentId || "",
        success: false,
        error: (checkError as Error).message
      });
    } finally {
      setChecking(false);
    }
  };

  const handleCopy = async () => {
    const copiedOk = await copyText(
      formatProxyUrl({
        type: form.type,
        host: form.host.trim(),
        port: portValid ? portNumber : 0,
        username: form.username.trim() || undefined,
        password: form.password || undefined
      })
    );
    setCopied(copiedOk);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleConfigFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    update({ vpn_config: content });
    event.target.value = "";
  };

  const resultCountryCode = checkResult?.country_code || savedProxy?.country_code;
  const resultIp = checkResult?.ip || savedProxy?.ip;
  const resultCity = checkResult?.city || savedProxy?.city;
  const resultIsp = checkResult?.isp || savedProxy?.isp;
  const resultConnection = checkResult?.connection_type || savedProxy?.connection_type;

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={currentId ? (isVpn ? "Edit VPN" : "Edit proxy") : isVpn ? "Add VPN" : "Add proxy"}
      description="Credentials are stored encrypted on this device."
      size="xl"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <SegmentedControl
            value={tab}
            onChange={(value) => {
              setTab(value);
              setCheckResult(null);
              setError(null);
            }}
            ariaLabel="Proxy or VPN"
            options={[
              { value: "proxy", label: "Proxy" },
              { value: "vpn", label: "VPN" }
            ]}
          />
          {isVpn ? (
            <span className="text-[11px] text-iris-text-muted">WireGuard, AmneziaWG, OpenVPN or VLESS</span>
          ) : (
            <span className="text-[11px] text-iris-text-muted">HTTP, HTTPS, SOCKS4, SOCKS5 or SSH</span>
          )}
        </div>

        <Input
          label="Label"
          value={form.label}
          onChange={(event) => update({ label: event.target.value })}
          placeholder={isVpn ? "e.g. Frankfurt VPN" : "e.g. US residential"}
          autoFocus
        />

        {isVpn ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="VPN protocol"
                value={form.vpn_protocol}
                onChange={(event) => update({ vpn_protocol: event.target.value })}
                options={VPN_PROTOCOLS.map((protocol) => ({ value: protocol, label: protocol }))}
              />
              <Select
                label="Network OS fingerprint"
                value={form.network_os}
                onChange={(event) => update({ network_os: event.target.value })}
                options={NETWORK_OS_OPTIONS.map((option) => ({ value: option, label: option }))}
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-iris-text-dim">Config</span>
                <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                  <Upload className="h-3.5 w-3.5" />
                  Upload .conf / .ovpn
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".conf,.ovpn"
                  className="hidden"
                  onChange={handleConfigFile}
                />
              </div>
              <Textarea
                value={form.vpn_config}
                onChange={(event) => update({ vpn_config: event.target.value })}
                rows={8}
                spellCheck={false}
                className="font-mono text-[11px]"
                placeholder={"[Interface]\nPrivateKey = ...\nAddress = 10.8.0.2/32\n\n[Peer]\nPublicKey = ...\nEndpoint = vpn.example.com:51820"}
              />
            </div>

            {form.vpn_protocol === "OpenVPN" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Login (OpenVPN)"
                  value={form.username}
                  onChange={(event) => update({ username: event.target.value })}
                  placeholder="Optional"
                />
                <Input
                  label="Password (OpenVPN)"
                  value={form.password}
                  onChange={(event) => update({ password: event.target.value })}
                  type="password"
                  placeholder="Optional"
                />
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Protocol"
                value={form.type}
                onChange={(event) => update({ type: event.target.value as Proxy["type"] })}
                options={[
                  { value: "http", label: "HTTP" },
                  { value: "https", label: "HTTPS" },
                  { value: "socks5", label: "SOCKS5" },
                  { value: "socks4", label: "SOCKS4" },
                  { value: "ssh", label: "SSH" }
                ]}
              />
              <Input
                label="Port"
                value={form.port}
                onChange={(event) => update({ port: event.target.value })}
                inputMode="numeric"
                placeholder="8080"
              />
            </div>

            <Input
              label="Host"
              value={form.host}
              onChange={(event) => update({ host: event.target.value })}
              placeholder="127.0.0.1"
              spellCheck={false}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Login (optional)"
                value={form.username}
                onChange={(event) => update({ username: event.target.value })}
                autoComplete="off"
              />
              <Input
                label="Password (optional)"
                value={form.password}
                onChange={(event) => update({ password: event.target.value })}
                type="password"
                autoComplete="new-password"
              />
            </div>

            <Input
              label="URL for IP change"
              value={form.ip_change_url}
              onChange={(event) => update({ ip_change_url: event.target.value })}
              placeholder="https://provider.example.com/change-ip?token=..."
              spellCheck={false}
            />

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={handleCheck} disabled={checking || !canSave}>
                <RefreshCw className={cn("h-3.5 w-3.5", checking && "animate-spin")} />
                {checking ? "Checking..." : "Check proxy"}
              </Button>
              <Button variant="ghost" size="sm" onClick={handleCopy} disabled={!form.host.trim() || !portValid}>
                <Copy className="h-3.5 w-3.5" />
                {copied ? "Copied" : "Copy proxy"}
              </Button>
            </div>

            {checkResult && (
              <div
                className={cn(
                  "rounded-md border px-3 py-2 text-xs",
                  checkResult.success
                    ? "border-iris-success/40 bg-iris-success-soft/60"
                    : "border-iris-danger/40 bg-iris-danger-soft/60"
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <StatusDot tone={checkResult.success ? "success" : "danger"} />
                  <span className="font-medium text-iris-text">
                    {checkResult.success ? "Available" : "Unavailable"}
                  </span>
                  {checkResult.success && resultCountryCode && (
                    <span className="inline-flex items-center gap-1 text-iris-text-dim">
                      <span className="text-sm leading-none">{countryFlag(resultCountryCode)}</span>
                      {resultCountryCode.toUpperCase()}
                    </span>
                  )}
                  {typeof checkResult.responseTime === "number" && (
                    <span className="text-iris-text-muted">{checkResult.responseTime} ms</span>
                  )}
                </div>
                {checkResult.success && (
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-iris-text-dim">
                    {resultIp && <span>IP {resultIp}</span>}
                    {resultCity && <span>{resultCity}</span>}
                    {resultIsp && <span>{resultIsp}</span>}
                    {resultConnection && <span>{resultConnection}</span>}
                  </div>
                )}
                {checkResult.error && (
                  <div className="mt-1 text-[11px] text-iris-danger">{checkResult.error}</div>
                )}
              </div>
            )}
          </>
        )}

        {error && <div className="text-xs text-iris-danger">{error}</div>}

        <div className="flex justify-end gap-2 border-t border-iris-border pt-3">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || !canSave}>
            {saving ? "Saving..." : isVpn ? "Save to manager" : currentId ? "Save changes" : "Add proxy"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
