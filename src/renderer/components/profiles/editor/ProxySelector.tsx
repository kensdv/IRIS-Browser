import React, { useState } from "react";
import { CheckCircle, ChevronDown, Globe, Loader2, Plus, XCircle, Zap } from "lucide-react";
import { Button, Input, Select } from "../../ui";
import { cn } from "../../../lib/utils";
import type { Proxy } from "../../../../shared/ipc";

type ProxyType = Proxy["type"];

const PROTOCOL_OPTIONS: { value: ProxyType; label: string }[] = [
  { value: "http", label: "HTTP" },
  { value: "https", label: "HTTPS" },
  { value: "socks5", label: "SOCKS5" },
  { value: "socks4", label: "SOCKS4" },
  { value: "ssh", label: "SSH" }
];

interface ProxySelectorProps {
  proxies: Proxy[];
  value: string;
  onChange: (id: string) => void;
  onCreated: (proxy: Proxy) => void;
}

export function ProxySelector({ proxies, value, onChange, onCreated }: ProxySelectorProps) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<ProxyType>("http");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<"working" | "not_working" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = proxies.find((proxy) => proxy.id === value);

  const reset = () => {
    setType("http");
    setHost("");
    setPort("");
    setUsername("");
    setPassword("");
    setLabel("");
    setError(null);
  };

  const handleSave = async () => {
    if (!host.trim() || !port.trim()) {
      setError("Host and port are required.");
      return;
    }
    const portNum = Number(port);
    if (!Number.isFinite(portNum) || portNum <= 0 || portNum > 65535) {
      setError("Port must be between 1 and 65535.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const proxy = await window.iris.proxies.create({
        label: label.trim() || `${type}://${host.trim()}:${portNum}`,
        type,
        host: host.trim(),
        port: portNum,
        username: username.trim() || undefined,
        password: password || undefined
      });
      onCreated(proxy);
      onChange(proxy.id);
      reset();
      setOpen(false);
    } catch (err) {
      setError((err as Error).message || "Failed to create proxy.");
    } finally {
      setSaving(false);
    }
  };

  const handleCheck = async () => {
    if (!value) return;
    setChecking(true);
    setCheckResult(null);
    try {
      const result = await window.iris.proxies.check(value);
      setCheckResult(result.success ? "working" : "not_working");
    } catch {
      setCheckResult("not_working");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Select
            label="Proxy / VPN"
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              setCheckResult(null);
            }}
            options={[
              { value: "", label: "Direct connection" },
              ...proxies.map((proxy) => ({
                value: proxy.id,
                label: `${proxy.label} · ${proxy.host}:${proxy.port}${proxy.kind === "vpn" ? " (VPN)" : ""}`
              }))
            ]}
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleCheck}
          disabled={!value || checking}
          title="Check selected proxy"
        >
          {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
          Check
        </Button>
      </div>

      {checkResult && (
        <div className="flex items-center gap-2 text-xs">
          {checkResult === "working" ? (
            <CheckCircle className="h-3.5 w-3.5 text-iris-success" />
          ) : (
            <XCircle className="h-3.5 w-3.5 text-iris-danger" />
          )}
          <span className={checkResult === "working" ? "text-iris-success" : "text-iris-danger"}>
            {checkResult === "working" ? "Proxy is working" : "Proxy check failed"}
          </span>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-xs text-iris-text-dim transition-colors hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold"
        >
          <Plus className="h-3.5 w-3.5" />
          Set a new proxy
          <ChevronDown className={cn("h-3 w-3 transition-transform", open && "rotate-180")} />
        </button>
        {selected && (
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-iris-text-muted">
            {selected.kind === "vpn" ? <Globe className="h-3 w-3" /> : <Zap className="h-3 w-3" />}
            {selected.host}:{selected.port}
          </span>
        )}
      </div>

      {open && (
        <div className="rounded-lg border border-iris-border bg-iris-bg-inset/60 p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Select
              label="Protocol"
              value={type}
              onChange={(e) => setType(e.target.value as ProxyType)}
              options={PROTOCOL_OPTIONS}
            />
            <Input label="Host" value={host} onChange={(e) => setHost(e.target.value)} placeholder="127.0.0.1" />
            <Input
              label="Port"
              value={port}
              onChange={(e) => setPort(e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="8080"
              inputMode="numeric"
            />
            <Input label="Label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Optional" />
            <Input label="Login" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username" />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="password"
            />
          </div>
          {error && <p className="mt-2 text-xs text-iris-danger">{error}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save to manager"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
