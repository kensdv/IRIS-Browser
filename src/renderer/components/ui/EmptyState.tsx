import React from "react";
import { cn } from "../../lib/utils";
import { Inbox } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  showWatermark?: boolean;
}

export function EmptyState({ title, description, action, className, showWatermark = true }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center py-12 text-center", className)}>
      {showWatermark && (
        <div className="mb-3 grid h-11 w-11 place-items-center rounded-lg border border-iris-border bg-iris-bg-subtle text-iris-text-muted">
          <Inbox className="h-5 w-5" />
        </div>
      )}
      <h3 className="mb-1 text-[13px] font-semibold text-iris-text">{title}</h3>
      {description && <p className="mb-4 max-w-sm text-[13px] text-iris-text-dim">{description}</p>}
      {action && <div>{action}</div>}
    </div>
  );
}
