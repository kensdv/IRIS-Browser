import React from "react";
import { cn } from "../../lib/utils";
import { Check } from "lucide-react";

interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
}

export function Checkbox({ label, className, checked, ...props }: CheckboxProps) {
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
            "w-4 h-4 rounded border border-iris-border bg-iris-bg-base transition-colors peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-iris-gold peer-checked:bg-iris-accent peer-checked:border-iris-accent peer-hover:border-iris-accent-hi peer-disabled:opacity-50 peer-disabled:cursor-not-allowed",
            className
          )}
        >
          {checked && <Check className="w-3 h-3 text-iris-text m-0.5" />}
        </div>
      </div>
      {label && <span className="text-sm text-iris-text">{label}</span>}
    </label>
  );
}
