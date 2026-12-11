import React from "react";
import { cn } from "../../lib/utils";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
}

const baseStyles =
  "inline-flex items-center justify-center font-medium transition-colors focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed";

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-iris-accent text-iris-text hover:bg-iris-accent-hi active:bg-iris-accent focus-visible:ring-2 focus-visible:ring-iris-gold",
  secondary:
    "bg-iris-bg-raised text-iris-text border border-iris-border hover:bg-iris-bg-hover active:bg-iris-accent focus-visible:ring-2 focus-visible:ring-iris-gold",
  ghost:
    "bg-transparent text-iris-text hover:bg-iris-bg-hover active:bg-iris-bg-raised focus-visible:ring-2 focus-visible:ring-iris-gold",
  danger:
    "bg-iris-danger text-iris-text hover:bg-[#9B2F22] active:bg-[#80251A] focus-visible:ring-2 focus-visible:ring-iris-gold"
};

const sizeStyles = {
  sm: "px-3 py-1.5 text-xs rounded-md",
  md: "px-4 py-2 text-sm rounded-md",
  lg: "px-5 py-2.5 text-base rounded-lg"
};

export function Button({
  variant = "primary",
  size = "md",
  disabled = false,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(baseStyles, variantStyles[variant], sizeStyles[size], className)}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  );
}
