import React, { createContext, useContext, useState, useCallback } from "react";
import { AlertCircle, AlertTriangle, CheckCircle, Info } from "lucide-react";

type ToastVariant = "success" | "error" | "warning" | "info";

interface Toast {
  id: string;
  variant: ToastVariant;
  message: string;
}

interface ToastContextType {
  showToast: (variant: ToastVariant, message: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

const toastAccent: Record<ToastVariant, string> = {
  success: "bg-iris-success",
  error: "bg-iris-danger",
  warning: "bg-iris-warn",
  info: "bg-iris-accent"
};

const toastIcon: Record<ToastVariant, React.ReactNode> = {
  success: <CheckCircle className="h-4 w-4 text-iris-success" />,
  error: <AlertCircle className="h-4 w-4 text-iris-danger" />,
  warning: <AlertTriangle className="h-4 w-4 text-iris-warn" />,
  info: <Info className="h-4 w-4 text-iris-accent" />
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((variant: ToastVariant, message: string) => {
    const id = Math.random().toString(36).substring(7);
    setToasts((prev) => [...prev, { id, variant, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className="iris-slide-in pointer-events-auto relative flex items-center gap-3 overflow-hidden rounded-[var(--iris-radius-lg)] border border-iris-border bg-iris-bg-raised/95 px-4 py-3 text-[13px] text-iris-text shadow-pop backdrop-blur-md"
          >
            <span className={`absolute left-0 top-0 h-full w-[3px] ${toastAccent[toast.variant]}`} />
            {toastIcon[toast.variant]}
            <span>{toast.message}</span>
            <span
              aria-hidden
              className={`iris-toast-progress absolute bottom-0 left-0 h-[2px] w-full opacity-60 ${toastAccent[toast.variant]}`}
              style={{ animationDuration: "3000ms" }}
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (context === undefined) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}
