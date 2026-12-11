import React from "react";
import { cn } from "../../lib/utils";

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
}

export function Select({ label, error, options, className, ...props }: SelectProps) {
  const baseStyles =
    "w-full px-3 py-2 text-sm bg-iris-bg-base text-iris-text border border-iris-border rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold focus-visible:border-iris-gold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer";

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-xs font-medium text-iris-text-dim">{label}</label>
      )}
      <select className={cn(baseStyles, error && "border-iris-danger focus-visible:ring-iris-danger", className)} {...props}>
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
