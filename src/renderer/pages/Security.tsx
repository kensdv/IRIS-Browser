import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  CheckCircle2,
  Cloud,
  Cookie,
  Copy,
  Cpu,
  Eye,
  Fingerprint,
  Globe2,
  History,
  KeyRound,
  Layers,
  Lock,
  MonitorSmartphone,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  Wallet
} from "lucide-react";
import { Badge, Button, PageHeader, StatusDot } from "../components/ui";
import { useAuth } from "../components/AuthProvider";
import { cn } from "../lib/utils";
import type { DeviceSession, TotpSetup } from "../../shared/auth";

function timeAgo(ts?: number): string {
  if (!ts) return "just now";
  const seconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (seconds < 60) return "just now";
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function Security() {
  const navigate = useNavigate();
  const { session, status, refresh, signOut } = useAuth();
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [totp, setTotp] = useState<TotpSetup | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpMessage, setTotpMessage] = useState<string | null>(null);
  const [totpEnabled, setTotpEnabled] = useState(Boolean(session?.user.totpEnabled));
  const [health, setHealth] = useState<{ passed: boolean; message: string } | null>(null);
  const [cacheBusy, setCacheBusy] = useState(false);
  const [cacheNote, setCacheNote] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    setDevicesLoading(true);
    try {
      setDevices(await window.iris.auth.listDevices());
    } catch {
      setDevices([]);
    } finally {
      setDevicesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDevices();
    window.iris.settings
      .getHealthCheck()
      .then((result) => setHealth({ passed: result.passed, message: result.message }))
      .catch(() => setHealth(null));
    const interval = window.setInterval(() => void loadDevices(), 20_000);
    return () => window.clearInterval(interval);
  }, [loadDevices]);

  useEffect(() => {
    setTotpEnabled(Boolean(session?.user.totpEnabled));
  }, [session]);

  const licenseKey = session?.user.licenseKey || session?.licenseKey || "—";
  const expiresAt = session?.user.licenseExpiresAt;

  const copyText = async (text: string, kind: "key" | "secret") => {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === "key") {
        setCopiedKey(true);
        window.setTimeout(() => setCopiedKey(false), 1600);
      } else {
        setCopiedSecret(true);
        window.setTimeout(() => setCopiedSecret(false), 1600);
      }
    } catch {
      // Best effort.
    }
  };

  const startTotp = async () => {
    setTotpBusy(true);
    setTotpMessage(null);
    try {
      const setup = await window.iris.auth.totpSetup();
      setTotp(setup);
      setTotpCode("");
    } catch (error) {
      setTotpMessage((error as Error).message);
    } finally {
      setTotpBusy(false);
    }
  };

  const enableTotp = async () => {
    setTotpBusy(true);
    setTotpMessage(null);
    try {
      const result = await window.iris.auth.totpEnable(totpCode);
      if (result.ok) {
        setTotpEnabled(true);
        setTotp(null);
        setTotpCode("");
        setTotpMessage("Two-factor authentication enabled.");
        await refresh();
      } else {
        setTotpMessage(result.error || "Invalid code.");
      }
    } finally {
      setTotpBusy(false);
    }
  };

  const disableTotp = async () => {
    setTotpBusy(true);
    setTotpMessage(null);
    try {
      const result = await window.iris.auth.totpDisable(totpCode);
      if (result.ok) {
        setTotpEnabled(false);
        setTotpCode("");
        setTotpMessage("Two-factor authentication disabled.");
        await refresh();
      } else {
        setTotpMessage(result.error || "Invalid code.");
      }
    } finally {
      setTotpBusy(false);
    }
  };

  const revoke = async (device: DeviceSession) => {
    const result = await window.iris.auth.revokeDevice(device.id);
    if (result.revokedCurrent) {
      await signOut();
      return;
    }
    await loadDevices();
  };

  const clearCache = async () => {
    setCacheBusy(true);
    try {
      await window.iris.settings.clearChromeData();
      setCacheNote("Browser caches cleared. Profiles keep their saved cookies and storage.");
    } catch (error) {
      setCacheNote(`Could not clear cache: ${(error as Error).message}`);
    } finally {
      setCacheBusy(false);
    }
  };

  const protections = [
    { icon: <Fingerprint className="h-4 w-4" />, title: "Browser fingerprint protection", text: "Coherent user agent, navigator, screen, hardware and locale per profile.", action: "Verify", onClick: () => navigate("/profiles") },
    { icon: <Cpu className="h-4 w-4" />, title: "Device fingerprint protection", text: "CPU cores, RAM, GPU renderer, WebGL and audio seeds aligned to one real machine.", action: "Profiles", onClick: () => navigate("/profiles") },
    { icon: <Globe2 className="h-4 w-4" />, title: "IP, DNS & WebRTC protection", text: "One exit per profile with proxy relay, WebRTC leak guard and geo/timezone matching.", action: "Proxies", onClick: () => navigate("/proxies") },
    { icon: <History className="h-4 w-4" />, title: "Cache, session & history protection", text: "Isolated chrome data directories, saved tabs and clean cache controls.", action: "Clear cache", onClick: () => void clearCache(), busy: cacheBusy },
    { icon: <Eye className="h-4 w-4" />, title: "Canvas 2D & WebGL protection", text: "Canvas noise, WebGL vendor/renderer, shader and texture consistency.", action: "Fingerprint", onClick: () => navigate("/profiles") },
    { icon: <Cookie className="h-4 w-4" />, title: "Cookies & extensions protection", text: "Per-profile cookie jars, extension assignments, wallet vault storage and import.", action: "Extensions", onClick: () => navigate("/extensions") },
    { icon: <Cloud className="h-4 w-4" />, title: "Secure cloud infrastructure", text: status?.backend === "mongodb" ? `Licenses and sessions synced to MongoDB "${status.database || "iris_browser"}".` : "Local encrypted store; add IRIS_MONGODB_URI to enable MongoDB cloud sync.", action: "Database", onClick: () => undefined },
    { icon: <Share2 className="h-4 w-4" />, title: "No-password session sharing", text: "Share a running profile session or invite a teammate without exposing passwords.", action: "Share", onClick: () => navigate("/profiles") },
    { icon: <Layers className="h-4 w-4" />, title: "Precise profile permissions", text: "Full access, can edit or can run roles, plus folder and workspace permissions.", action: "Team", onClick: () => navigate("/team") },
    { icon: <Users className="h-4 w-4" />, title: "No-password user invitation", text: "Invite freelancers and VAs by email; they receive access to selected work profiles only.", action: "Invite", onClick: () => navigate("/team") },
    { icon: <MonitorSmartphone className="h-4 w-4" />, title: "Device session tracking", text: "See every device signed into this license and terminate unwanted sessions instantly.", action: "Devices", onClick: () => document.getElementById("devices")?.scrollIntoView({ behavior: "smooth" }) },
    { icon: <KeyRound className="h-4 w-4" />, title: "2FA authentication", text: "Protect your license login with a TOTP authenticator app (Google Authenticator, Authy, 1Password).", action: "2FA", onClick: () => document.getElementById("two-factor")?.scrollIntoView({ behavior: "smooth" }) },
    { icon: <Wallet className="h-4 w-4" />, title: "Wallet vault protection", text: "Decrypt MetaMask/Phantom vaults from local extension storage with Ledger/Trezor replacement.", action: "Wallet Hub", onClick: () => navigate("/wallet-hub") },
    { icon: <Lock className="h-4 w-4" />, title: "End-to-end encryption", text: "AES-256-GCM for local license/account storage; scrypt password hashing and TLS for MongoDB.", action: "AES-256", onClick: () => undefined },
    { icon: <Smartphone className="h-4 w-4" />, title: "Login from any device", text: "One license works on Windows, macOS and Linux — one active browser instance at a time.", action: "License", onClick: () => undefined }
  ];

  return (
    <div className="iris-studio-bg iris-scroll h-full min-h-0 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1380px] px-5 pb-10 pt-5">
        <PageHeader
          eyebrow="Seriously secure, on every level"
          title="Security & license"
          subtitle="Your license, devices, 2FA and every layer of profile protection in one place."
          actions={
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => void loadDevices()}>
                <RefreshCw className={cn("h-4 w-4", devicesLoading && "animate-spin")} />
                Refresh devices
              </Button>
              <Button variant="secondary" onClick={() => navigate("/settings")}>
                <ShieldCheck className="h-4 w-4" />
                Settings
              </Button>
            </div>
          }
        />

        <div className="mt-5 grid gap-4 xl:grid-cols-[1.1fr_1fr]">
          {/* License */}
          <div className="relative overflow-hidden rounded-2xl border border-iris-border bg-iris-bg-raised p-5 shadow-card">
            <div className="iris-hero-grid pointer-events-none absolute inset-0 opacity-40" />
            <div className="relative">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-iris-accent-soft text-iris-accent">
                    <KeyRound className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-[14px] font-semibold text-iris-text">IRIS license</div>
                    <div className="text-[11px] text-iris-text-muted">One license · one active browser instance · any device</div>
                  </div>
                </div>
                <Badge variant="success">Active</Badge>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-iris-border bg-iris-bg-subtle px-3 py-3">
                <span className="font-mono text-[16px] font-semibold tracking-[0.1em] text-iris-text">{licenseKey}</span>
                <button
                  type="button"
                  onClick={() => void copyText(licenseKey, "key")}
                  className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-iris-border bg-iris-bg-raised px-2.5 text-[11px] font-medium text-iris-text transition-colors hover:bg-iris-bg-hover"
                >
                  {copiedKey ? <Check className="h-3.5 w-3.5 text-iris-success" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey ? "Copied" : "Copy"}
                </button>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <div className="rounded-xl border border-iris-border bg-iris-bg-subtle p-3">
                  <div className="text-[10px] uppercase tracking-wide text-iris-text-muted">Plan</div>
                  <div className="mt-1 text-[12.5px] font-semibold capitalize text-iris-text">{session?.user.plan || "trial"}</div>
                </div>
                <div className="rounded-xl border border-iris-border bg-iris-bg-subtle p-3">
                  <div className="text-[10px] uppercase tracking-wide text-iris-text-muted">Expires</div>
                  <div className="mt-1 text-[12.5px] font-semibold text-iris-text">
                    {expiresAt ? new Date(expiresAt).toLocaleDateString() : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-iris-border bg-iris-bg-subtle p-3">
                  <div className="text-[10px] uppercase tracking-wide text-iris-text-muted">Workspace</div>
                  <div className="mt-1 truncate text-[12.5px] font-semibold text-iris-text">{session?.user.workspace}</div>
                </div>
              </div>
              <div className="mt-3 text-[11px] leading-relaxed text-iris-text-dim">
                Signed in as <span className="font-medium text-iris-text">{session?.user.email}</span>. If another computer signs in
                with this license while this one is active, it is blocked until this session signs out or you revoke it below.
              </div>
            </div>
          </div>

          {/* 2FA */}
          <div id="two-factor" className="rounded-2xl border border-iris-border bg-iris-bg-raised p-5 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-iris-info-soft text-iris-info">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-[14px] font-semibold text-iris-text">Two-factor authentication</div>
                  <div className="text-[11px] text-iris-text-muted">TOTP authenticator app · 6-digit codes</div>
                </div>
              </div>
              <Badge variant={totpEnabled ? "success" : "muted"}>{totpEnabled ? "Enabled" : "Off"}</Badge>
            </div>

            {!totpEnabled && !totp && (
              <div className="mt-4">
                <p className="text-[11.5px] leading-relaxed text-iris-text-dim">
                  Add a second step to license login. Works with Google Authenticator, Authy, 1Password, Bitwarden and any TOTP app.
                </p>
                <Button className="mt-3" size="sm" onClick={() => void startTotp()} disabled={totpBusy}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Set up 2FA
                </Button>
              </div>
            )}

            {totp && (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-iris-border bg-iris-bg-subtle p-3">
                  <div className="text-[10.5px] font-medium uppercase tracking-wide text-iris-text-muted">Manual setup key</div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <code className="min-w-0 flex-1 break-all font-mono text-[12.5px] font-semibold tracking-[0.08em] text-iris-text">{totp.secret}</code>
                    <button
                      type="button"
                      onClick={() => void copyText(totp.secret, "secret")}
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-iris-border bg-iris-bg-raised text-iris-text-dim hover:bg-iris-bg-hover"
                      aria-label="Copy 2FA secret"
                    >
                      {copiedSecret ? <Check className="h-3.5 w-3.5 text-iris-success" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <div className="mt-2 truncate font-mono text-[10px] text-iris-text-muted" title={totp.otpauth}>{totp.otpauth}</div>
                </div>
                <div className="flex gap-2">
                  <input
                    value={totpCode}
                    onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="6-digit code"
                    inputMode="numeric"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-iris-border bg-iris-bg-inset px-3 text-center font-mono text-[14px] tracking-[0.25em] text-iris-text outline-none focus:border-iris-accent"
                  />
                  <Button size="sm" onClick={() => void enableTotp()} disabled={totpBusy || totpCode.length !== 6}>
                    Verify & enable
                  </Button>
                </div>
              </div>
            )}

            {totpEnabled && (
              <div className="mt-4 space-y-3">
                <p className="text-[11.5px] leading-relaxed text-iris-text-dim">
                  2FA is active. License and email sign-ins require a 6-digit code. Enter a current code to disable it.
                </p>
                <div className="flex gap-2">
                  <input
                    value={totpCode}
                    onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="6-digit code"
                    inputMode="numeric"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-iris-border bg-iris-bg-inset px-3 text-center font-mono text-[14px] tracking-[0.25em] text-iris-text outline-none focus:border-iris-accent"
                  />
                  <Button variant="secondary" size="sm" onClick={() => void disableTotp()} disabled={totpBusy || totpCode.length !== 6}>
                    Disable 2FA
                  </Button>
                </div>
              </div>
            )}

            {totpMessage && (
              <div className="mt-3 rounded-lg bg-iris-bg-subtle px-3 py-2 text-[11.5px] text-iris-text-dim">{totpMessage}</div>
            )}
          </div>
        </div>

        {/* Devices */}
        <div id="devices" className="mt-4 overflow-hidden rounded-2xl border border-iris-border bg-iris-bg-raised shadow-card">
          <div className="flex items-center justify-between border-b border-iris-border px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-iris-accent-soft text-iris-accent">
                <MonitorSmartphone className="h-4.5 w-4.5" />
              </span>
              <div>
                <div className="text-[13px] font-semibold text-iris-text">Device sessions</div>
                <div className="text-[11px] text-iris-text-muted">Active sign-ins for this license. Revoke any device you don’t recognise.</div>
              </div>
            </div>
            <Badge variant="muted">{devices.length} active</Badge>
          </div>
          <div className="divide-y divide-iris-border">
            {devices.length === 0 ? (
              <div className="px-4 py-8 text-center text-[12px] text-iris-text-muted">
                {devicesLoading ? "Loading devices…" : "No device sessions found."}
              </div>
            ) : (
              devices.map((device) => (
                <div key={device.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="grid h-9 w-9 place-items-center rounded-xl border border-iris-border bg-iris-bg-subtle text-iris-text-dim">
                    <MonitorSmartphone className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[12.5px] font-semibold text-iris-text">{device.hostname}</span>
                      {device.current && <Badge variant="success">This device</Badge>}
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-iris-text-muted">
                      {device.platform}{device.appVersion ? ` · IRIS ${device.appVersion}` : ""} · last seen {timeAgo(device.lastSeenAt)}
                    </div>
                  </div>
                  <StatusDot tone={device.current ? "success" : "idle"} pulse={device.current} />
                  <button
                    type="button"
                    onClick={() => void revoke(device)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors",
                      device.current
                        ? "border-iris-border text-iris-text-dim hover:border-iris-danger/40 hover:bg-iris-danger-soft hover:text-iris-danger"
                        : "border-iris-border text-iris-text-dim hover:border-iris-danger/40 hover:bg-iris-danger-soft hover:text-iris-danger"
                    )}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {device.current ? "Sign out" : "Revoke"}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Protection features */}
        <div className="mt-5 flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-iris-text">Every layer covered</h2>
            <div className="text-[11.5px] text-iris-text-muted">Account, device, network, fingerprint and team protections included.</div>
          </div>
          {health && (
            <div className="hidden items-center gap-2 rounded-full border border-iris-border bg-iris-bg-raised px-3 py-1.5 text-[11px] text-iris-text-dim sm:flex">
              <CheckCircle2 className={cn("h-3.5 w-3.5", health.passed ? "text-iris-success" : "text-iris-warn")} />
              {health.message}
            </div>
          )}
        </div>
        {cacheNote && <div className="mt-2 rounded-lg bg-iris-bg-subtle px-3 py-2 text-[11.5px] text-iris-text-dim">{cacheNote}</div>}

        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {protections.map((item) => (
            <div key={item.title} className="iris-lift flex flex-col rounded-2xl border border-iris-border bg-iris-bg-raised p-4 shadow-card">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-iris-accent-soft text-iris-accent">{item.icon}</span>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-iris-text">{item.title}</div>
                  <div className="mt-1 text-[11px] leading-relaxed text-iris-text-dim">{item.text}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={item.onClick}
                disabled={Boolean((item as any).busy)}
                className="mt-3 inline-flex items-center gap-1 self-start text-[11px] font-semibold text-iris-accent hover:underline disabled:opacity-50"
              >
                {(item as any).busy ? "Working…" : item.action} <CheckCircle2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
