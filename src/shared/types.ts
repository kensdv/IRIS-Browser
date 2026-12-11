// Shared types across main, preload, and renderer processes

export interface IpcApi {
  getVersion: () => Promise<string>;
  window: {
    minimize: () => void;
    maximize: () => void;
    close: () => void;
    isMaximized: () => Promise<boolean>;
  };
}

export interface WindowConfig {
  width: number;
  height: number;
  frameless: boolean;
}
