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
  success: "border-iris-success bg-iris-bg-base",
  error: "border-iris-danger bg-iris-bg-base",
  warning: "border-iris-warn bg-iris-bg-base",
  info: "border-iris-accent bg-iris-bg-base"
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
        "fixed bottom-4 right-4 flex items-center gap-3 px-4 py-3 border rounded-lg shadow-lg transition-all duration-300",
        variantStyles[variant],
        className
      )}
    >
      {icons[variant]}
      <span className="text-sm text-iris-text">{message}</span>
      <button
        onClick={() => {
          setIsVisible(false);
          setTimeout(onClose, 300);
        }}
        className="p-1 text-iris-text-dim hover:text-iris-text transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold rounded"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
