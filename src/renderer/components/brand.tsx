import React from "react";
import { cn } from "../lib/utils";

/** Vite serves the `assets` folder as publicDir, so branding lives at /branding. */
export const LOGO_SRC = "branding/iris-logo-icon.svg";

interface LogoProps {
  size?: number;
  className?: string;
  alt?: string;
}

export function Logo({ size = 24, className, alt = "IRIS" }: LogoProps) {
  return (
    <img
      src={LOGO_SRC}
      alt={alt}
      width={size}
      height={size}
      className={cn("shrink-0 select-none", className)}
      draggable={false}
    />
  );
}

interface BrandMarkProps {
  collapsed?: boolean;
  className?: string;
}

export function BrandMark({ collapsed = false, className }: BrandMarkProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="relative grid h-8 w-8 place-items-center rounded-lg bg-iris-bg-deep/80 ring-1 ring-iris-border-light">
        <Logo size={20} />
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <div className="text-[15px] font-semibold tracking-[0.22em] text-iris-text">IRIS</div>
          <div className="text-[10px] uppercase tracking-[0.18em] text-iris-text-muted">Anti-detect</div>
        </div>
      )}
    </div>
  );
}
