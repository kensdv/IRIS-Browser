import React from "react";
import { cn } from "../../lib/utils";

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export function Textarea({ label, error, className, ...props }: TextareaProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-xs font-medium text-iris-text-dim">{label}</label>
      )}
      <textarea
        className={cn(
          "min-h-[80px] w-full resize-y rounded-md border border-iris-border bg-iris-bg-raised px-2.5 py-2 text-[13px] text-iris-text transition-colors placeholder:text-iris-text-muted hover:border-iris-border-light",
          "focus:border-iris-accent focus:outline-none focus:ring-2 focus:ring-iris-accent/20",
          "disabled:cursor-not-allowed disabled:opacity-50",
          error && "border-iris-danger focus:border-iris-danger focus:ring-iris-danger/20",
          className
        )}
        {...props}
      />
      {error && (
        <span className="text-xs text-iris-danger">{error}</span>
      )}
    </div>
  );
}
