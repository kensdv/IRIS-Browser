import React from "react";
import { cn } from "../../lib/utils";
import { Inbox, Folder as FolderIcon } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  showWatermark?: boolean;
}

export function EmptyState({ title, description, action, className, showWatermark = true }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center py-12 text-center relative", className)}>
      {showWatermark && (
        <div className="absolute inset-0 flex items-center justify-center opacity-5 pointer-events-none">
          <FolderIcon className="w-64 h-64 text-iris-gold" />
        </div>
      )}
      <div className="w-16 h-16 mb-4 text-iris-text-dim relative z-10">
        <Inbox className="w-full h-full" />
      </div>
      <h3 className="text-base font-medium text-iris-text mb-1 relative z-10">{title}</h3>
      {description && <p className="text-sm text-iris-text-dim mb-4 max-w-sm relative z-10">{description}</p>}
      {action && <div className="relative z-10">{action}</div>}
    </div>
  );
}
