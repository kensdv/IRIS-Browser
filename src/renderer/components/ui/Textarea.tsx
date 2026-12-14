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
          "min-h-[80px] w-full resize-y rounded-[var(--iris-radius-md)] border border-iris-border bg-iris-bg-inset px-2.5 py-2 text-[13px] text-iris-text shadow-[var(--iris-inset-depth)] transition-[border-color,box-shadow,background-color] duration-200 ease-[var(--iris-ease-out)] placeholder:text-iris-text-muted hover:border-iris-border-light hover:bg-iris-bg-raised",
          "focus:border-iris-accent focus:bg-iris-bg-raised focus:shadow-[var(--iris-focus-ring)] focus:outline-none",
          "disabled:cursor-not-allowed disabled:opacity-50",
          error && "border-iris-danger focus:border-iris-danger focus:shadow-[0_0_0_3px_var(--iris-danger-soft)]",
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
