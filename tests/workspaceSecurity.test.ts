import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkspaceSnapshotTracker, hardenedGitArgs, readSafeFile, codeAgentEnvironment, codeAgentPromptArgs, initWorkspaceGit, inspectWorkspaceGit } from "../electron/codeRunner";
import { SkillStoreClient } from "../electron/skillStore";

let fixture: string;
let root: string;
let outside: string;
beforeEach(() => {
  fixture = fs.mkdtempSync(path.resolve(".workspace-security-test-"));
  root = path.join(fixture, "workspace");
  outside = path.join(fixture, "outside");
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(root, "file.txt"), "workspace");
  fs.writeFileSync(path.join(outside, "file.txt"), "outside");
});
afterEach(() => fs.rmSync(fixture, { recursive: true, force: true }));

it("reads regular files and rejects outside paths, symlink escapes, and directories", () => {
  fs.symlinkSync(outside, path.join(root, "escape"));
  fs.symlinkSync("file.txt", path.join(root, "inside.txt"));
  expect(readSafeFile(root, "file.txt").content).toBe("workspace");
  expect(readSafeFile(root, "inside.txt").content).toBe("workspace");
  expect(() => readSafeFile(root, "escape/file.txt")).toThrow();
  expect(() => readSafeFile(root, path.join(outside, "file.txt"))).toThrow();
  expect(() => readSafeFile(root, ".")).toThrow();
});

it("never follows a symlink introduced after a snapshot", () => {
  const tracker = new WorkspaceSnapshotTracker();
  tracker.ensureBaseline(root);
  fs.unlinkSync(path.join(root, "file.txt"));
  fs.symlinkSync(path.join(outside, "file.txt"), path.join(root, "file.txt"));
  expect(tracker.discardFile(root, "file.txt").ok).toBe(false);
  expect(fs.readFileSync(path.join(outside, "file.txt"), "utf-8")).toBe("outside");
});

it("rejects workspace skill roots redirected outside the workspace", async () => {
  fs.symlinkSync(outside, path.join(root, ".agents"));
  const client = new SkillStoreClient();
  expect(client.uninstallSkill({ skillId: "sample", scope: "repo", workspaceDir: root }).ok).toBe(false);
});

it("prepends the required Git hardening flags", () => {
  const args = hardenedGitArgs(["status", "--short"]);
  for (const setting of ["core.fsmonitor=false", "core.hooksPath=/dev/null", "core.sshCommand=false",
    "protocol.ext.allow=never", "credential.helper=", "core.pager=cat"]) {
    expect(args[args.indexOf(setting) - 1]).toBe("-c");
  }
  expect(args.slice(-2)).toEqual(["status", "--short"]);
});

it("omits ambient credentials from the Code agent's environment", () => {
  const extra = { XALL_EXT_KEY_SELECTED: "selected" };
  const ambient = { PATH: "/bin", XALL_EXT_KEY_OTHER: "unrelated", GITHUB_TOKEN: "token" };
  expect(codeAgentEnvironment(root, extra, ambient)).toEqual({ PATH: "/bin", ...extra, PWD: root, NO_COLOR: "1" });
});

it("only activates a previously selected workspace and rejects a replaced root", async () => {
  const { DesktopStore } = await import("../electron/store");
  const file = path.join(fixture, "state.json");
  const store = new DesktopStore(file);
  expect(() => store.activateWorkspace(outside)).toThrow();
  store.selectWorkspace(root);
  expect(new DesktopStore(file).activateWorkspace(root).workspaceDir).toBe(root);
  expect(() => store.activateWorkspace(outside)).toThrow();
  fs.renameSync(root, `${root}-original`);
  fs.symlinkSync(outside, root);
  expect(() => store.requireActiveWorkspace()).toThrow();
  expect(() => new DesktopStore(file).activateWorkspace(root)).toThrow();
});

it("rejects symlinked skills at install and uninstall without fetching or changing files", async () => {
  const base = path.join(root, ".agents", "skills");
  fs.mkdirSync(base, { recursive: true });
  fs.symlinkSync(outside, path.join(base, "sample"));
  const fetcher = vi.fn(async () => ({ ok: true, status: 200, bytes: new Uint8Array() }));
  const client = new SkillStoreClient();
  const skill = { id: "sample", name: "Sample", description: "", category: "test", tags: [],
    path: "skills/sample", version: "1.0.0", files: [{ path: "SKILL.md", sha256: "0".repeat(64), bytes: 0 }], totalBytes: 0 };
  expect((await client.installSkill({ skill, scope: "repo", workspaceDir: root, fetcher })).ok).toBe(false);
  expect(client.uninstallSkill({ skillId: skill.id, scope: "repo", workspaceDir: root }).ok).toBe(false);
  expect(fetcher).not.toHaveBeenCalled();
  expect(fs.readFileSync(path.join(outside, "file.txt"), "utf-8")).toBe("outside");
});

it("does not treat parent Git metadata as part of a selected subfolder", async () => {
  expect((await initWorkspaceGit(root)).ok).toBe(true);
  const child = path.join(root, "subfolder");
  fs.mkdirSync(child);
  expect((await inspectWorkspaceGit(child)).isGitRepo).toBe(false);
  expect((await inspectWorkspaceGit(root)).isGitRepo).toBe(true);
});

it("places a literal end-of-options boundary before a Code agent prompt", () => {
  const prompt = "--help";
  expect(codeAgentPromptArgs(prompt)).toEqual(["--", prompt]);
});
