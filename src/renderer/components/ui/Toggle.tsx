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
            "h-5 w-9 rounded-full bg-iris-border-light transition-colors peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-iris-accent/35 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-iris-bg-base peer-checked:bg-iris-accent peer-disabled:opacity-50 peer-disabled:cursor-not-allowed",
            className
          )}
        >
          <div
            className={cn(
              "absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-4"
            )}
          />
        </div>
      </div>
      {label && <span className="text-[13px] text-iris-text">{label}</span>}
    </label>
  );
}
