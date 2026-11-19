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

  it("defaults workspaceDir to empty string, migrates legacy homedir default, and manages workspace artifacts", () => {
    const store = makeTempStore();
    expect(store.getSettings().workspaceDir).toBe("");

    // Workspace notes / artifacts lifecycle
    const note = store.addWorkspaceNote("/tmp/demo-proj", "Auth Plan", "# Plan\n- Step 1");
    expect(store.listWorkspaceNotes("/tmp/demo-proj")).toHaveLength(1);
    expect(store.listWorkspaceNotes("/tmp/other-proj")).toHaveLength(0);
    expect(store.deleteWorkspaceNote(note.id)).toBe(true);
    expect(store.listWorkspaceNotes("/tmp/demo-proj")).toHaveLength(0);

    // Legacy homedir default migrates cleanly when recentWorkspaces is empty
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-desktop-legacy-"));
    tmpDirs.push(legacyDir);
    const legacyFile = path.join(legacyDir, "state.json");
    fs.writeFileSync(
      legacyFile,
      JSON.stringify({
        version: 1,
        settings: { workspaceDir: os.homedir(), recentWorkspaces: [] },
        projects: [],
        threads: [],
      }),
      "utf-8",
    );
    const migrated = new DesktopStore(legacyFile);
    expect(migrated.getSettings().workspaceDir).toBe("");
  });

  it("persists CodeSession chat history, xallSessionId, and sanitizes stale running entries on reload", () => {
    const store = makeTempStore();
    const sess = store.createCodeSession({ workspaceDir: "/tmp/proj-a", title: "Fix auth bug" });
    expect(sess.title).toBe("Fix auth bug");
    expect(sess.workspaceDir).toBe("/tmp/proj-a");

    store.updateCodeSession(sess.id, {
      xallSessionId: "ses_xyz789",
      runs: [
        {
          id: "run_1",
          prompt: "Check auth",
          modelSpec: "xall-turbo/xallmi-lem:latest",
          effort: "high",
          megaThink: false,
          continueSession: false,
          worktree: false,
          files: [],
          answer: "Done",
          thinking: [],
          thinkingMs: 0,
          tools: [],
          output: "",
          status: "done",
          exitCode: 0,
          startedAt: 1000,
          finishedAt: 2000,
        },
        {
          id: "run_stale",
          prompt: "Interrupted run",
          modelSpec: "xall-turbo/xallmi-lem:latest",
          effort: "high",
          megaThink: false,
          continueSession: true,
          worktree: false,
          files: [],
          answer: "",
          thinking: [],
          thinkingMs: 0,
          tools: [],
          output: "",
          status: "running",
          startedAt: 3000,
        },
      ],
    });

    const reloaded = new DesktopStore(store.filePath);
    const loaded = reloaded.getCodeSession(sess.id);
    expect(loaded?.xallSessionId).toBe("ses_xyz789");
    expect(loaded?.runs).toHaveLength(2);
    expect(loaded?.runs[0].status).toBe("done");
    expect(loaded?.runs[1].status).toBe("error");

    expect(reloaded.deleteCodeSession(sess.id)).toBe(true);
    expect(reloaded.listCodeSessions()).toHaveLength(0);
  });
});
