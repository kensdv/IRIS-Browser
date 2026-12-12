import type { IpcApi } from "../shared/ipc";

declare global {
  interface Window {
    iris: IpcApi;
  }
}

declare module "*.css";

export {};
