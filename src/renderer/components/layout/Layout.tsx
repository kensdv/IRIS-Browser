import React, { useEffect } from "react";
import { Titlebar } from "./Titlebar";
import { Sidebar } from "./Sidebar";
import { cn } from "../../lib/utils";
import { checkDueTasks } from "../../lib/taskReminders";

interface LayoutProps {
  children: React.ReactNode;
  className?: string;
}

export function Layout({ children, className }: LayoutProps) {
  // Task reminders must fire wherever the user is, not only while the Tasks
  // page is mounted. This watcher runs for the lifetime of the app.
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const triggered = await checkDueTasks();
      if (!cancelled && triggered.length > 0) {
        window.dispatchEvent(new CustomEvent("iris:data-changed"));
      }
    };
    void poll();
    const interval = window.setInterval(poll, 30 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-iris-bg-deep text-iris-text">
      <Titlebar />
      <Sidebar />
      <main className={cn("relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden", className)}>
        {children}
      </main>
    </div>
  );
}
