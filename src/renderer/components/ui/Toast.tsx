import React, { useEffect, useState } from "react";
import { cn } from "../../lib/utils";
import { X, CheckCircle, AlertCircle, AlertTriangle, Info } from "lucide-react";

type ToastVariant = "success" | "error" | "warning" | "info";

interface ToastProps {
  variant?: ToastVariant;
  message: string;
  onClose: () => void;
  duration?: number;
  className?: string;
}

const variantStyles: Record<ToastVariant, string> = {
  success: "border-iris-success/35",
  error: "border-iris-danger/35",
  warning: "border-iris-warn/35",
  info: "border-iris-accent/35"
};

const accentStyles: Record<ToastVariant, string> = {
  success: "bg-iris-success",
  error: "bg-iris-danger",
  warning: "bg-iris-warn",
  info: "bg-iris-accent"
};

const icons: Record<ToastVariant, React.ReactNode> = {
  success: <CheckCircle className="h-4 w-4 text-iris-success" />,
  error: <AlertCircle className="h-4 w-4 text-iris-danger" />,
  warning: <AlertTriangle className="h-4 w-4 text-iris-warn" />,
  info: <Info className="h-4 w-4 text-iris-accent" />
};

export function Toast({ variant = "info", message, onClose, duration = 3000, className }: ToastProps) {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(false);
      setTimeout(onClose, 300);
    }, duration);
    return () => clearTimeout(timer);
  }, [duration, onClose]);

  if (!isVisible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "iris-slide-in fixed bottom-4 right-4 flex max-w-sm items-center gap-3 overflow-hidden rounded-[var(--iris-radius-lg)] border bg-iris-bg-raised/95 px-3.5 py-2.5 shadow-pop backdrop-blur-md",
        variantStyles[variant],
        className
      )}
    >
      <span className={cn("absolute left-0 top-0 h-full w-[3px]", accentStyles[variant])} />
      {icons[variant]}
      <span className="text-[13px] text-iris-text">{message}</span>
      <button
        onClick={() => {
          setIsVisible(false);
          setTimeout(onClose, 300);
        }}
        className="iris-tactile rounded-[var(--iris-radius-xs)] p-1 text-iris-text-muted hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/35"
        aria-label="Dismiss"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <span
        aria-hidden
        className={cn("iris-toast-progress absolute bottom-0 left-0 h-[2px] w-full opacity-60", accentStyles[variant])}
        style={{ animationDuration: `${duration}ms` }}
      />
    </div>
  );
}
