import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, Check, ClipboardList, Megaphone, Sparkles } from "lucide-react";
import { cn } from "../../lib/utils";

type NotificationKind = "welcome" | "release" | "task";

interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  createdAt: number;
}

const READ_KEY = "iris-notifications-read";
const EXTRA_KEY = "iris-notifications-extra";

function loadReadIds(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(READ_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function loadExtra(): NotificationItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(EXTRA_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is NotificationItem =>
        item && typeof item.id === "string" && typeof item.title === "string" && typeof item.body === "string"
    );
  } catch {
    return [];
  }
}

function seedNotifications(): NotificationItem[] {
  const now = Date.now();
  return [
    {
      id: "seed-welcome",
      kind: "welcome",
      title: "Welcome to IRIS",
      body: "Your local workspace is ready. Create your first profile to get started.",
      createdAt: now - 1000 * 60 * 60 * 24 * 3
    },
    {
      id: "seed-release",
      kind: "release",
      title: "IRIS 0.1.0 release notes",
      body: "New top navigation, global hotkeys, and task notifications are now available.",
      createdAt: now - 1000 * 60 * 60 * 26
    },
    {
      id: "seed-tasks",
      kind: "task",
      title: "Task reminders are live",
      body: "Open Tasks to schedule profile reminders and automatic launches.",
      createdAt: now - 1000 * 60 * 60 * 6
    }
  ];
}

function relativeTime(timestamp: number): string {
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

const KIND_ICON: Record<NotificationKind, React.ReactNode> = {
  welcome: <Sparkles className="h-4 w-4" />,
  release: <Megaphone className="h-4 w-4" />,
  task: <ClipboardList className="h-4 w-4" />
};

const KIND_TONE: Record<NotificationKind, string> = {
  welcome: "bg-iris-gold-soft text-iris-gold",
  release: "bg-iris-accent-soft text-iris-accent",
  task: "bg-iris-success-soft text-iris-success"
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>(loadReadIds);
  const [extra, setExtra] = useState<NotificationItem[]>(loadExtra);
  // Seeded items keep fixed timestamps; recomputing them on every render made
  // "3d ago" reset to the same offset each time.
  const [seeded] = useState<NotificationItem[]>(seedNotifications);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const notifications = useMemo(
    () => [...extra, ...seeded].sort((a, b) => b.createdAt - a.createdAt),
    [extra, seeded]
  );
  const unreadCount = notifications.filter((item) => !readIds.includes(item.id)).length;

  useEffect(() => {
    localStorage.setItem(READ_KEY, JSON.stringify(readIds));
  }, [readIds]);

  useEffect(() => {
    localStorage.setItem(EXTRA_KEY, JSON.stringify(extra));
  }, [extra]);

  useEffect(() => {
    const handleNotify = (event: Event) => {
      const detail = (event as CustomEvent<{ title?: string; body?: string }>).detail;
      if (!detail || !detail.title) return;
      const item: NotificationItem = {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        kind: "task",
        title: detail.title,
        body: detail.body || "",
        createdAt: Date.now()
      };
      setExtra((current) => [item, ...current]);
    };
    window.addEventListener("iris:notify", handleNotify);
    return () => window.removeEventListener("iris:notify", handleNotify);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const markAllRead = useCallback(() => {
    setReadIds(notifications.map((item) => item.id));
  }, [notifications]);

  const markRead = useCallback((id: string) => {
    setReadIds((current) => (current.includes(id) ? current : [...current, id]));
  }, []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "iris-no-drag relative grid h-8 w-8 place-items-center rounded-md text-iris-text-dim transition-colors hover:bg-iris-bg-hover hover:text-iris-text",
          open && "bg-iris-bg-hover text-iris-text"
        )}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Notifications"
      >
        <Bell className="h-[18px] w-[18px]" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-iris-accent px-1 text-[10px] font-semibold leading-none text-iris-accent-ink">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="iris-animate-in absolute right-0 top-10 z-50 w-[340px] overflow-hidden rounded-lg border border-iris-border bg-iris-bg-raised shadow-pop"
          role="menu"
        >
          <div className="flex items-center justify-between border-b border-iris-border px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-iris-text">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-iris-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-iris-accent">
                  {unreadCount} new
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={markAllRead}
              disabled={unreadCount === 0}
              className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium text-iris-accent transition-colors hover:bg-iris-accent-soft disabled:text-iris-text-muted disabled:hover:bg-transparent"
            >
              <Check className="h-3 w-3" />
              Mark all as read
            </button>
          </div>

          <div className="max-h-[360px] overflow-y-auto iris-scroll">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-iris-text-muted">You're all caught up.</div>
            ) : (
              <ul className="divide-y divide-iris-border">
                {notifications.map((item) => {
                  const isRead = readIds.includes(item.id);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => markRead(item.id)}
                        className={cn(
                          "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-iris-bg-hover",
                          isRead ? "opacity-70" : "opacity-100"
                        )}
                        role="menuitem"
                      >
                        <span className={cn("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md", KIND_TONE[item.kind])}>
                          {KIND_ICON[item.kind]}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-[13px] font-medium text-iris-text">{item.title}</span>
                            {!isRead && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-iris-accent" />}
                          </span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-iris-text-dim">{item.body}</span>
                          <span className="mt-1 block text-[10px] uppercase tracking-[0.1em] text-iris-text-muted">
                            {relativeTime(item.createdAt)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
