import React from "react";
import { cn } from "../../lib/utils";

interface ToggleProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
}

export function Toggle({ label, className, checked, ...props }: ToggleProps) {
  return (
    <label className="group inline-flex cursor-pointer items-center gap-2.5">
      <div className="relative">
        <input type="checkbox" checked={checked} className="peer sr-only" {...props} />
        <div
          className={cn(
            "relative h-[22px] w-[38px] rounded-full border border-iris-border bg-iris-bg-inset shadow-[var(--iris-inset-depth)] transition-[background-color,border-color,box-shadow] duration-200 ease-[var(--iris-ease-out)] peer-checked:border-iris-accent peer-checked:bg-[linear-gradient(180deg,var(--iris-accent-hi),var(--iris-accent))] peer-checked:shadow-[inset_0_1px_2px_rgba(0,0,0,0.25),0_0_12px_-2px_var(--iris-accent-glow)] peer-focus-visible:ring-2 peer-focus-visible:ring-iris-accent/40 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-iris-bg-base peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
            className
          )}
        >
          <div
            className={cn(
              "absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]",
              "transition-[transform,width] duration-[var(--iris-dur)] ease-[var(--iris-ease-spring)]",
              "peer-checked:translate-x-[18px] group-active:w-[18px] group-active:peer-checked:translate-x-[16px]"
            )}
          />
        </div>
      </div>
      {label && <span className="text-[13px] text-iris-text">{label}</span>}
    </label>
  );
}
