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
            "grid h-4 w-4 place-items-center rounded-[4px] border border-iris-border-strong bg-iris-bg-raised transition-colors peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-iris-accent/35 peer-checked:border-iris-accent peer-checked:bg-iris-accent peer-hover:border-iris-accent peer-disabled:opacity-50 peer-disabled:cursor-not-allowed",
            className
          )}
        >
          {checked && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
        </div>
      </div>
      {label && <span className="text-[13px] text-iris-text">{label}</span>}
    </label>
  );
}
