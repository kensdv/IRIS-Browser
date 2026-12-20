import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock3,
  Cookie,
  Fingerprint,
  Globe2,
  Layers,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Users,
  Wallet,
  Zap
} from "lucide-react";
import { Badge, Button, CountryFlag, StatusDot } from "../components/ui";
import { ProfileIconValue } from "../components/profiles/SocialIcon";
import { useAuth } from "../components/AuthProvider";
import { cn } from "../lib/utils";
import type { ActionLog, Profile, ProfileTask, Proxy, RunningInstance, TeamMember } from "../../shared/ipc";

interface DashboardProfile extends Profile {
  tags?: { id: string; name: string; color: string }[];
}

function parseCountry(profile: Profile): { code?: string; name?: string } {
  if (!profile.expected_geo_json) return {};
  try {
    const geo = JSON.parse(profile.expected_geo_json);
    return { code: geo.countryCode, name: geo.country };
  } catch {
    return {};
  }
}

function storageCookies(profile: Profile): number {
  try {
    const parsed = JSON.parse(profile.storage_json || "{}");
    return Number(parsed.cookies ?? parsed.cookieCount ?? parsed.cookie_count ?? 0) || 0;
  } catch {
    return 0;
  }
}

function timeAgo(ts?: number): string {
  if (!ts) return "Never";
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function Dashboard() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const [profiles, setProfiles] = useState<DashboardProfile[]>([]);
  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [instances, setInstances] = useState<Map<string, RunningInstance>>(new Map());
  const [tasks, setTasks] = useState<ProfileTask[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [profileList, proxyList, running, taskList, memberList, logList] = await Promise.all([
        window.iris.profiles.list(false).catch(() => [] as Profile[]),
        window.iris.proxies.list().catch(() => [] as Proxy[]),
        window.iris.browser.getAllInstances().catch(() => [] as RunningInstance[]),
        window.iris.tasks.list().catch(() => [] as ProfileTask[]),
        window.iris.team.listMembers().catch(() => [] as TeamMember[]),
        window.iris.log.list(8).catch(() => [] as ActionLog[])
      ]);
      setProfiles(profileList as DashboardProfile[]);
      setProxies(proxyList);
      setInstances(new Map(running.map((instance) => [instance.profileId, instance])));
      setTasks(taskList);
      setMembers(memberList);
      setLogs(logList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("iris:data-changed", refresh);
    window.addEventListener("focus", refresh);
    const interval = window.setInterval(refresh, 15000);
    return () => {
      window.removeEventListener("iris:data-changed", refresh);
      window.removeEventListener("focus", refresh);
      window.clearInterval(interval);
    };
  }, [load]);

  const runningCount = useMemo(
    () => profiles.filter((profile) => instances.get(profile.id)?.status !== undefined).length,
    [profiles, instances]
  );
  const countries = useMemo(() => {
    const set = new Set<string>();
    for (const proxy of proxies) if (proxy.country_code) set.add(proxy.country_code.toUpperCase());
    for (const profile of profiles) {
      const geo = parseCountry(profile);
      if (geo.code) set.add(geo.code.toUpperCase());
    }
    return set.size;
  }, [profiles, proxies]);
  const cookies = useMemo(
    () => profiles.reduce((sum, profile) => sum + storageCookies(profile), 0),
    [profiles]
  );
  const upcomingTasks = tasks.filter((task) => task.status === "upcoming").length;
  const activeMembers = members.filter((member) => member.status === "active").length;

  const launch = async (profile: DashboardProfile) => {
    setBusyId(profile.id);
    try {
      const mode = (profile.fingerprint_mode as any) || "preset";
      const manual = profile.fingerprint_json ? JSON.parse(profile.fingerprint_json) : undefined;
      const result = await window.iris.browser.launch(
        profile.id,
        mode,
        profile.fingerprint_preset_id || undefined,
        manual,
        profile.start_url,
        false,
        profile.proxy_id
      );
      if (result && result.ok === false) {
        window.dispatchEvent(new CustomEvent("iris:notify", { detail: { title: "Launch blocked", body: "Egress or fingerprint check needs attention." } }));
        navigate("/profiles");
        return;
      }
      await window.iris.profiles.updateLastLaunched(profile.id);
      await window.iris.log.add(profile.id, "profile_launched", `Profile launched from dashboard: ${profile.name}`);
      await load();
    } catch (error) {
      window.dispatchEvent(new CustomEvent("iris:notify", { detail: { title: "Launch failed", body: (error as Error).message } }));
    } finally {
      setBusyId(null);
    }
  };

  const stop = async (profile: DashboardProfile) => {
    setBusyId(profile.id);
    try {
      await window.iris.browser.stop(profile.id);
      await window.iris.log.add(profile.id, "profile_stopped", "Profile stopped from dashboard");
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const stats = [
    {
      label: "Total profiles",
      value: profiles.length,
      hint: `${runningCount} running now`,
      icon: <Boxes className="h-4 w-4" />,
      tone: "text-iris-accent bg-iris-accent-soft"
    },
    {
      label: "Clean exits",
      value: proxies.length,
      hint: `${countries} countries covered`,
      icon: <Globe2 className="h-4 w-4" />,
      tone: "text-iris-info bg-iris-info-soft"
    },
    {
      label: "Saved cookies",
      value: cookies > 0 ? cookies.toLocaleString() : "—",
      hint: "Across all sessions",
      icon: <Cookie className="h-4 w-4" />,
      tone: "text-iris-gold bg-iris-gold-soft"
    },
    {
      label: "Workspace team",
      value: activeMembers + 1,
      hint: `${upcomingTasks} upcoming reminder${upcomingTasks === 1 ? "" : "s"}`,
      icon: <Users className="h-4 w-4" />,
      tone: "text-[#8B5CF6] bg-[rgba(139,92,246,0.12)]"
    }
  ];

  const firstName = (session?.user.name || "there").split(" ")[0];

  return (
    <div className="iris-studio-bg iris-scroll h-full min-h-0 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1380px] px-5 pb-10 pt-5">
        {/* Hero */}
        <div className="relative overflow-hidden rounded-[22px] border border-iris-border bg-iris-bg-raised p-6 shadow-card">
          <div className="iris-hero-grid pointer-events-none absolute inset-0 opacity-50" />
          <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-iris-accent-soft blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div className="max-w-[640px]">
              <div className="inline-flex items-center gap-2 rounded-full border border-iris-accent/25 bg-iris-accent-soft px-3 py-1 text-[11px] font-semibold text-iris-accent">
                <Sparkles className="h-3.5 w-3.5" />
                {session?.user.workspace || "Your workspace"} · {session?.user.plan || "trial"} plan
              </div>
              <h1 className="mt-4 text-[30px] font-semibold leading-tight tracking-[-0.035em] text-iris-text">
                Good to see you, {firstName}.
              </h1>
              <p className="mt-2 max-w-[540px] text-[13.5px] leading-relaxed text-iris-text-dim">
                One calm place for every account. Launch isolated profiles with coherent fingerprints,
                matching exits and saved sessions — then automate and share them with your team.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button
                  magnetic
                  onClick={() => {
                    navigate("/profiles");
                    window.setTimeout(() => window.dispatchEvent(new CustomEvent("iris:create-profile")), 60);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Add profile
                </Button>
                <Button variant="secondary" onClick={() => navigate("/automation")}>
                  <Zap className="h-4 w-4 text-iris-accent" />
                  Action Synchronizer
                </Button>
                <Button variant="secondary" onClick={() => navigate("/proxies")}>
                  <Globe2 className="h-4 w-4 text-iris-info" />
                  Buy proxy
                </Button>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-iris-text-dim transition-colors hover:bg-iris-bg-hover hover:text-iris-text"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                  Refresh
                </button>
              </div>
            </div>

            {/* protection ring */}
            <div className="flex items-center gap-4 rounded-2xl border border-iris-border bg-iris-bg-base/80 p-4 shadow-card backdrop-blur">
              <div className="relative grid h-20 w-20 place-items-center">
                <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90">
                  <circle cx="40" cy="40" r="34" fill="none" stroke="var(--iris-bg-hover)" strokeWidth="7" />
                  <circle
                    cx="40" cy="40" r="34" fill="none" stroke="var(--iris-accent)" strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.min(100, profiles.length > 0 ? 78 + Math.min(22, countries * 3) : 18) * 2.136} 213.6`}
                  />
                </svg>
                <div className="absolute text-center">
                  <div className="text-[19px] font-semibold tabular-nums text-iris-text">
                    {profiles.length > 0 ? Math.min(100, 78 + Math.min(22, countries * 3)) : 18}%
                  </div>
                  <div className="text-[9px] uppercase tracking-wide text-iris-text-muted">covered</div>
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-iris-text">Protection score</div>
                <div className="mt-1 space-y-1 text-[11px] text-iris-text-dim">
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-iris-success" /> Canvas & WebGL noise</div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-iris-success" /> WebRTC & IPv6 guard</div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-iris-success" /> Per-profile storage</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="iris-lift rounded-2xl border border-iris-border bg-iris-bg-raised p-4 shadow-card">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-iris-text-dim">{stat.label}</span>
                <span className={cn("grid h-8 w-8 place-items-center rounded-xl", stat.tone)}>{stat.icon}</span>
              </div>
              <div className="mt-3 text-[26px] font-semibold leading-none tracking-[-0.03em] text-iris-text tabular-nums">
                {stat.value}
              </div>
              <div className="mt-1.5 text-[11px] text-iris-text-muted">{stat.hint}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[1.55fr_1fr]">
          {/* Recent profiles */}
          <div className="overflow-hidden rounded-2xl border border-iris-border bg-iris-bg-raised shadow-card">
            <div className="flex items-center justify-between border-b border-iris-border px-4 py-3">
              <div>
                <div className="text-[13px] font-semibold text-iris-text">Recent profiles</div>
                <div className="text-[11px] text-iris-text-muted">One-click launch from your dashboard</div>
              </div>
              <button
                type="button"
                onClick={() => navigate("/profiles")}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-iris-accent hover:underline"
              >
                View all <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {profiles.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-iris-accent-soft text-iris-accent">
                  <Boxes className="h-6 w-6" />
                </span>
                <div className="text-[13px] font-semibold text-iris-text">No profiles yet</div>
                <div className="max-w-[320px] text-[11.5px] text-iris-text-dim">
                  Create your first isolated browser identity with its own fingerprint, cookies and exit.
                </div>
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    navigate("/profiles");
                    window.setTimeout(() => window.dispatchEvent(new CustomEvent("iris:create-profile")), 60);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add profile
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-iris-border">
                {[...profiles]
                  .sort((a, b) => (b.last_launched_at || b.created_at || 0) - (a.last_launched_at || a.created_at || 0))
                  .slice(0, 6)
                  .map((profile, index) => {
                    const instance = instances.get(profile.id);
                    const running = Boolean(instance);
                    const proxy = proxies.find((item) => item.id === profile.proxy_id);
                    const geo = parseCountry(profile);
                    const country = geo.code || proxy?.country_code;
                    const countryName = geo.name || proxy?.country;
                    const busy = busyId === profile.id;
                    return (
                      <div
                        key={profile.id}
                        className="iris-row-in flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-iris-bg-hover/60"
                        style={{ animationDelay: `${index * 35}ms` }}
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-iris-border bg-iris-bg-subtle text-[16px]">
                          <ProfileIconValue icon={profile.icon} fallback="🦊" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[12.5px] font-semibold text-iris-text">{profile.name}</span>
                            <StatusDot tone={running ? "success" : "idle"} pulse={running} />
                            <span className="text-[10px] text-iris-text-muted">{running ? "Running" : "Ready"}</span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-iris-text-muted">
                            {country ? <CountryFlag code={country} name={countryName} size={13} /> : null}
                            <span>{proxy ? proxy.label : "Direct connection"}</span>
                            <span>·</span>
                            <span>Launched {timeAgo(profile.last_launched_at)}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => (running ? void stop(profile) : void launch(profile))}
                          className={cn(
                            "iris-run-btn inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[11.5px] font-semibold disabled:opacity-50",
                            running
                              ? "border-iris-accent bg-iris-accent text-iris-accent-ink"
                              : "border-iris-accent/40 bg-iris-bg-base text-iris-accent hover:bg-iris-accent hover:text-iris-accent-ink"
                          )}
                        >
                          {running ? <Square className="h-3 w-3" fill="currentColor" /> : <Play className="h-3 w-3" fill="currentColor" />}
                          {running ? "Stop" : "Run"}
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Right column */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-iris-border bg-iris-bg-raised p-4 shadow-card">
              <div className="flex items-center justify-between">
                <div className="text-[13px] font-semibold text-iris-text">Feature coverage</div>
                <Badge variant="success">All included</Badge>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[
                  { icon: <Fingerprint className="h-3.5 w-3.5" />, label: "Fingerprint", value: "50+ signals", to: "/profiles" },
                  { icon: <Globe2 className="h-3.5 w-3.5" />, label: "Proxies & VPN", value: `${proxies.length} exits`, to: "/proxies" },
                  { icon: <Users className="h-3.5 w-3.5" />, label: "Team & sharing", value: `${members.length + 1} members`, to: "/team" },
                  { icon: <Terminal className="h-3.5 w-3.5" />, label: "API & automation", value: "Local API", to: "/automation" },
                  { icon: <Wallet className="h-3.5 w-3.5" />, label: "Wallet vaults", value: "MetaMask +", to: "/wallet-hub" },
                  { icon: <Clock3 className="h-3.5 w-3.5" />, label: "Tasks", value: `${upcomingTasks} upcoming`, to: "/tasks" }
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => navigate(item.to)}
                    className="group rounded-xl border border-iris-border bg-iris-bg-subtle p-2.5 text-left transition-all hover:border-iris-accent/35 hover:bg-iris-accent-soft/40"
                  >
                    <div className="flex items-center gap-1.5 text-iris-text-dim">
                      <span className="text-iris-accent">{item.icon}</span>
                      <span className="text-[11px] font-medium">{item.label}</span>
                    </div>
                    <div className="mt-1 text-[11.5px] font-semibold text-iris-text">{item.value}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-iris-border bg-iris-bg-raised p-4 shadow-card">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-iris-text">
                  <Activity className="h-4 w-4 text-iris-accent" />
                  Latest activity
                </div>
                <button type="button" onClick={() => navigate("/log")} className="text-[11px] font-medium text-iris-accent hover:underline">
                  All logs
                </button>
              </div>
              <div className="mt-3 space-y-2.5">
                {logs.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-iris-border px-3 py-5 text-center text-[11px] text-iris-text-muted">
                    Activity appears here as profiles launch and change.
                  </div>
                ) : (
                  logs.slice(0, 5).map((log) => (
                    <div key={log.id} className="flex items-start gap-2.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-iris-accent" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11.5px] font-medium text-iris-text">{log.detail || log.action}</div>
                        <div className="text-[10px] text-iris-text-muted">{log.action.replace(/_/g, " ")} · {timeAgo(log.ts)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Feature strip */}
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            { icon: <ShieldCheck className="h-5 w-5" />, title: "Account protection", text: "Fingerprint, device, IP/DNS/WebRTC and cache isolation on every launch.", action: () => navigate("/profiles") },
            { icon: <Layers className="h-5 w-5" />, title: "Unified dashboard", text: "Bulk operations, folders, tags, notes, filtering and drag & drop.", action: () => navigate("/profiles") },
            { icon: <Zap className="h-5 w-5" />, title: "Scale like a pro", text: "Action Synchronizer, Cookie Robot, mass actions and import/export.", action: () => navigate("/automation") }
          ].map((card) => (
            <button
              key={card.title}
              type="button"
              onClick={card.action}
              className="iris-lift group flex items-start gap-3 rounded-2xl border border-iris-border bg-iris-bg-raised p-4 text-left shadow-card"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-iris-accent-soft text-iris-accent transition-transform group-hover:scale-105">
                {card.icon}
              </span>
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-iris-text">{card.title}</div>
                <div className="mt-1 text-[11px] leading-relaxed text-iris-text-dim">{card.text}</div>
              </div>
              <ArrowRight className="ml-auto mt-1 h-4 w-4 shrink-0 text-iris-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-iris-accent" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
