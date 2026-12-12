import React from "react";
import { cn } from "../../lib/utils";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
}

const baseStyles =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/35 focus-visible:ring-offset-1 focus-visible:ring-offset-iris-bg-base disabled:opacity-50 disabled:cursor-not-allowed";

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-iris-accent text-white border border-transparent hover:bg-iris-accent-hi active:bg-iris-accent-hi",
  secondary:
    "bg-iris-bg-raised text-iris-text border border-iris-border hover:bg-iris-bg-hover hover:border-iris-border-light active:bg-iris-bg-hover",
  ghost:
    "bg-transparent text-iris-text-dim border border-transparent hover:text-iris-text hover:bg-iris-bg-hover active:bg-iris-bg-hover",
  danger:
    "bg-iris-danger text-white border border-transparent hover:bg-[#D92D20] active:bg-[#B42318]"
};

const sizeStyles = {
  sm: "h-7 px-2.5 text-xs rounded-md",
  md: "h-8 px-3 text-[13px] rounded-md",
  lg: "h-9 px-4 text-sm rounded-md"
};

export function Button({
  variant = "primary",
  size = "md",
  disabled = false,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(baseStyles, variantStyles[variant], sizeStyles[size], className)}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  );
}
