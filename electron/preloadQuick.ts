import { contextBridge, ipcRenderer } from "electron";
import type { QuickEntryBridge } from "../src/lib/types";

const bridge: QuickEntryBridge = {
  submit: (payload) => ipcRenderer.invoke("quick:promote", payload),
  close: () => ipcRenderer.invoke("quick:close"),
  getAppearance: () => ipcRenderer.invoke("quick:appearance"),
};

contextBridge.exposeInMainWorld("xallQuick", bridge);
