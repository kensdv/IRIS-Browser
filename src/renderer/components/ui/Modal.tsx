import React, { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}

const sizeStyles = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-2xl"
};

export function Modal({ isOpen, onClose, title, description, children, size = "md" }: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="iris-animate-in fixed inset-0 z-50 flex items-center justify-center bg-[rgba(4,10,14,0.58)] p-4 backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={cn(
          "iris-scale-in max-h-[90vh] w-full overflow-auto rounded-[var(--iris-radius-xl)] border border-iris-border bg-iris-bg-raised shadow-pop",
          sizeStyles[size]
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-iris-border px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-iris-text">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-iris-text-dim">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="iris-tactile grid h-7 w-7 shrink-0 place-items-center rounded-[var(--iris-radius-sm)] text-iris-text-muted hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/35"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
