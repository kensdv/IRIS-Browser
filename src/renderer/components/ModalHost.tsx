import React, { createContext, useContext, useState, useCallback } from "react";

interface ModalOptions {
  title?: string;
  content: React.ReactNode;
  size?: "sm" | "md" | "lg";
}

interface ModalContextType {
  openModal: (options: ModalOptions) => void;
  closeModal: () => void;
}

const ModalContext = createContext<ModalContextType | undefined>(undefined);

export function ModalProvider({ children }: { children: React.ReactNode }) {
  const [modal, setModal] = useState<ModalOptions | null>(null);

  const openModal = useCallback((options: ModalOptions) => {
    setModal(options);
  }, []);

  const closeModal = useCallback(() => {
    setModal(null);
  }, []);

  return (
    <ModalContext.Provider value={{ openModal, closeModal }}>
      {children}
      {modal && (
        <div
          className="iris-animate-in fixed inset-0 z-50 flex items-center justify-center bg-[rgba(4,10,14,0.58)] p-4 backdrop-blur-[6px]"
          onClick={closeModal}
        >
          <div
            className={`iris-scale-in w-full rounded-[var(--iris-radius-xl)] border border-iris-border bg-iris-bg-raised shadow-pop ${
              modal.size === "sm" ? "max-w-sm" : modal.size === "lg" ? "max-w-lg" : "max-w-md"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {modal.title && (
              <div className="flex items-center justify-between border-b border-iris-border px-4 py-3">
                <h2 className="text-base font-semibold tracking-[-0.01em] text-iris-text">{modal.title}</h2>
                <button
                  onClick={closeModal}
                  className="iris-tactile grid h-7 w-7 place-items-center rounded-[var(--iris-radius-sm)] text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/35"
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>
            )}
            <div className="p-4">{modal.content}</div>
          </div>
        </div>
      )}
    </ModalContext.Provider>
  );
}

export function useModal() {
  const context = useContext(ModalContext);
  if (context === undefined) {
    throw new Error("useModal must be used within a ModalProvider");
  }
  return context;
}
