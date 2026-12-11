// Shared types across main, preload, and renderer processes

export interface WindowConfig {
  width: number;
  height: number;
  frameless: boolean;
}

// Re-export IPC types for convenience
export type { IpcApi, ProfilesIPC, FoldersIPC, TagsIPC, ProxiesIPC, LogIPC, BrowserIPC, FingerprintIPC } from "./ipc";
export type { Proxy, CreateProxy, UpdateProxy, ProxyCheckResult } from "./proxy";
