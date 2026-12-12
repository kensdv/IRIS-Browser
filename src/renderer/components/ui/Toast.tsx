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
  success: "border-iris-border",
  error: "border-iris-border",
  warning: "border-iris-border",
  info: "border-iris-border"
};

const icons: Record<ToastVariant, React.ReactNode> = {
  success: <CheckCircle className="w-4 h-4 text-iris-success" />,
  error: <AlertCircle className="w-4 h-4 text-iris-danger" />,
  warning: <AlertTriangle className="w-4 h-4 text-iris-warn" />,
  info: <Info className="w-4 h-4 text-iris-accent" />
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
      className={cn(
        "iris-animate-in fixed bottom-4 right-4 flex items-center gap-3 rounded-lg border bg-iris-bg-raised px-3.5 py-2.5 shadow-pop transition-all duration-300",
        variantStyles[variant],
        className
      )}
    >
      {icons[variant]}
      <span className="text-[13px] text-iris-text">{message}</span>
      <button
        onClick={() => {
          setIsVisible(false);
          setTimeout(onClose, 300);
        }}
        className="rounded p-1 text-iris-text-muted transition-colors hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/35"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
