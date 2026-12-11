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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
          onClick={closeModal}
        >
          <div
            className={`w-full mx-4 bg-iris-bg-raised border border-iris-border rounded-lg shadow-xl ${
              modal.size === "sm" ? "max-w-sm" : modal.size === "lg" ? "max-w-lg" : "max-w-md"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {modal.title && (
              <div className="flex items-center justify-between px-4 py-3 border-b border-iris-border">
                <h2 className="text-base font-medium text-iris-text">{modal.title}</h2>
                <button
                  onClick={closeModal}
                  className="p-1 text-iris-text-dim hover:text-iris-text transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold rounded"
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
