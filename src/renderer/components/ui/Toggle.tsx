import React from "react";
import { cn } from "../../lib/utils";

interface ToggleProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
}

export function Toggle({ label, className, checked, ...props }: ToggleProps) {
  return (
    <label className="inline-flex items-center gap-2 cursor-pointer">
      <div className="relative">
        <input
          type="checkbox"
          checked={checked}
          className="sr-only peer"
          {...props}
        />
        <div
          className={cn(
            "w-10 h-5 rounded-full border border-iris-border bg-iris-bg-base transition-colors peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-iris-gold peer-checked:bg-iris-accent peer-checked:border-iris-accent peer-disabled:opacity-50 peer-disabled:cursor-not-allowed",
            className
          )}
        >
          <div
            className={cn(
              "absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-iris-text transition-transform peer-checked:translate-x-5"
            )}
          />
        </div>
      </div>
      {label && <span className="text-sm text-iris-text">{label}</span>}
    </label>
  );
}
