import React, { useState, useEffect } from "react";
import { Minus, Square, X, Maximize2 } from "lucide-react";

export function Titlebar() {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    window.iris.window.isMaximized().then(setIsMaximized);
  }, []);

  const handleMinimize = () => window.iris.window.minimize();
  const handleMaximize = () => window.iris.window.maximize();
  const handleClose = () => window.iris.window.close();

  return (
    <div className="h-8 flex items-center justify-between px-2 bg-iris-bg-raised/80 backdrop-blur border-b border-iris-border-light select-none">
      {/* Draggable region */}
      <div className="flex-1 flex items-center gap-2 h-full app-region-drag">
        <img
          src="/assets/branding/iris-logo-mono.svg"
          alt="IRIS"
          className="w-5 h-5"
        />
        <span className="text-xs font-semibold tracking-widest text-iris-text">IRIS</span>
      </div>

      {/* Window controls */}
      <div className="flex items-center gap-1">
        <button
          onClick={handleMinimize}
          className="p-1.5 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold rounded"
          aria-label="Minimize"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleMaximize}
          className="p-1.5 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold rounded"
          aria-label={isMaximized ? "Restore" : "Maximize"}
        >
          {isMaximized ? <Square className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={handleClose}
          className="p-1.5 text-iris-text-dim hover:text-iris-text hover:bg-iris-danger transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold rounded"
          aria-label="Close"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
