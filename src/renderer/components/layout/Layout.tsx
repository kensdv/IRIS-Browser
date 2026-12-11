import React from "react";
import { Titlebar } from "./Titlebar";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { cn } from "../../lib/utils";

interface LayoutProps {
  children: React.ReactNode;
  breadcrumb?: React.ReactNode;
  searchPlaceholder?: string;
  primaryAction?: React.ReactNode;
  showToolbar?: boolean;
  className?: string;
}

export function Layout({
  children,
  breadcrumb,
  searchPlaceholder,
  primaryAction,
  showToolbar = true,
  className
}: LayoutProps) {
  return (
    <div className="h-screen w-screen flex flex-col bg-iris-bg-deep text-iris-text overflow-hidden">
      <Titlebar />
      <div className="flex-1 flex overflow-hidden">
        <Sidebar />
        <main className="flex-1 flex flex-col overflow-hidden">
          {showToolbar && (
            <Toolbar
              breadcrumb={breadcrumb}
              searchPlaceholder={searchPlaceholder}
              primaryAction={primaryAction}
            />
          )}
          <div className={cn("flex-1 overflow-auto", className)}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
