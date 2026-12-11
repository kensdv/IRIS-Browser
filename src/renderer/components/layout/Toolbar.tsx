import React from "react";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { cn } from "../../lib/utils";

interface ToolbarProps {
  breadcrumb?: React.ReactNode;
  searchPlaceholder?: string;
  primaryAction?: React.ReactNode;
  className?: string;
}

export function Toolbar({ breadcrumb, searchPlaceholder = "Search...", primaryAction, className }: ToolbarProps) {
  return (
    <div className={cn("flex items-center justify-between px-4 py-3 bg-iris-bg-raised border-b border-iris-border", className)}>
      <div className="flex items-center gap-4 flex-1">
        {breadcrumb && <div className="text-sm text-iris-text-dim">{breadcrumb}</div>}
        <Input
          placeholder={searchPlaceholder}
          className="max-w-xs"
        />
      </div>
      {primaryAction && <div>{primaryAction}</div>}
    </div>
  );
}
