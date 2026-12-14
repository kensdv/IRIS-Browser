import React from "react";
import { cn } from "../../lib/utils";

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
}

export function Select({ label, error, options, className, ...props }: SelectProps) {
  const baseStyles =
    "h-[34px] w-full cursor-pointer rounded-[var(--iris-radius-md)] border border-iris-border bg-iris-bg-inset px-2.5 text-[13px] text-iris-text shadow-[var(--iris-inset-depth)] transition-[border-color,box-shadow,background-color] duration-200 ease-[var(--iris-ease-out)] hover:border-iris-border-light hover:bg-iris-bg-raised focus-visible:border-iris-accent focus-visible:bg-iris-bg-raised focus-visible:outline-none focus-visible:shadow-[var(--iris-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-xs font-medium text-iris-text-dim">{label}</label>
      )}
      <select
        className={cn(
          baseStyles,
          error && "border-iris-danger focus-visible:border-iris-danger focus-visible:shadow-[0_0_0_3px_var(--iris-danger-soft)]",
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
