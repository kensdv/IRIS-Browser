import React from "react";
import { cn } from "../../lib/utils";
import { Inbox } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center py-12 text-center", className)}>
      <div className="w-16 h-16 mb-4 text-iris-text-dim">
        <Inbox className="w-full h-full" />
      </div>
      <h3 className="text-base font-medium text-iris-text mb-1">{title}</h3>
      {description && <p className="text-sm text-iris-text-dim mb-4 max-w-sm">{description}</p>}
      {action}
    </div>
  );
}
