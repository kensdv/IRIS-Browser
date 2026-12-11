import React from "react";
import { cn } from "../../lib/utils";

type BadgeVariant = "default" | "success" | "warn" | "danger" | "gold";

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: "bg-iris-accent text-iris-text",
  success: "bg-iris-success text-iris-text",
  warn: "bg-iris-warn text-iris-text",
  danger: "bg-iris-danger text-iris-text",
  gold: "bg-iris-gold text-iris-bg-deep"
};

export function Badge({ variant = "default", children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full",
        variantStyles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}
