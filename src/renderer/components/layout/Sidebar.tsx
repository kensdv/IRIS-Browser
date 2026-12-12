import React, { useState, useEffect } from "react";
import { NavLink } from "react-router-dom";
import { ChevronLeft, ChevronRight, Users, Shield, LayoutTemplate, Trash, ScrollText, Settings } from "lucide-react";
import { cn } from "../../lib/utils";
import { Badge } from "../ui";

interface SidebarItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  path: string;
}

const sidebarItems: SidebarItem[] = [
  { id: "profiles", label: "Profiles", icon: <Users className="w-5 h-5" />, path: "/profiles" },
  { id: "proxies", label: "Proxies", icon: <Shield className="w-5 h-5" />, path: "/proxies" },
  { id: "templates", label: "Templates", icon: <LayoutTemplate className="w-5 h-5" />, path: "/templates" },
  { id: "trash", label: "Trash", icon: <Trash className="w-5 h-5" />, path: "/trash" },
  { id: "log", label: "Action Log", icon: <ScrollText className="w-5 h-5" />, path: "/log" },
  { id: "settings", label: "Settings", icon: <Settings className="w-5 h-5" />, path: "/settings" }
];

const STORAGE_KEY = "iris-sidebar-collapsed";

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "true";
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, String(collapsed));
  }, [collapsed]);

  const toggleCollapse = () => setCollapsed(!collapsed);

  return (
    <aside
      className={cn(
        "flex flex-col glass border-r border-iris-border-light transition-all duration-300 ease-in-out",
        collapsed ? "w-16" : "w-60"
      )}
    >
      {/* Navigation items */}
      <nav className="flex-1 py-2 overflow-y-auto">
        {sidebarItems.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 px-3 py-2 mx-2 my-1 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold",
                isActive
                  ? "bg-iris-accent/50 text-iris-text relative glow-accent"
                  : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover/50"
              )
            }
          >
            {isActive && (
              <div className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-6 bg-iris-gold rounded-r glow-gold" />
            )}
            <div className="flex-shrink-0">{item.icon}</div>
            {!collapsed && <span className="text-sm font-medium">{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-iris-border-light">
        {!collapsed && (
          <div className="mb-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-iris-text-dim">IRIS v0.1.0</span>
              <Badge variant="gold" className="text-xs">3 / 10</Badge>
            </div>
          </div>
        )}
        <button
          onClick={toggleCollapse}
          className="w-full flex items-center justify-center p-2 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover/50 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>
    </aside>
  );
}
