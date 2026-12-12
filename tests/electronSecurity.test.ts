import { describe, expect, it, vi } from "vitest";
import { assertWindowSender, allowFrameNavigation } from "../electron/windowSecurity";

const appUrl = "file:///app/dist/index.html";
const mainFrame = { url: appUrl };
const contents = { mainFrame };

describe("Electron window boundaries", () => {
  it("requires the exact main frame and app URL", () => {
    expect(() => assertWindowSender({ sender: contents, senderFrame: mainFrame }, contents, appUrl)).not.toThrow();
    const child = { url: appUrl };
    const quick = { mainFrame: { url: `${appUrl}?mode=quick` } };
    expect(() => assertWindowSender({ sender: contents, senderFrame: child }, contents, appUrl)).toThrow();
    expect(() => assertWindowSender({ sender: quick, senderFrame: quick.mainFrame }, contents, appUrl)).toThrow();
    expect(() => assertWindowSender({ sender: contents, senderFrame: mainFrame }, contents, `${appUrl}.other`)).toThrow();
    expect(() => assertWindowSender({ sender: contents, senderFrame: null }, contents, appUrl)).toThrow();
  });

  it("allows only the exact app document in the top frame", () => {
    const nav = { isMainFrame: true, frame: null, url: appUrl };
    expect(allowFrameNavigation(nav, mainFrame, appUrl, () => false)).toBe(true);
    for (const url of [`${appUrl}.other`, `${appUrl}?mode=quick`, "file:///app/dist/other.html", "https://example.test/"]) {
      expect(allowFrameNavigation({ ...nav, url }, mainFrame, appUrl, () => false)).toBe(false);
    }
  });
});

const electron = vi.hoisted(() => ({
  contextBridge: { exposeInMainWorld: vi.fn() },
  ipcRenderer: { invoke: vi.fn() },
}));
vi.mock("electron", () => electron);

it("exposes only the three Quick Entry operations from its preload", async () => {
  await import("../electron/preloadQuick");
  expect(electron.contextBridge.exposeInMainWorld).toHaveBeenCalledTimes(1);
  const [name, bridge] = electron.contextBridge.exposeInMainWorld.mock.calls[0];
  expect(name).toBe("xallQuick");
  expect(Object.keys(bridge).sort()).toEqual(["close", "getAppearance", "submit"]);
  bridge.submit({ prompt: "hello", model: "xallmi-lem", effort: "high" });
  bridge.close();
  bridge.getAppearance();
  expect(electron.ipcRenderer.invoke.mock.calls.map(([channel]) => channel)).toEqual([
    "quick:promote", "quick:close", "quick:appearance",
  ]);
});

it("only lets the main window initialize a registered desktop preview URL", () => {
  const preview = "xall-artifact://preview/d29c226f-d701-4aec-9e1d-69068f465ef1";
  const isRegistered = (url: string) => url === preview;
  const frame = { url: "about:blank", parent: mainFrame };
  const navigation = { url: preview, isMainFrame: false, frame, initiator: mainFrame };
  expect(allowFrameNavigation(navigation, mainFrame, appUrl, isRegistered)).toBe(true);
  expect(allowFrameNavigation({ ...navigation, initiator: frame }, mainFrame, appUrl, isRegistered)).toBe(false);
  expect(allowFrameNavigation({ ...navigation, frame: { ...frame, url: preview } }, mainFrame, appUrl, isRegistered)).toBe(false);
  expect(allowFrameNavigation({ ...navigation, url: `${preview}-other` }, mainFrame, appUrl, isRegistered)).toBe(false);
});
