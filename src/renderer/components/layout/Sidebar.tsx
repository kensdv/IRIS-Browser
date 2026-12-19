import React, { useCallback, useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { HelpCircle } from "lucide-react";
import { cn } from "../../lib/utils";
import { Logo } from "../brand";
import { NotificationBell } from "../notifications/NotificationBell";
import { SpringNumber } from "../ui/Motion";

interface NavItem {
  id: string;
  label: string;
  path: string;
  countKey?: "profiles" | "proxies" | "templates" | "trash";
}

const navItems: NavItem[] = [
  { id: "profiles", label: "Profiles", path: "/profiles", countKey: "profiles" },
  { id: "proxies", label: "Proxies & VPN", path: "/proxies", countKey: "proxies" },
  { id: "templates", label: "Templates", path: "/templates", countKey: "templates" },
  { id: "extensions", label: "Extensions", path: "/extensions" },
  { id: "wallet-hub", label: "Wallet Hub", path: "/wallet-hub" },
  { id: "trash", label: "Trash bin", path: "/trash", countKey: "trash" },
  { id: "team", label: "Team", path: "/team" },
  { id: "log", label: "Action Log", path: "/log" },
  { id: "settings", label: "Settings", path: "/settings" }
];

interface Counts {
  profiles: number;
  proxies: number;
  trash: number;
  templates: number;
}

export function Sidebar() {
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

  return (
    <div className="flex h-[56px] shrink-0 items-center gap-3 border-b border-iris-border bg-iris-bg-base px-4">
      <NavLink
        to="/profiles"
        className="iris-no-drag group flex shrink-0 items-center gap-2 rounded-[var(--iris-radius-md)] pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent"
        aria-label="IRIS home"
      >
        <span className="grid h-8 w-8 place-items-center rounded-[var(--iris-radius-sm)] border border-iris-border bg-iris-bg-raised shadow-[var(--iris-rim)] transition-transform duration-300 ease-[var(--iris-ease-spring)] group-hover:rotate-[-6deg] group-hover:scale-105">
          <Logo size={20} />
        </span>
        <span className="text-[15px] font-semibold tracking-[0.2em] text-iris-text">IRIS</span>
      </NavLink>

      <nav
        className="iris-no-drag flex h-full min-w-0 flex-1 items-center gap-0.5 overflow-x-auto"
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
                  "iris-tactile relative flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--iris-radius-md)] px-2.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-accent",
                  isActive
                    ? "bg-iris-accent-soft font-medium text-iris-accent shadow-[inset_0_0_0_1px_var(--iris-accent-soft)]"
                    : "text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span>{item.label}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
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
          className="flex items-center gap-2 rounded-full border border-iris-border bg-iris-bg-inset px-3 py-1.5 shadow-[var(--iris-inset-depth)]"
          title="Local workspace"
        >
          <span className="relative flex h-1.5 w-1.5">
            <span className="iris-breathe absolute inset-0 rounded-full bg-iris-success" />
            <span className="relative h-1.5 w-1.5 rounded-full bg-iris-success" />
          </span>
          <span className="text-[12px] font-medium text-iris-text-dim">Local workspace</span>
        </div>
        <button
          type="button"
          onClick={() => window.open("https://irisbrowser.vip", "_blank", "noopener,noreferrer")}
          className="iris-tactile grid h-8 w-8 place-items-center rounded-[var(--iris-radius-md)] text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent"
          aria-label="Help"
          title="Help & documentation"
        >
          <HelpCircle className="h-[18px] w-[18px]" />
        </button>
        <NotificationBell />
      </div>
    </div>
  );
}
