import React, { useCallback, useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Activity,
  Boxes,
  Clock3,
  FileStack,
  Globe2,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Puzzle,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  Zap
} from "lucide-react";
import { cn } from "../../lib/utils";
import { Logo } from "../brand";
import { NotificationBell } from "../notifications/NotificationBell";
import { SpringNumber } from "../ui/Motion";
import { useAuth } from "../AuthProvider";

interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: React.ReactNode;
  countKey?: "profiles" | "proxies" | "templates" | "trash";
}

const navItems: NavItem[] = [
  { id: "dashboard", label: "Dashboard", path: "/dashboard", icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
  { id: "profiles", label: "Profiles", path: "/profiles", icon: <Boxes className="h-3.5 w-3.5" />, countKey: "profiles" },
  { id: "proxies", label: "Proxies", path: "/proxies", icon: <Globe2 className="h-3.5 w-3.5" />, countKey: "proxies" },
  { id: "templates", label: "Templates", path: "/templates", icon: <FileStack className="h-3.5 w-3.5" />, countKey: "templates" },
  { id: "extensions", label: "Extensions", path: "/extensions", icon: <Puzzle className="h-3.5 w-3.5" /> },
  { id: "wallet-hub", label: "Wallet Hub", path: "/wallet-hub", icon: <Wallet className="h-3.5 w-3.5" /> },
  { id: "team", label: "Team", path: "/team", icon: <Users className="h-3.5 w-3.5" /> },
  { id: "tasks", label: "Tasks", path: "/tasks", icon: <Clock3 className="h-3.5 w-3.5" /> },
  { id: "automation", label: "Automation", path: "/automation", icon: <Zap className="h-3.5 w-3.5" /> },
  { id: "trash", label: "Trash", path: "/trash", icon: <Trash2 className="h-3.5 w-3.5" />, countKey: "trash" },
  { id: "security", label: "Security", path: "/security", icon: <ShieldCheck className="h-3.5 w-3.5" /> },
  { id: "log", label: "Activity", path: "/log", icon: <Activity className="h-3.5 w-3.5" /> },
  { id: "settings", label: "Settings", path: "/settings", icon: <Settings className="h-3.5 w-3.5" /> }
];

interface Counts {
  profiles: number;
  proxies: number;
  trash: number;
  templates: number;
}

export function Sidebar() {
  const navigate = useNavigate();
  const { session, signOut } = useAuth();
  const [counts, setCounts] = useState<Counts>({ profiles: 0, proxies: 0, trash: 0, templates: 0 });

  const loadCounts = useCallback(async () => {
    try {
      const [active, archived, proxies, templates] = await Promise.all([
        window.iris.profiles.list(false),
        window.iris.profiles.list(true),
        window.iris.proxies.list(),
        window.iris.templates.list().catch(() => [])
      ]);
      setCounts({
        profiles: active.length,
        proxies: proxies.length,
        trash: archived.length,
        templates: templates.length
      });
    } catch {
      // The main process may still be starting; keep the last known counts.
    }
  }, []);

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  useEffect(() => {
    const refresh = () => loadCounts();
    window.addEventListener("iris:data-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("iris:data-changed", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [loadCounts]);

  const initials = (session?.user.name || "IR")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const workspaceLabel = session?.user.workspace || "Local workspace";

  return (
    <div className="iris-glass relative z-20 flex h-[58px] shrink-0 items-center gap-2.5 border-b border-iris-border px-3.5">
      <NavLink
        to="/dashboard"
        className="iris-no-drag group flex shrink-0 items-center gap-2 rounded-xl pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent"
        aria-label="IRIS home"
      >
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[linear-gradient(145deg,var(--iris-accent),var(--iris-accent-2))] shadow-[0_8px_20px_-8px_var(--iris-accent-glow)] transition-transform duration-300 ease-[var(--iris-ease-spring)] group-hover:scale-105">
          <Logo size={21} />
        </span>
        <div className="hidden leading-none sm:block">
          <div className="text-[15px] font-bold tracking-[0.16em] text-iris-text">IRIS</div>
          <div className="mt-0.5 text-[8.5px] font-medium uppercase tracking-[0.14em] text-iris-text-muted">Browser</div>
        </div>
      </NavLink>

      <nav
        className="iris-no-drag iris-nav-scroll flex h-full min-w-0 flex-1 items-center gap-0.5 overflow-x-auto"
        aria-label="Primary"
      >
        {navItems.map((item) => {
          const count = item.countKey ? counts[item.countKey] : 0;
          return (
            <NavLink
              key={item.id}
              to={item.path}
              className={({ isActive }) =>
                cn(
                  "iris-tactile relative flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-accent",
                  isActive
                    ? "bg-iris-accent-soft font-semibold text-iris-accent"
                    : "font-medium text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span>{item.label}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold leading-none tabular-nums",
                        isActive
                          ? "bg-iris-accent/15 text-iris-accent"
                          : "bg-iris-bg-hover text-iris-text-muted"
                      )}
                    >
                      <SpringNumber value={count} />
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="iris-no-drag ml-auto flex shrink-0 items-center gap-1.5">
        <div
          className="hidden items-center gap-2 rounded-full border border-iris-border bg-iris-bg-raised px-3 py-1.5 shadow-sm xl:flex"
          title={session?.user.email ? `${workspaceLabel} · ${session.user.email}` : workspaceLabel}
        >
          <span className="relative flex h-1.5 w-1.5">
            <span className="iris-breathe absolute inset-0 rounded-full bg-iris-success" />
            <span className="relative h-1.5 w-1.5 rounded-full bg-iris-success" />
          </span>
          <span className="max-w-[120px] truncate text-[11.5px] font-medium text-iris-text-dim">{workspaceLabel}</span>
        </div>

        {session && (
          <div className="hidden items-center gap-1.5 rounded-full border border-iris-border bg-iris-bg-raised py-1 pl-1 pr-1.5 shadow-sm md:flex">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-iris-accent-soft text-[10px] font-bold text-iris-accent">
              {initials}
            </span>
            <button
              type="button"
              onClick={() => navigate("/settings")}
              className="max-w-[90px] truncate text-[11.5px] font-medium text-iris-text-dim hover:text-iris-text"
              title={session.user.email}
            >
              {session.user.name}
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut();
              }}
              className="grid h-6 w-6 place-items-center rounded-full text-iris-text-muted transition-colors hover:bg-iris-danger-soft hover:text-iris-danger"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => window.open("https://irisbrowser.vip", "_blank", "noopener,noreferrer")}
          className="iris-tactile grid h-8 w-8 place-items-center rounded-lg text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent"
          aria-label="Help"
          title="Help & documentation"
        >
          <HelpCircle className="h-[17px] w-[17px]" />
        </button>
        <NotificationBell />
      </div>
    </div>
  );
}
