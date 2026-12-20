import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  Fingerprint,
  Globe2,
  Layers,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  Users
} from "lucide-react";
import { Logo } from "../components/brand";
import { useAuth } from "../components/AuthProvider";
import { cn } from "../lib/utils";

const FEATURES = [
  { icon: <Fingerprint className="h-4 w-4" />, title: "50+ fingerprint parameters", text: "Coherent UA, GPU, canvas, fonts, timezone and locale per profile." },
  { icon: <Globe2 className="h-4 w-4" />, title: "Proxy, DNS & WebRTC guard", text: "One isolated exit per identity with egress and geo matching." },
  { icon: <Layers className="h-4 w-4" />, title: "Workspaces & teams", text: "Share sessions without sharing passwords, with role-based access." },
  { icon: <Sparkles className="h-4 w-4" />, title: "Automation built in", text: "Cookie Robot, Action Synchronizer, tasks and a full local API." }
];

export function SignIn() {
  const { signIn, signUp, status, loading: authLoading } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [name, setName] = useState("");
  const [workspace, setWorkspace] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result =
        mode === "signup"
          ? await signUp({ name, workspace, email, password })
          : await signIn({ email, password });
      if (!result.ok) setError(result.error || "Something went wrong.");
    } catch (err) {
      setError((err as Error).message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const backendLabel = status?.backend === "mongodb" ? "MongoDB cloud sync" : "Local account store";

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-iris-bg-base text-iris-text">
      {/* drag strip + window controls */}
      <div className="iris-drag absolute inset-x-0 top-0 z-30 flex h-9 items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <Logo size={16} />
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-iris-text-dim">IRIS Browser</span>
        </div>
        <div className="iris-no-drag flex items-center gap-1">
          <button type="button" onClick={() => window.iris.window.minimize()} className="grid h-7 w-8 place-items-center rounded-md text-iris-text-muted hover:bg-iris-bg-hover hover:text-iris-text" aria-label="Minimize">—</button>
          <button type="button" onClick={() => window.iris.window.maximize()} className="grid h-7 w-8 place-items-center rounded-md text-iris-text-muted hover:bg-iris-bg-hover hover:text-iris-text" aria-label="Maximize">▢</button>
          <button type="button" onClick={() => window.iris.window.close()} className="grid h-7 w-8 place-items-center rounded-md text-iris-text-muted hover:bg-iris-danger-soft hover:text-iris-danger" aria-label="Close">✕</button>
        </div>
      </div>

      {/* Brand / showcase panel */}
      <div className="relative hidden w-[52%] overflow-hidden bg-[#07120F] p-10 text-white lg:flex lg:flex-col">
        <div className="absolute inset-0 bg-[radial-gradient(900px_500px_at_15%_0%,rgba(0,214,163,0.32),transparent_65%),radial-gradient(700px_500px_at_100%_100%,rgba(56,189,248,0.18),transparent_60%)]" />
        <div className="iris-hero-grid absolute inset-0 opacity-40" />
        <div className="relative z-10 flex h-full flex-col">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-[0_10px_30px_-10px_rgba(0,214,163,0.7)]">
              <Logo size={26} />
            </span>
            <div>
              <div className="text-[17px] font-semibold tracking-[0.22em]">IRIS</div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-emerald-200/70">Anti-detect workspace</div>
            </div>
          </div>

          <div className="mt-14 max-w-[520px]">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-400/10 px-3 py-1 text-[11px] font-medium text-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
              One browser. Hundreds of use cases.
            </div>
            <h1 className="mt-5 text-[42px] font-semibold leading-[1.05] tracking-[-0.035em]">
              Every account,<br />its own real machine.
            </h1>
            <p className="mt-4 max-w-[460px] text-[14px] leading-relaxed text-emerald-50/70">
              Create isolated browser profiles with coherent fingerprints, clean exits,
              saved sessions and team access — all from one calm workspace.
            </p>
          </div>

          {/* animated browser mock */}
          <div className="iris-float-soft relative mt-9 max-w-[520px] rounded-2xl border border-white/15 bg-white/[0.07] p-3 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)] backdrop-blur-md">
            <div className="flex items-center gap-2 px-1 pb-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FF6B6B]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#FFD166]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#00D6A3]" />
              <div className="ml-2 flex h-6 flex-1 items-center gap-2 rounded-full bg-black/25 px-3 text-[10px] text-emerald-50/60">
                <Lock className="h-2.5 w-2.5" />
                iris://profile/facebook-john
              </div>
            </div>
            <div className="rounded-xl bg-[#F7FAF9] p-3 text-[#1F2328]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#E5F7F1] text-[15px]">🦊</span>
                  <div>
                    <div className="text-[12px] font-semibold">Facebook — John S.</div>
                    <div className="text-[10px] text-[#57606A]">Windows 11 · Chrome 159 · 🇺🇸 US residential</div>
                  </div>
                </div>
                <span className="rounded-md border border-[#00A67E] bg-white px-3 py-1 text-[11px] font-semibold text-[#00A67E]">Run</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  ["Fingerprint", "Coherent", "bg-[#E5F7F1] text-[#007A5E]"],
                  ["Proxy exit", "New York", "bg-[#E8F3FD] text-[#1D7FD6]"],
                  ["Session", "Saved", "bg-[#FFF4DD] text-[#9A5B0B]"]
                ].map(([label, value, tone]) => (
                  <div key={label} className="rounded-lg border border-[#E4E8EC] bg-white p-2.5">
                    <div className="text-[9px] uppercase tracking-wide text-[#8C959F]">{label}</div>
                    <div className={cn("mt-1 inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-semibold", tone)}>{value}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E4E8EC]">
                <div className="iris-bar-fill h-full rounded-full bg-[#00A67E]" />
              </div>
              <div className="mt-2 flex items-center justify-between text-[10px] text-[#57606A]">
                <span>Launching isolated browser…</span>
                <span className="font-medium text-[#00A67E]">Proxy ✓ Fingerprint ✓ Cookies ✓</span>
              </div>
            </div>
          </div>

          <div className="mt-auto grid max-w-[520px] grid-cols-2 gap-3">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="flex gap-2.5 rounded-xl border border-white/10 bg-white/[0.045] p-3">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-400/15 text-emerald-200">
                  {feature.icon}
                </span>
                <div>
                  <div className="text-[12px] font-semibold text-white">{feature.title}</div>
                  <div className="mt-0.5 text-[10.5px] leading-relaxed text-emerald-50/55">{feature.text}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Form panel */}
      <div className="relative flex flex-1 items-center justify-center overflow-y-auto px-6 pb-10 pt-16">
        <div className="absolute right-8 top-12 hidden h-40 w-40 rounded-full bg-iris-accent-soft blur-3xl lg:block" />
        <div className="relative w-full max-w-[420px]">
          <div className="mb-7 lg:hidden">
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-iris-border bg-iris-bg-raised shadow-card">
              <Logo size={28} />
            </span>
          </div>
          <div className="inline-flex items-center gap-1 rounded-full border border-iris-border bg-iris-bg-inset p-1">
            <button
              type="button"
              onClick={() => { setMode("signup"); setError(null); }}
              className={cn(
                "rounded-full px-4 py-1.5 text-[12px] font-semibold transition-colors",
                mode === "signup" ? "bg-iris-accent text-iris-accent-ink shadow-sm" : "text-iris-text-dim hover:text-iris-text"
              )}
            >
              Create account
            </button>
            <button
              type="button"
              onClick={() => { setMode("signin"); setError(null); }}
              className={cn(
                "rounded-full px-4 py-1.5 text-[12px] font-semibold transition-colors",
                mode === "signin" ? "bg-iris-accent text-iris-accent-ink shadow-sm" : "text-iris-text-dim hover:text-iris-text"
              )}
            >
              Sign in
            </button>
          </div>

          <h2 className="mt-5 text-[28px] font-semibold tracking-[-0.03em] text-iris-text">
            {mode === "signup" ? "Start your workspace" : "Welcome back"}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-iris-text-dim">
            {mode === "signup"
              ? "Create your IRIS account. Your clients, profiles and preferences sync to your workspace."
              : "Sign in to continue managing your browser profiles and team."}
          </p>

          <form onSubmit={submit} className="mt-6 space-y-3.5">
            {mode === "signup" && (
              <>
                <label className="block">
                  <span className="mb-1.5 block text-[12px] font-medium text-iris-text-dim">Full name</span>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-iris-text-muted" />
                    <input
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Romeo Alvarez"
                      autoComplete="name"
                      className="h-11 w-full rounded-xl border border-iris-border bg-iris-bg-inset pl-10 pr-3 text-[13px] text-iris-text outline-none transition-all placeholder:text-iris-text-muted focus:border-iris-accent focus:bg-iris-bg-raised focus:ring-4 focus:ring-iris-accent-soft"
                    />
                  </div>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[12px] font-medium text-iris-text-dim">Workspace name <span className="text-iris-text-muted">(optional)</span></span>
                  <div className="relative">
                    <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-iris-text-muted" />
                    <input
                      value={workspace}
                      onChange={(event) => setWorkspace(event.target.value)}
                      placeholder="Northwind Media"
                      autoComplete="organization"
                      className="h-11 w-full rounded-xl border border-iris-border bg-iris-bg-inset pl-10 pr-3 text-[13px] text-iris-text outline-none transition-all placeholder:text-iris-text-muted focus:border-iris-accent focus:bg-iris-bg-raised focus:ring-4 focus:ring-iris-accent-soft"
                    />
                  </div>
                </label>
              </>
            )}
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-iris-text-dim">Email address</span>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-iris-text-muted" />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@company.com"
                  autoComplete="email"
                  required
                  className="h-11 w-full rounded-xl border border-iris-border bg-iris-bg-inset pl-10 pr-3 text-[13px] text-iris-text outline-none transition-all placeholder:text-iris-text-muted focus:border-iris-accent focus:bg-iris-bg-raised focus:ring-4 focus:ring-iris-accent-soft"
                />
              </div>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-iris-text-dim">Password</span>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-iris-text-muted" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                  minLength={mode === "signup" ? 8 : undefined}
                  className="h-11 w-full rounded-xl border border-iris-border bg-iris-bg-inset pl-10 pr-10 text-[13px] text-iris-text outline-none transition-all placeholder:text-iris-text-muted focus:border-iris-accent focus:bg-iris-bg-raised focus:ring-4 focus:ring-iris-accent-soft"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-iris-text-muted hover:bg-iris-bg-hover hover:text-iris-text"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            {error && (
              <div className="rounded-xl border border-iris-danger/30 bg-iris-danger-soft px-3 py-2.5 text-[12px] text-iris-danger">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="iris-run-btn flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-iris-accent text-[13px] font-semibold text-iris-accent-ink shadow-[0_10px_24px_-12px_var(--iris-accent-glow)] hover:bg-iris-accent-hi disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === "signup" ? <Sparkles className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
              {busy ? "Please wait…" : mode === "signup" ? "Create my workspace" : "Sign in to IRIS"}
            </button>
          </form>

          <div className="mt-5 flex items-center gap-2 rounded-xl border border-iris-border bg-iris-bg-subtle px-3 py-2.5 text-[11px] text-iris-text-dim">
            <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-lg", status?.backend === "mongodb" ? "bg-iris-success-soft text-iris-success" : "bg-iris-warn-soft text-iris-warn")}>
              {status?.backend === "mongodb" ? <Cloud className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            </span>
            <div className="min-w-0">
              <div className="font-medium text-iris-text">{backendLabel}</div>
              <div className="truncate text-[10.5px] text-iris-text-muted">
                {status?.backend === "mongodb"
                  ? `Connected to database "${status.database || "iris_browser"}"`
                  : status?.message || "Accounts are stored locally until IRIS_MONGODB_URI is configured."}
              </div>
            </div>
            <span className="ml-auto shrink-0 rounded-full bg-iris-bg-base px-2 py-0.5 text-[10px] font-medium text-iris-text-muted">
              {authLoading ? "…" : "Secure"}
            </span>
          </div>

          <div className="mt-6 flex items-center justify-center gap-4 text-[11px] text-iris-text-muted">
            <span className="inline-flex items-center gap-1"><Check className="h-3 w-3 text-iris-success" /> Isolated profiles</span>
            <span className="inline-flex items-center gap-1"><Check className="h-3 w-3 text-iris-success" /> Encrypted sessions</span>
            <span className="inline-flex items-center gap-1"><Copy className="h-3 w-3 text-iris-success" /> Team sharing</span>
          </div>
        </div>
      </div>
    </div>
  );
}
