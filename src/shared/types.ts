// Shared types across main, preload, and renderer processes

export interface IpcApi {
  // Phase 0: placeholder for future IPC methods
  getVersion: () => Promise<string>;
}

export interface WindowConfig {
  width: number;
  height: number;
  frameless: boolean;
}
