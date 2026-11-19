import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DesktopStore } from "../electron/store";

const tmpDirs: string[] = [];

function makeTempStore(): DesktopStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-desktop-store-"));
  tmpDirs.push(dir);
  return new DesktopStore(path.join(dir, "state.json"));
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const d = tmpDirs.pop()!;
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe("DesktopStore", () => {
  it("persists threads, auto-titles on first user message, and reloads cleanly", () => {
    const store = makeTempStore();
    const thread = store.createThread({ model: "xallmi-lem", effort: "high" });
    expect(thread.title).toBe("New chat");

    store.appendMessage(thread.id, {
      id: "m1",
      role: "user",
      content: "Explain single-GPU request queuing in FastAPI",
      createdAt: Date.now(),
    });

    const reloaded = new DesktopStore(store.filePath);
    const loadedThread = reloaded.getThread(thread.id);
    expect(loadedThread).toBeDefined();
    expect(loadedThread?.title).toBe("Explain single-GPU request queuing in FastAPI");
    expect(loadedThread?.messages).toHaveLength(1);

    const mode = fs.statSync(store.filePath).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it("manages projects, knowledge files, and unlinks deleted projects from threads", () => {
    const store = makeTempStore();
    const proj = store.createProject({
      name: "Core Engine",
      description: "Gateway specs",
      systemPrompt: "Be strict.",
    });
    const withFiles = store.addProjectFiles(proj.id, [
      { name: "spec.md", content: "# Spec", size: 6 },
    ]);
    expect(withFiles?.files).toHaveLength(1);

    const thr = store.createThread({ projectId: proj.id });
    expect(thr.projectId).toBe(proj.id);

    expect(store.deleteProject(proj.id)).toBe(true);
    expect(store.getThread(thr.id)?.projectId).toBeNull();
  });
});
