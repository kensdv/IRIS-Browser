import React, { useEffect, useState } from "react";
import { Copy, Minus, Square, X } from "lucide-react";

export function Titlebar() {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    window.iris.window.isMaximized().then(setIsMaximized).catch(() => undefined);
  }, []);

  const handleMinimize = () => window.iris.window.minimize();
  const handleMaximize = () => {
    window.iris.window.maximize();
    setIsMaximized((value) => !value);
  };
  const handleClose = () => window.iris.window.close();

  return (
    <header className="flex h-8 shrink-0 items-center bg-iris-bg-deep pr-1">
      <div className="iris-drag flex h-full flex-1 select-none items-center pl-3">
        <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-iris-text-muted">
          IRIS Browser
        </span>
      </div>

      <div className="iris-no-drag flex items-center gap-0.5">
        <button
          type="button"
          onClick={handleMinimize}
          className="grid h-7 w-9 place-items-center text-iris-text-dim transition-colors hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-accent"
          aria-label="Minimize"
          title="Minimize"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={handleMaximize}
          className="grid h-7 w-9 place-items-center text-iris-text-dim transition-colors hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-accent"
          aria-label={isMaximized ? "Restore" : "Maximize"}
          title={isMaximized ? "Restore" : "Maximize"}
        >
          {isMaximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
        </button>
        <button
          type="button"
          onClick={handleClose}
          className="grid h-7 w-9 place-items-center text-iris-text-dim transition-colors hover:bg-iris-danger hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-accent"
          aria-label="Close"
          title="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
