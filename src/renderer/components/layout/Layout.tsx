import React from "react";
import { Titlebar } from "./Titlebar";
import { Sidebar } from "./Sidebar";
import { cn } from "../../lib/utils";

interface LayoutProps {
  children: React.ReactNode;
  className?: string;
}

export function Layout({ children, className }: LayoutProps) {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden text-iris-text">
      <Titlebar />
      <Sidebar />
      <main className={cn("flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden", className)}>
        {children}
      </main>
    </div>
  );
}
