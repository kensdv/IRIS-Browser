import { contextBridge, ipcRenderer } from "electron";
import type { IpcApi } from "@shared/types";

const api: IpcApi = {
  getVersion: () => ipcRenderer.invoke("get-version"),
  window: {
    minimize: () => ipcRenderer.send("window-minimize"),
    maximize: () => ipcRenderer.send("window-maximize"),
    close: () => ipcRenderer.send("window-close"),
    isMaximized: () => ipcRenderer.invoke("window-is-maximized")
  }
};

contextBridge.exposeInMainWorld("iris", api);

// Type augmentation for the window object
declare global {
  interface Window {
    iris: IpcApi & {
      window: {
        minimize: () => void;
        maximize: () => void;
        close: () => void;
        isMaximized: () => Promise<boolean>;
      };
    };
  }
}
