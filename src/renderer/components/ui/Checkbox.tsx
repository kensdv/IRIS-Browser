import React from "react";
import { cn } from "../../lib/utils";
import { Check } from "lucide-react";

interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
}

export function Checkbox({ label, className, checked, ...props }: CheckboxProps) {
  return (
    <label className="group inline-flex cursor-pointer items-center gap-2.5">
      <div className="relative">
        <input type="checkbox" checked={checked} className="peer sr-only" {...props} />
        <div
          className={cn(
            "grid h-[18px] w-[18px] place-items-center rounded-[6px] border border-iris-border-strong bg-iris-bg-raised",
            "transition-[background-color,border-color,box-shadow,transform] duration-200 ease-[var(--iris-ease-spring)]",
            "peer-checked:border-iris-accent peer-checked:bg-[linear-gradient(180deg,var(--iris-accent-hi),var(--iris-accent))] peer-checked:shadow-[0_0_10px_-2px_var(--iris-accent-glow)]",
            "peer-focus-visible:ring-2 peer-focus-visible:ring-iris-accent/40 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-iris-bg-base",
            "peer-disabled:cursor-not-allowed peer-disabled:opacity-50 group-active:scale-90",
            "[&>svg]:scale-50 [&>svg]:opacity-0 [&>svg]:transition-[transform,opacity] [&>svg]:duration-200 [&>svg]:ease-[var(--iris-ease-spring)]",
            "peer-checked:[&>svg]:scale-100 peer-checked:[&>svg]:opacity-100",
            className
          )}
        >
          <Check className="h-3 w-3 text-white" strokeWidth={3.5} />
        </div>
      </div>
      {label && <span className="text-[13px] text-iris-text">{label}</span>}
    </label>
  );
}
