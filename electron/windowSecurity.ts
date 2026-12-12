interface Frame {
  url: string;
  parent?: Frame | null;
}

interface Contents {
  mainFrame: Frame;
}

export function assertWindowSender(
  event: { sender: Contents; senderFrame: Frame | null },
  contents: Contents | undefined,
  expectedUrl: string,
): void {
  if (!contents || event.sender !== contents || !event.senderFrame ||
      event.senderFrame !== contents.mainFrame || event.senderFrame.url !== expectedUrl) {
    throw new Error("Untrusted IPC sender");
  }
}

export function allowFrameNavigation(
  details: { url: string; isMainFrame: boolean; frame: Frame | null; initiator?: Frame | null },
  mainFrame: Frame,
  expectedUrl: string,
  isRegisteredPreview: (url: string) => boolean,
): boolean {
  if (details.isMainFrame) return details.url === expectedUrl;
  if (!isRegisteredPreview(details.url) || mainFrame.url !== expectedUrl || details.initiator !== mainFrame || details.frame?.parent !== mainFrame) {
    return false;
  }
  // Only the app can set the initial src of these sandboxed preview frames.
  if (details.frame.url && details.frame.url !== "about:blank") return false;
  return true;
}
