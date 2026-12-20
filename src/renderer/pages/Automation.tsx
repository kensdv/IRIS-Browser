import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  CheckCircle2,
  Clock3,
  Cookie,
  Globe2,
  Layers,
  MousePointerClick,
  Play,
  RefreshCw,
  Terminal,
  Type,
  Zap
} from "lucide-react";
import { Badge, Button, Checkbox, PageHeader, StatusDot } from "../components/ui";
import { cn } from "../lib/utils";
import type { Profile, RunningInstance, SyncActionType } from "../../shared/ipc";

export function Automation() {
  const navigate = useNavigate();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [instances, setInstances] = useState<RunningInstance[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [actionType, setActionType] = useState<SyncActionType>("navigate");
  const [url, setUrl] = useState("https://example.com");
  const [selector, setSelector] = useState("");
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("600");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: number; total: number; errors: { profileId: string; error: string }[] } | null>(null);
  const [logLines, setLogLines] = useState<string[]>([]);

  const load = useCallback(async () => {
    const [profileList, running] = await Promise.all([
      window.iris.profiles.list(false).catch(() => [] as Profile[]),
      window.iris.browser.getAllInstances().catch(() => [] as RunningInstance[])
    ]);
    setProfiles(profileList);
    setInstances(running);
    setSelected((current) => {
      const runningIds = new Set(running.map((item) => item.profileId));
      const next = new Set<string>();
      for (const id of current) if (runningIds.has(id)) next.add(id);
      if (next.size === 0) for (const id of runningIds) next.add(id);
      return next;
    });
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("iris:data-changed", refresh);
    return () => window.removeEventListener("iris:data-changed", refresh);
  }, [load]);

  const runningById = useMemo(() => new Map(instances.map((instance) => [instance.profileId, instance])), [instances]);
  const runningProfiles = profiles.filter((profile) => runningById.has(profile.id));

  const toggle = (id: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const runSync = async () => {
    setBusy(true);
    setResult(null);
    try {
      const payload =
        actionType === "navigate"
          ? { type: actionType, url }
          : actionType === "click"
            ? { type: actionType, selector }
            : actionType === "type"
              ? { type: actionType, selector, text }
              : actionType === "scroll"
                ? { type: actionType, amount: Number(amount) || 600 }
                : { type: actionType };
      const response = await window.iris.browser.syncAction(Array.from(selected), payload as any);
      setResult(response);
      setLogLines((current) => [
        `[${new Date().toLocaleTimeString()}] ${actionType} → ${response.ok}/${response.total} profile(s)` +
          (response.errors.length ? ` · ${response.errors.length} error(s)` : ""),
        ...current
      ].slice(0, 8));
    } catch (error) {
      setResult({ ok: 0, total: selected.size, errors: [{ profileId: "all", error: (error as Error).message }] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="iris-studio-bg iris-scroll h-full min-h-0 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1380px] px-5 pb-10 pt-5">
        <PageHeader
          eyebrow="Scale like a professional"
          title="Automation"
          subtitle="Action Synchronizer, Cookie Robot and mass actions for routine work across profiles."
          actions={
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => void load()}>
                <RefreshCw className="h-4 w-4" />
                Refresh running
              </Button>
              <Button variant="secondary" onClick={() => navigate("/tasks")}>
                <Clock3 className="h-4 w-4" />
                Tasks & reminders
              </Button>
            </div>
          }
        />

        <div className="mt-5 grid gap-4 xl:grid-cols-[1.35fr_1fr]">
          {/* Action Synchronizer */}
          <div className="overflow-hidden rounded-2xl border border-iris-border bg-iris-bg-raised shadow-card">
            <div className="flex items-center justify-between border-b border-iris-border px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-iris-accent-soft text-iris-accent">
                  <Zap className="h-4.5 w-4.5" />
                </span>
                <div>
                  <div className="text-[13px] font-semibold text-iris-text">Action Synchronizer</div>
                  <div className="text-[11px] text-iris-text-muted">Send one action to every running profile at the same time.</div>
                </div>
              </div>
              <Badge variant="success">{runningProfiles.length} running</Badge>
            </div>

            <div className="grid gap-4 p-4 lg:grid-cols-[240px_1fr]">
              <div className="rounded-xl border border-iris-border bg-iris-bg-subtle p-3">
                <div className="flex items-center justify-between px-0.5 pb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-iris-text-muted">Running profiles</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelected(
                        selected.size === runningProfiles.length
                          ? new Set()
                          : new Set(runningProfiles.map((profile) => profile.id))
                      )
                    }
                    className="text-[10.5px] font-medium text-iris-accent hover:underline"
                  >
                    {selected.size === runningProfiles.length && runningProfiles.length > 0 ? "Clear" : "Select all"}
                  </button>
                </div>
                <div className="max-h-[260px] space-y-1 overflow-y-auto iris-scroll">
                  {runningProfiles.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-iris-border px-3 py-6 text-center text-[11px] text-iris-text-muted">
                      Launch profiles from the dashboard or Profiles page to sync actions here.
                    </div>
                  ) : (
                    runningProfiles.map((profile) => (
                      <label key={profile.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-iris-bg-hover">
                        <Checkbox checked={selected.has(profile.id)} onChange={(event) => toggle(profile.id, event.target.checked)} aria-label={`Select ${profile.name}`} />
                        <StatusDot tone="success" pulse />
                        <span className="min-w-0 flex-1 truncate text-[12px] text-iris-text">{profile.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {([
                    { value: "navigate", label: "Open URL", icon: <Globe2 className="h-3.5 w-3.5" /> },
                    { value: "reload", label: "Reload", icon: <RefreshCw className="h-3.5 w-3.5" /> },
                    { value: "click", label: "Click element", icon: <MousePointerClick className="h-3.5 w-3.5" /> },
                    { value: "type", label: "Type text", icon: <Type className="h-3.5 w-3.5" /> },
                    { value: "scroll", label: "Scroll", icon: <Activity className="h-3.5 w-3.5" /> }
                  ] as { value: SyncActionType; label: string; icon: React.ReactNode }[]).map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setActionType(item.value)}
                      className={cn(
                        "flex h-9 items-center gap-2 rounded-lg border px-2.5 text-[11.5px] font-medium transition-all",
                        actionType === item.value
                          ? "border-iris-accent/50 bg-iris-accent-soft text-iris-accent shadow-[inset_0_0_0_1px_var(--iris-accent-soft)]"
                          : "border-iris-border bg-iris-bg-base text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
                      )}
                    >
                      {item.icon}
                      {item.label}
                    </button>
                  ))}
                </div>

                {(actionType === "navigate" || actionType === "reload") && (
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-iris-text-dim">URL to open</span>
                    <input
                      value={url}
                      onChange={(event) => setUrl(event.target.value)}
                      placeholder="https://example.com"
                      className="h-9 w-full rounded-lg border border-iris-border bg-iris-bg-inset px-3 text-[12.5px] text-iris-text outline-none focus:border-iris-accent focus:bg-iris-bg-raised focus:ring-2 focus:ring-iris-accent-soft"
                    />
                  </label>
                )}
                {(actionType === "click" || actionType === "type") && (
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-iris-text-dim">CSS selector</span>
                    <input
                      value={selector}
                      onChange={(event) => setSelector(event.target.value)}
                      placeholder="button[type=submit]"
                      className="h-9 w-full rounded-lg border border-iris-border bg-iris-bg-inset px-3 font-mono text-[12px] text-iris-text outline-none focus:border-iris-accent focus:bg-iris-bg-raised focus:ring-2 focus:ring-iris-accent-soft"
                    />
                  </label>
                )}
                {actionType === "type" && (
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-iris-text-dim">Text to enter</span>
                    <input
                      value={text}
                      onChange={(event) => setText(event.target.value)}
                      placeholder="Hello from IRIS"
                      className="h-9 w-full rounded-lg border border-iris-border bg-iris-bg-inset px-3 text-[12.5px] text-iris-text outline-none focus:border-iris-accent focus:bg-iris-bg-raised focus:ring-2 focus:ring-iris-accent-soft"
                    />
                  </label>
                )}
                {actionType === "scroll" && (
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-iris-text-dim">Pixels to scroll</span>
                    <input
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      type="number"
                      className="h-9 w-full rounded-lg border border-iris-border bg-iris-bg-inset px-3 text-[12.5px] text-iris-text outline-none focus:border-iris-accent focus:bg-iris-bg-raised focus:ring-2 focus:ring-iris-accent-soft"
                    />
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button onClick={() => void runSync()} disabled={busy || selected.size === 0}>
                    <Play className="h-3.5 w-3.5" />
                    {busy ? "Syncing…" : `Run on ${selected.size} profile${selected.size === 1 ? "" : "s"}`}
                  </Button>
                  {result && (
                    <span className={cn("text-[11.5px] font-medium", result.errors.length ? "text-iris-warn" : "text-iris-success")}>
                      {result.ok}/{result.total} succeeded
                      {result.errors.length ? ` · ${result.errors.length} failed` : ""}
                    </span>
                  )}
                </div>

                {result && result.errors.length > 0 && (
                  <div className="max-h-[110px] overflow-y-auto rounded-lg border border-iris-warn/30 bg-iris-warn-soft px-3 py-2 text-[11px] text-iris-warn iris-scroll">
                    {result.errors.map((item) => (
                      <div key={`${item.profileId}-${item.error}`} className="truncate">
                        {profiles.find((profile) => profile.id === item.profileId)?.name || item.profileId}: {item.error}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {logLines.length > 0 && (
              <div className="border-t border-iris-border bg-iris-bg-subtle px-4 py-2.5 font-mono text-[10.5px] text-iris-text-dim">
                {logLines.map((line, index) => (
                  <div key={index} className="truncate">{line}</div>
                ))}
              </div>
            )}
          </div>

          {/* Side tools */}
          <div className="space-y-4">
            {[
              {
                icon: <Cookie className="h-4.5 w-4.5" />,
                title: "Cookie Robot",
                text: "Warm up a profile by visiting sites and building natural cookie history.",
                badge: "Per profile",
                action: () => navigate("/profiles"),
                cta: "Open profiles"
              },
              {
                icon: <Layers className="h-4.5 w-4.5" />,
                title: "Mass actions",
                text: "Select many profiles to run, stop, clone, tag, move, set proxies, export or trash at once.",
                badge: "Bulk toolbar",
                action: () => navigate("/profiles"),
                cta: "Select profiles"
              },
              {
                icon: <Terminal className="h-4.5 w-4.5" />,
                title: "API & SDK",
                text: "Control profiles programmatically with the local REST API and tokens.",
                badge: "Developer",
                action: () => navigate("/settings"),
                cta: "API settings"
              },
              {
                icon: <Clock3 className="h-4.5 w-4.5" />,
                title: "Scheduled reminders",
                text: "Schedule profile launches and follow-ups; notifications fire anywhere in the app.",
                badge: "Global watcher",
                action: () => navigate("/tasks"),
                cta: "Open tasks"
              }
            ].map((card) => (
              <div key={card.title} className="rounded-2xl border border-iris-border bg-iris-bg-raised p-4 shadow-card">
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-iris-accent-soft text-iris-accent">
                    {card.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[12.5px] font-semibold text-iris-text">{card.title}</div>
                      <Badge variant="muted">{card.badge}</Badge>
                    </div>
                    <div className="mt-1 text-[11px] leading-relaxed text-iris-text-dim">{card.text}</div>
                    <button
                      type="button"
                      onClick={card.action}
                      className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-medium text-iris-accent hover:underline"
                    >
                      {card.cta} <CheckCircle2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
