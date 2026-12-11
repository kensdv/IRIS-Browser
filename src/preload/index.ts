import { contextBridge, ipcRenderer } from "electron";
import type { IpcApi } from "@shared/types";

const api: IpcApi = {
  getVersion: () => ipcRenderer.invoke("get-version")
};

contextBridge.exposeInMainWorld("iris", api);

// Type augmentation for the window object
declare global {
  interface Window {
    iris: IpcApi;
  }
}
