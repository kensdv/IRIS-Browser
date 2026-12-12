import React from "react";
import { cn } from "../../lib/utils";

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
}

export function Select({ label, error, options, className, ...props }: SelectProps) {
  const baseStyles =
    "h-[34px] w-full cursor-pointer rounded-md border border-iris-border bg-iris-bg-raised px-2.5 text-[13px] text-iris-text transition-colors hover:border-iris-border-light focus-visible:border-iris-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/20 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-xs font-medium text-iris-text-dim">{label}</label>
      )}
      <select
        className={cn(
          baseStyles,
          error && "border-iris-danger focus-visible:border-iris-danger focus-visible:ring-iris-danger/20",
          className
        )}
        {...props}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && <span className="text-xs text-iris-danger">{error}</span>}
    </div>
  );
}
