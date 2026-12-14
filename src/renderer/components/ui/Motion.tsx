import React from "react";
import { cn } from "../../lib/utils";
import { useMagnetic, useSpringNumber, type SpringPreset } from "../../lib/motion";

interface MagneticProps {
  children: React.ReactNode;
  strength?: number;
  className?: string;
}

/** Wraps a CTA so it leans toward the pointer, then springs home. */
export function Magnetic({ children, strength = 0.28, className }: MagneticProps) {
  const ref = useMagnetic<HTMLSpanElement>(strength);
  return (
    <span ref={ref} className={cn("inline-block will-change-transform", className)}>
      {children}
    </span>
  );
}

interface SpringNumberProps {
  value: number;
  preset?: SpringPreset;
  format?: (value: number) => string;
  className?: string;
}

/** A number that rolls to its new value with a real spring. */
export function SpringNumber({
  value,
  preset = "settle",
  format = (next) => Math.round(next).toLocaleString(),
  className
}: SpringNumberProps) {
  const animated = useSpringNumber(value, preset);
  return (
    <span className={cn("iris-nums tabular-nums", className)}>{format(animated)}</span>
  );
}
