import React, { useCallback, useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { HelpCircle } from "lucide-react";
import { cn } from "../../lib/utils";
import { Logo } from "../brand";
import { NotificationBell } from "../notifications/NotificationBell";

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
        className="iris-no-drag flex shrink-0 items-center gap-2 rounded-md pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent"
        aria-label="IRIS home"
      >
        <Logo size={22} />
        <span className="text-[15px] font-semibold tracking-[0.2em] text-iris-text">IRIS</span>
      </NavLink>

      <nav className="iris-no-drag flex h-full min-w-0 flex-1 items-stretch gap-0.5 overflow-x-auto" aria-label="Primary">
        {navItems.map((item) => {
          const count = item.countKey ? counts[item.countKey] : 0;
          return (
            <NavLink
              key={item.id}
              to={item.path}
              className={({ isActive }) =>
                cn(
                  "relative flex shrink-0 items-center gap-1.5 px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-accent",
                  isActive
                    ? "font-medium text-iris-accent"
                    : "text-iris-text-dim hover:text-iris-text"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span>{item.label}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none",
                        isActive ? "bg-iris-accent-soft text-iris-accent" : "bg-iris-bg-hover text-iris-text-muted"
                      )}
                    >
                      {count}
                    </span>
                  )}
                  <span
                    className={cn(
                      "absolute inset-x-2 bottom-0 h-0.5 rounded-full transition-colors",
                      isActive ? "bg-iris-accent" : "bg-transparent"
                    )}
                  />
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="iris-no-drag ml-auto flex shrink-0 items-center gap-1.5">
        <div
          className="flex items-center gap-2 rounded-full border border-iris-border bg-iris-bg-inset px-3 py-1.5"
          title="Local workspace"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-iris-success" />
          <span className="text-[12px] font-medium text-iris-text-dim">Local workspace</span>
        </div>
        <button
          type="button"
          className="grid h-8 w-8 place-items-center rounded-md text-iris-text-dim transition-colors hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent"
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
