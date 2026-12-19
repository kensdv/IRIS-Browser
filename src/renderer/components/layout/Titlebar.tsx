import React, { useEffect, useState } from "react";
import { Copy, Minus, Square, X } from "lucide-react";
import { Logo } from "../brand";

export function Titlebar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [workspace, setWorkspace] = useState<{ label: string; email: string }>({
    label: "",
    email: ""
  });

  useEffect(() => {
    const sync = () => {
      window.iris.window.isMaximized().then(setIsMaximized).catch(() => undefined);
    };
    sync();
    // Keep the button in sync when the window is maximized/restored by the OS,
    // double-click on the title bar, or a keyboard shortcut.
    window.addEventListener("resize", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  useEffect(() => {
    const loadWorkspace = () => {
      window.iris.settings
        .get()
        .then((settings) =>
          setWorkspace({
            label: String(settings.workspaceLabel || ""),
            email: String(settings.workspaceEmail || "")
          })
        )
        .catch(() => undefined);
    };
    loadWorkspace();
    window.addEventListener("iris:settings-changed", loadWorkspace);
    window.addEventListener("focus", loadWorkspace);
    return () => {
      window.removeEventListener("iris:settings-changed", loadWorkspace);
      window.removeEventListener("focus", loadWorkspace);
    };
  }, []);

  const handleMinimize = () => window.iris.window.minimize();
  const handleMaximize = () => {
    window.iris.window.maximize();
    // The main process toggles the state; query the real value instead of
    // guessing, so the icon never drifts out of sync.
    window.setTimeout(() => {
      window.iris.window.isMaximized().then(setIsMaximized).catch(() => undefined);
    }, 50);
  };
  const handleClose = () => window.iris.window.close();

  const control =
    "iris-tactile grid h-7 w-9 place-items-center rounded-[var(--iris-radius-xs)] text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-accent";

  return (
    <header className="flex h-8 shrink-0 items-center border-b border-iris-border/60 bg-iris-bg-deep pr-1">
      <div className="iris-drag flex h-full flex-1 select-none items-center gap-2 pl-3">
        <Logo size={14} />
        <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-iris-text-muted">
          IRIS Browser
        </span>
        {workspace.label && (
          <span
            className="max-w-[220px] truncate text-[10px] text-iris-text-dim"
            title={workspace.email ? `${workspace.label} · ${workspace.email}` : workspace.label}
          >
            · {workspace.label}
          </span>
        )}
      </div>

      <div className="iris-no-drag flex items-center gap-0.5">
        <button
          type="button"
          onClick={handleMinimize}
          className={control}
          aria-label="Minimize"
          title="Minimize"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={handleMaximize}
          className={control}
          aria-label={isMaximized ? "Restore" : "Maximize"}
          title={isMaximized ? "Restore" : "Maximize"}
        >
          {isMaximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
        </button>
        <button
          type="button"
          onClick={handleClose}
          className="iris-tactile grid h-7 w-9 place-items-center rounded-[var(--iris-radius-xs)] text-iris-text-dim hover:bg-iris-danger hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-accent"
          aria-label="Close"
          title="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
