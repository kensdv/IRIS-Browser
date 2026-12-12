import React from "react";
import { cn } from "../../lib/utils";

type BadgeVariant = "default" | "success" | "warn" | "danger" | "gold" | "outline" | "muted";

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: "bg-iris-accent-soft text-iris-accent",
  success: "bg-iris-success-soft text-iris-success",
  warn: "bg-iris-warn-soft text-iris-warn",
  danger: "bg-iris-danger-soft text-iris-danger",
  gold: "bg-iris-gold-soft text-iris-gold",
  outline: "border border-iris-border bg-transparent text-iris-text-dim",
  muted: "bg-iris-bg-hover text-iris-text-dim"
};

export function Badge({ variant = "default", children, className, style }: BadgeProps) {
  return (
    <span
      style={style}
      className={cn(
        "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-transparent px-2 py-0.5 text-[11px] font-medium leading-4",
        variantStyles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}
