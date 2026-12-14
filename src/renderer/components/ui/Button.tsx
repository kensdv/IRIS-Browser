import React from "react";
import { cn } from "../../lib/utils";
import { Magnetic } from "./Motion";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  /** Lean toward the pointer. Best on hero CTAs, not dense toolbars. */
  magnetic?: boolean;
}

const baseStyles =
  "iris-tactile inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/40 focus-visible:ring-offset-1 focus-visible:ring-offset-iris-bg-base disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100";

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "border border-[color-mix(in_srgb,var(--iris-accent)_55%,transparent)] bg-[linear-gradient(180deg,var(--iris-accent-hi),var(--iris-accent))] text-iris-accent-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_16px_-8px_var(--iris-accent-glow)] hover:brightness-105 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_10px_24px_-10px_var(--iris-accent-glow)]",
  secondary:
    "border border-iris-border bg-iris-bg-raised text-iris-text shadow-[var(--iris-rim)] hover:-translate-y-px hover:border-iris-border-light hover:bg-iris-bg-hover hover:shadow-card",
  ghost:
    "border border-transparent bg-transparent text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text",
  danger:
    "border border-transparent bg-iris-danger text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:brightness-110"
};

const sizeStyles = {
  sm: "h-7 px-2.5 text-xs rounded-[var(--iris-radius-sm)]",
  md: "h-8 px-3 text-[13px] rounded-[var(--iris-radius-md)]",
  lg: "h-9 px-4 text-sm rounded-[var(--iris-radius-lg)]"
};

export function Button({
  variant = "primary",
  size = "md",
  disabled = false,
  magnetic = false,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  const button = (
    <button
      type={type}
      className={cn(baseStyles, variantStyles[variant], sizeStyles[size], className)}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  );

  return magnetic ? <Magnetic>{button}</Magnetic> : button;
}
