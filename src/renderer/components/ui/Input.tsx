import React from "react";
import { cn } from "../../lib/utils";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, className, ...props },
  ref
) {
  const baseStyles =
    "h-[34px] w-full rounded-[var(--iris-radius-md)] border border-iris-border bg-iris-bg-inset px-2.5 text-[13px] text-iris-text shadow-[var(--iris-inset-depth)] transition-[border-color,box-shadow,background-color] duration-200 ease-[var(--iris-ease-out)] placeholder:text-iris-text-muted hover:border-iris-border-light hover:bg-iris-bg-raised focus-visible:border-iris-accent focus-visible:bg-iris-bg-raised focus-visible:outline-none focus-visible:shadow-[var(--iris-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-xs font-medium text-iris-text-dim">{label}</label>
      )}
      <input
        ref={ref}
        className={cn(
          baseStyles,
          error && "border-iris-danger focus-visible:border-iris-danger focus-visible:shadow-[0_0_0_3px_var(--iris-danger-soft)]",
          className
        )}
        {...props}
      />
      {error && <span className="text-xs text-iris-danger">{error}</span>}
    </div>
  );
});
