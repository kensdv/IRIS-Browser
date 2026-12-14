import { useEffect, useRef, useState } from "react";

/**
 * D3 Motion spring presets.
 *
 * The same numbers the d3motion.pro runtime uses. Keep motion physical:
 * follow = pointer tracking, settle = releasing a drag, soft = panels,
 * lead/trail = stretchy pills, pop = icon/badge selection.
 */
export const SPRING_PRESETS = {
  follow: { stiffness: 900, damping: 50 },
  settle: { stiffness: 280, damping: 22 },
  soft: { stiffness: 260, damping: 24 },
  lead: { stiffness: 620, damping: 36 },
  trail: { stiffness: 190, damping: 19 },
  pop: { stiffness: 520, damping: 16 }
} as const;

export type SpringPreset = keyof typeof SPRING_PRESETS;

/** Track the OS "reduce motion" preference live. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(query.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);

  return reduced;
}

/**
 * Animate a number to `target` with a real spring integrator (120 Hz substeps).
 * Use for counters, online totals and any figure that ticks in place.
 */
export function useSpringNumber(target: number, preset: SpringPreset = "settle"): number {
  const reduced = usePrefersReducedMotion();
  const [value, setValue] = useState(target);
  const x = useRef(target);
  const v = useRef(0);
  const raf = useRef(0);
  const last = useRef(0);

  useEffect(() => {
    if (reduced) {
      x.current = target;
      v.current = 0;
      setValue(target);
      return;
    }

    const cfg = SPRING_PRESETS[preset];
    const step = (now: number) => {
      if (!last.current) last.current = now;
      const elapsed = Math.min((now - last.current) / 1000, 1 / 30);
      last.current = now;

      let remaining = elapsed;
      while (remaining > 0) {
        const h = Math.min(1 / 120, remaining);
        const force = -cfg.stiffness * (x.current - target) - cfg.damping * v.current;
        v.current += force * h;
        x.current += v.current * h;
        remaining -= h;
      }

      if (Math.abs(x.current - target) < 0.001 && Math.abs(v.current) < 0.001) {
        x.current = target;
        v.current = 0;
        setValue(target);
        raf.current = 0;
        return;
      }

      setValue(x.current);
      raf.current = requestAnimationFrame(step);
    };

    if (!raf.current) raf.current = requestAnimationFrame(step);

    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
      last.current = 0;
    };
  }, [target, preset, reduced]);

  return value;
}

/**
 * Pointer-following magnetic offset for hero CTAs.
 * Attach the returned ref to a wrapper element (never the button itself,
 * so the button keeps its own press transform).
 */
export function useMagnetic<T extends HTMLElement = HTMLDivElement>(strength = 0.28) {
  const ref = useRef<T | null>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let raf = 0;

    const render = () => {
      currentX += (targetX - currentX) * 0.22;
      currentY += (targetY - currentY) * 0.22;
      el.style.transform = `translate3d(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px, 0)`;

      if (Math.abs(targetX - currentX) > 0.05 || Math.abs(targetY - currentY) > 0.05) {
        raf = requestAnimationFrame(render);
      } else {
        raf = 0;
        if (targetX === 0 && targetY === 0) el.style.transform = "";
      }
    };

    const onMove = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      targetX = (event.clientX - (rect.left + rect.width / 2)) * strength;
      targetY = (event.clientY - (rect.top + rect.height / 2)) * strength;
      if (!raf) raf = requestAnimationFrame(render);
    };

    const onLeave = () => {
      targetX = 0;
      targetY = 0;
      if (!raf) raf = requestAnimationFrame(render);
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointercancel", onLeave);

    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointercancel", onLeave);
      if (raf) cancelAnimationFrame(raf);
      el.style.transform = "";
    };
  }, [strength, reduced]);

  return ref;
}
