import React from "react";
import { cn } from "../../lib/utils";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export function Input({ label, error, className, ...props }: InputProps) {
  const baseStyles =
    "h-[34px] w-full rounded-md border border-iris-border bg-iris-bg-raised px-2.5 text-[13px] text-iris-text transition-colors placeholder:text-iris-text-muted hover:border-iris-border-light focus-visible:border-iris-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/20 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-xs font-medium text-iris-text-dim">{label}</label>
      )}
      <input
        className={cn(
          baseStyles,
          error && "border-iris-danger focus-visible:border-iris-danger focus-visible:ring-iris-danger/20",
          className
        )}
        {...props}
      />
      {error && <span className="text-xs text-iris-danger">{error}</span>}
    </div>
  );
}
