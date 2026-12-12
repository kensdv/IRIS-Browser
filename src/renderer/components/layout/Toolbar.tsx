import React from "react";
import { Input } from "../ui/Input";
import { cn } from "../../lib/utils";

interface ToolbarProps {
  breadcrumb?: React.ReactNode;
  searchPlaceholder?: string;
  primaryAction?: React.ReactNode;
  className?: string;
}

export function Toolbar({ breadcrumb, searchPlaceholder = "Search...", primaryAction, className }: ToolbarProps) {
  return (
    <div className={cn("flex items-center justify-between gap-4 border-b border-iris-border bg-iris-bg-base px-4 py-3", className)}>
      <div className="flex flex-1 items-center gap-4">
        {breadcrumb && <div className="text-sm text-iris-text-dim">{breadcrumb}</div>}
        <Input placeholder={searchPlaceholder} className="max-w-xs" />
      </div>
      {primaryAction && <div>{primaryAction}</div>}
    </div>
  );
}
