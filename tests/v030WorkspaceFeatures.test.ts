import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AutomationScheduler } from "../electron/automations";
import { CheckpointManager } from "../electron/checkpoints";
import { inspectWorkspaceGit, isSafeGitBranchRef, parseCodeRunJsonLine } from "../electron/codeRunner";
import { syncLocalGatewayToXallConfig } from "../electron/providerSecrets";
import {
  formatHomeFullAutoApprovalDetail,
  isHomeDir,
  isSensitiveHomePath,
  resolvePermissionPlan,
} from "../electron/permissionPolicy";
import { DesktopStore } from "../electron/store";
import {
  generateInitialAgentsMd,
  readWorkspaceInstructions,
  saveWorkspaceInstructions,
} from "../electron/workspaceMemory";
import {
  computeCodeSessionContextUsage,
  computeThreadContextUsage,
  formatCompactTokens,
  getModelContextLimit,
} from "../src/lib/contextBudget";
import { buildReviewFixPrompt, parseUnifiedDiffLines } from "../src/lib/diffReview";
import { getSlashSuggestions } from "../src/lib/slashCommands";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function runGitSync(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf-8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "XaLL Test",
      GIT_AUTHOR_EMAIL: "test@xall.local",
      GIT_COMMITTER_NAME: "XaLL Test",
      GIT_COMMITTER_EMAIL: "test@xall.local",
    },
  }).trim();
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop()!;
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
});

describe("v0.3.0 Workspace Memory (AGENTS.md + /init)", () => {
  it("generates an accurate AGENTS.md draft from repository manifests and saves repo + global files", () => {
    const repoDir = makeTempDir("xall-agents-repo-");
    const globalFile = path.join(makeTempDir("xall-agents-global-"), "AGENTS.md");

    fs.mkdirSync(path.join(repoDir, "src"), { recursive: true });
    fs.mkdirSync(path.join(repoDir, "tests"), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, "package.json"),
      JSON.stringify({
        name: "sample-xall-app",
        description: "Sample local TypeScript service.",
        scripts: {
          build: "vite build",
          typecheck: "tsc --noEmit",
          test: "vitest run",
        },
        devDependencies: {
          typescript: "^5.8.0",
          react: "^19.0.0",
          vitest: "^3.0.0",
        },
      }),
    );
    fs.writeFileSync(path.join(repoDir, "bun.lock"), "");

    const draft = generateInitialAgentsMd(repoDir);
    expect(draft).toContain("# AGENTS.md — sample-xall-app");
    expect(draft).toContain("TypeScript");
    expect(draft).toContain("bun run typecheck");
    expect(draft).toContain("bun run test");
    expect(draft).toContain("- `src/`");

    const savedRepo = saveWorkspaceInstructions(repoDir, draft, "repo", globalFile);
    expect(savedRepo.repoExists).toBe(true);
    expect(savedRepo.globalExists).toBe(false);
    expect(savedRepo.combined).toContain("sample-xall-app");

    const savedGlobal = saveWorkspaceInstructions(repoDir, "Global rule: always run tests.", "global", globalFile);
    expect(savedGlobal.globalExists).toBe(true);
    expect(savedGlobal.combined).toContain("Global rule: always run tests.");
    expect(savedGlobal.combined).toContain("sample-xall-app");

    const reloaded = readWorkspaceInstructions(repoDir, globalFile);
    expect(reloaded.repoContent).toBe(draft);
    expect(reloaded.globalContent).toBe("Global rule: always run tests.");
  });

  it("rejects oversized AGENTS.md payloads above 64 KB", () => {
    const repoDir = makeTempDir("xall-agents-big-");
    const oversized = "x".repeat(70 * 1024);
    expect(() => saveWorkspaceInstructions(repoDir, oversized, "repo")).toThrow(/exceeds maximum size/i);
  });
});

describe("v0.3.0 Permission Policy & Home Directory Protection", () => {
  it("enforces read-only mode with plan CLI agent and blocks shell/checkpoints", () => {
    const plan = resolvePermissionPlan({
      mode: "read-only",
      dir: "/tmp/demo-project",
      isGitRepo: true,
      requestedWorktree: true,
    });
    expect(plan.cliAgent).toBe("plan");
    expect(plan.allowShell).toBe(false);
    expect(plan.allowCheckpoints).toBe(false);
    expect(plan.effectiveWorktree).toBe(false);
    expect(plan.promptGuard).toContain("READ-ONLY");
  });

  it("auto-enables worktree in regular Git repos for full-auto without home warning", () => {
    const plan = resolvePermissionPlan({
      mode: "full-auto",
      dir: "/tmp/demo-project",
      isGitRepo: true,
    });
    expect(plan.cliAgent).toBeUndefined();
    expect(plan.allowShell).toBe(true);
    expect(plan.allowCheckpoints).toBe(true);
    expect(plan.effectiveWorktree).toBe(true);
    expect(plan.requiresHomeFullAutoApproval).toBe(false);
  });

  it("requires explicit approval, disables worktree if non-Git, and protects sensitive dotfiles in ~", () => {
    const fakeHome = "/home/tester";
    expect(isHomeDir(fakeHome, fakeHome)).toBe(true);
    expect(isHomeDir("/home/tester/projects/app", fakeHome)).toBe(false);

    const plan = resolvePermissionPlan({
      mode: "full-auto",
      dir: fakeHome,
      isGitRepo: false,
      requestedWorktree: true,
      homeOverride: fakeHome,
    });
    expect(plan.isHomeWorkspace).toBe(true);
    expect(plan.requiresHomeFullAutoApproval).toBe(true);
    expect(plan.effectiveWorktree).toBe(false);
    expect(plan.promptGuard).toContain("SENSITIVE PATHS LOCKED");
    expect(formatHomeFullAutoApprovalDetail(fakeHome)).toContain("~/.ssh");

    expect(isSensitiveHomePath(fakeHome, ".ssh/id_ed25519", fakeHome)).toBe(true);
    expect(isSensitiveHomePath(fakeHome, ".gnupg/secring.gpg", fakeHome)).toBe(true);
    expect(isSensitiveHomePath(fakeHome, ".config/xall-api/personal.key", fakeHome)).toBe(true);
    expect(isSensitiveHomePath(fakeHome, ".npmrc", fakeHome)).toBe(true);
    expect(isSensitiveHomePath(fakeHome, ".cache/huggingface/token", fakeHome)).toBe(true);
    expect(isSensitiveHomePath(fakeHome, ".local/share/xall-desktop/state.json", fakeHome)).toBe(true);
    expect(isSensitiveHomePath(fakeHome, "projects/my-app/index.ts", fakeHome)).toBe(false);
    expect(isSensitiveHomePath("/home/tester/projects/my-app", ".env", fakeHome)).toBe(false);
  });
});

describe("v0.3.0 Checkpoints & /undo Rollback", () => {
  it("captures and accurately rolls back tracked, dirty, deleted, and newly created files in a Git repo", async () => {
    const repoDir = makeTempDir("xall-ckpt-git-");
    runGitSync(repoDir, ["init", "-b", "main"]);
    fs.writeFileSync(path.join(repoDir, "clean.txt"), "initial-clean\n");
    fs.writeFileSync(path.join(repoDir, "dirty.txt"), "committed-dirty\n");
    fs.writeFileSync(path.join(repoDir, "to-delete.txt"), "keep-me\n");
    runGitSync(repoDir, ["add", "."]);
    runGitSync(repoDir, ["commit", "-m", "init"]);

    // Pre-run working tree state: dirty.txt has uncommitted changes, existing-untracked.txt exists
    fs.writeFileSync(path.join(repoDir, "dirty.txt"), "pre-run-uncommitted\n");
    fs.writeFileSync(path.join(repoDir, "existing-untracked.txt"), "user-draft\n");

    const manager = new CheckpointManager();
    const ckpt = await manager.captureBeforeRun({
      dir: repoDir,
      runId: "run_1",
      prompt: "Refactor files",
    });
    expect(ckpt).not.toBeNull();
    expect(ckpt?.mode).toBe("git");

    // Simulate agent run mutating everything
    fs.writeFileSync(path.join(repoDir, "clean.txt"), "agent-corrupted\n");
    fs.writeFileSync(path.join(repoDir, "dirty.txt"), "agent-overwrote-dirty\n");
    fs.unlinkSync(path.join(repoDir, "to-delete.txt"));
    fs.writeFileSync(path.join(repoDir, "agent-created.txt"), "temp-garbage\n");

    const res = await manager.rollback(repoDir, ckpt!.id);
    expect(res.ok).toBe(true);
    expect(fs.readFileSync(path.join(repoDir, "clean.txt"), "utf-8")).toBe("initial-clean\n");
    expect(fs.readFileSync(path.join(repoDir, "dirty.txt"), "utf-8")).toBe("pre-run-uncommitted\n");
    expect(fs.readFileSync(path.join(repoDir, "to-delete.txt"), "utf-8")).toBe("keep-me\n");
    expect(fs.readFileSync(path.join(repoDir, "existing-untracked.txt"), "utf-8")).toBe("user-draft\n");
    expect(fs.existsSync(path.join(repoDir, "agent-created.txt"))).toBe(false);
  });

  it("refuses silent rollback if Git HEAD moved with new commits after checkpoint", async () => {
    const repoDir = makeTempDir("xall-ckpt-head-");
    runGitSync(repoDir, ["init", "-b", "main"]);
    fs.writeFileSync(path.join(repoDir, "a.txt"), "v1\n");
    runGitSync(repoDir, ["add", "."]);
    runGitSync(repoDir, ["commit", "-m", "v1"]);

    const manager = new CheckpointManager();
    const ckpt = await manager.captureBeforeRun({ dir: repoDir, runId: "run_2", prompt: "Commit changes" });

    fs.writeFileSync(path.join(repoDir, "a.txt"), "v2\n");
    runGitSync(repoDir, ["add", "a.txt"]);
    runGitSync(repoDir, ["commit", "-m", "v2"]);

    const res = await manager.rollback(repoDir, ckpt!.id);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/HEAD moved/i);
  });

  it("captures and rolls back files in a non-Git workspace directory", async () => {
    const dir = makeTempDir("xall-ckpt-nogit-");
    fs.writeFileSync(path.join(dir, "app.ts"), "export const v = 1;\n");
    fs.writeFileSync(path.join(dir, "remove.ts"), "keep\n");

    const manager = new CheckpointManager();
    const ckpt = await manager.captureBeforeRun({ dir, runId: "run_3", prompt: "Edit non-git folder" });
    expect(ckpt?.mode).toBe("snapshot");

    fs.writeFileSync(path.join(dir, "app.ts"), "export const v = 999;\n");
    fs.unlinkSync(path.join(dir, "remove.ts"));
    fs.writeFileSync(path.join(dir, "extra.ts"), "unexpected\n");

    const res = await manager.rollback(dir, ckpt!.id);
    expect(res.ok).toBe(true);
    expect(fs.readFileSync(path.join(dir, "app.ts"), "utf-8")).toBe("export const v = 1;\n");
    expect(fs.readFileSync(path.join(dir, "remove.ts"), "utf-8")).toBe("keep\n");
    expect(fs.existsSync(path.join(dir, "extra.ts"))).toBe(false);
  });
});

describe("v0.3.0 Real /compact, Context Budget & Base-Branch Diff + Inline Comments", () => {
  it("computes context limits, formats tokens, and compacts chat history in DesktopStore", () => {
    expect(getModelContextLimit("xallbi-ion")).toBe(1_048_576);
    expect(getModelContextLimit("xallbi-com")).toBe(524_288);
    expect(getModelContextLimit("xallmi-lem")).toBe(524_288);
    expect(getModelContextLimit("xallmi-hom")).toBe(262_144);
    expect(formatCompactTokens(524_288)).toBe("512K");
    expect(formatCompactTokens(1_048_576)).toBe("1M");

    const storePath = path.join(makeTempDir("xall-store-"), "state.json");
    const store = new DesktopStore(storePath);
    const thread = store.createThread({ model: "xallmi-hom" });
    for (let i = 0; i < 6; i++) {
      store.appendMessage(thread.id, {
        id: `m_u_${i}`,
        role: "user",
        content: `Detailed user message #${i} `.repeat(40),
        createdAt: Date.now() + i * 2,
      });
      store.appendMessage(thread.id, {
        id: `m_a_${i}`,
        role: "assistant",
        content: `Detailed assistant answer #${i} `.repeat(50),
        createdAt: Date.now() + i * 2 + 1,
      });
    }

    const beforeMessages = store.getThread(thread.id)!.messages;
    const beforeUsage = computeThreadContextUsage(beforeMessages, "xallmi-hom");
    expect(beforeUsage.usedTokens).toBeGreaterThan(500);

    const compacted = store.compactThread(thread.id, "### Compacted Summary\n- Key decisions preserved.", 4);
    expect(compacted.thread).not.toBeNull();
    expect(compacted.compactedCount).toBe(8);
    expect(compacted.thread!.messages.length).toBe(5);
    expect(compacted.thread!.messages[0].isCompactSummary).toBe(true);
    expect(compacted.afterTokens).toBeLessThan(compacted.beforeTokens);

    const codeUsage = computeCodeSessionContextUsage([], "xall-turbo/xallbi-ion:latest");
    expect(codeUsage.limitTokens).toBe(1_048_576);
    expect(codeUsage.pct).toBe(0);
  });

  it("validates base branch refs against flag injection and inspects base-branch diffs", async () => {
    expect(isSafeGitBranchRef("main")).toBe(true);
    expect(isSafeGitBranchRef("release/v0.3.0")).toBe(true);
    expect(isSafeGitBranchRef("--upload-pack=sh")).toBe(false);
    expect(isSafeGitBranchRef("main..HEAD")).toBe(false);
    expect(isSafeGitBranchRef("main@{1}")).toBe(false);
    expect(isSafeGitBranchRef("refs/heads/main.lock")).toBe(false);

    const repoDir = makeTempDir("xall-base-diff-");
    runGitSync(repoDir, ["init", "-b", "main"]);
    fs.writeFileSync(path.join(repoDir, "math.ts"), "export const a = 1;\n");
    runGitSync(repoDir, ["add", "."]);
    runGitSync(repoDir, ["commit", "-m", "base"]);

    runGitSync(repoDir, ["checkout", "-b", "feature/v030"]);
    fs.writeFileSync(path.join(repoDir, "math.ts"), "export const a = 1;\nexport const b = 2;\n");
    runGitSync(repoDir, ["add", "math.ts"]);
    runGitSync(repoDir, ["commit", "-m", "add b"]);

    const state = await inspectWorkspaceGit(repoDir, undefined, "main");
    expect(state.isGitRepo).toBe(true);
    expect(state.diffBase).toBe("main");
    expect(state.baseBranches).toContain("main");
    expect(state.files.length).toBe(1);
    expect(state.files[0].path).toBe("math.ts");
    expect(state.totalAdded).toBe(1);

    const parsed = parseUnifiedDiffLines(state.diff);
    const addedLine = parsed.find((l) => l.kind === "add");
    expect(addedLine?.filePath).toBe("math.ts");
    expect(addedLine?.newLine).toBe(2);
    expect(addedLine?.commentable).toBe(true);

    const batch = buildReviewFixPrompt(
      [
        {
          id: "c1",
          filePath: "math.ts",
          lineNumber: 2,
          side: "new",
          codeLine: "export const b = 2;",
          comment: "Add explicit number type annotation.",
          createdAt: Date.now(),
        },
      ],
      "en",
    );
    expect(batch.files).toEqual(["math.ts"]);
    expect(batch.prompt).toContain("math.ts:2");
    expect(batch.prompt).toContain("Add explicit number type annotation.");
  });
});

describe("v0.3.0 Local Automations & Slash Commands", () => {
  it("persists automations, triggers due rules, records logs, and shuts down cleanly", async () => {
    const storePath = path.join(makeTempDir("xall-auto-store-"), "state.json");
    const store = new DesktopStore(storePath);
    const rule = store.upsertAutomation({
      name: "Test Check",
      workspaceDir: "/tmp/demo",
      kind: "shell",
      prompt: "bun run test",
      intervalMinutes: 15,
      permissionMode: "workspace-write",
      enabled: true,
    });
    expect(store.listAutomations("/tmp/demo").length).toBe(1);

    let executedCount = 0;
    const scheduler = new AutomationScheduler({
      store,
      executor: async () => {
        executedCount += 1;
        return { ok: true, exitCode: 0, output: "All tests passed." };
      },
    });

    // Trigger with a future timestamp past nextRunAt
    const fired = await scheduler.triggerDue(Date.now() + 20 * 60_000);
    expect(fired).toBe(1);

    // Wait briefly for async executor promise to record run log
    await new Promise((r) => setTimeout(r, 40));
    scheduler.shutdown();

    expect(executedCount).toBe(1);
    const updated = store.getAutomation(rule.id)!;
    expect(updated.lastStatus).toBe("done");
    expect(updated.runs.length).toBe(1);
    expect(updated.runs[0].output).toContain("All tests passed.");

    // Verify slash commands include all v0.3.0 commands
    const codeSuggestions = getSlashSuggestions({ input: "/", scope: "code", language: "en", skills: [] });
    const names = codeSuggestions.map((s) => s.displayCommand);
    expect(names).toContain("/init");
    expect(names).toContain("/permissions");
    expect(names).toContain("/undo");
    expect(names).toContain("/status");
    expect(names).toContain("/automations");
    expect(names).toContain("/compact");
  });

  it("parses CLI retry JSON events visibly and syncs xall-turbo to unified xall-api gateway", () => {
    const retryLine = JSON.stringify({
      type: "retry",
      attempt: 2,
      error: { status: 500, message: "model name=xallbi-com failed to load" },
    });
    const events = parseCodeRunJsonLine(retryLine, "run_test");
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("stderr");
    expect(events[0].chunk).toContain("[retry #2]");
    expect(events[0].chunk).toContain("HTTP 500");
    expect(events[0].chunk).toContain("xallbi-com");

    const cfgDir = makeTempDir("xall-cli-cfg-");
    const cfgPath = path.join(cfgDir, "xall.json");
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        providers: {
          "xall-turbo": {
            settings: { baseURL: "http://127.0.0.1:11435/v1" },
            models: {
              "xallmi-lem:latest": { limit: { context: 32768, output: 8192 } },
              "xallbi-ion:latest": {
                settings: { baseURL: "http://127.0.0.1:11436/v1" },
                limit: { context: 16384, output: 8192 },
              },
            },
          },
        },
      }),
    );

    const changed = syncLocalGatewayToXallConfig(
      "http://127.0.0.1:8787",
      "/home/tester/.config/xall-api/personal.key",
      cfgPath,
    );
    expect(changed).toBe(true);
    const updated = JSON.parse(fs.readFileSync(cfgPath, "utf-8")) as {
      providers: {
        "xall-turbo": {
          settings: { baseURL: string; apiKey: string };
          models: Record<string, { limit: { context: number; output: number } }>;
        };
      };
    };
    expect(updated.providers["xall-turbo"].settings.baseURL).toBe("http://127.0.0.1:8787/v1");
    expect(updated.providers["xall-turbo"].settings.apiKey).toBe("{file:/home/tester/.config/xall-api/personal.key}");
    expect(updated.providers["xall-turbo"].models["xallmi-lem:latest"].limit.context).toBe(524288);
    expect(updated.providers["xall-turbo"].models["xallbi-ion:latest"].limit.context).toBe(1048576);
    expect(
      (updated.providers["xall-turbo"].models["xallbi-ion:latest"] as { settings?: { baseURL?: string } }).settings?.baseURL,
    ).toBeUndefined();

    // Idempotent second call makes no unnecessary rewrite
    expect(
      syncLocalGatewayToXallConfig(
        "http://127.0.0.1:8787",
        "/home/tester/.config/xall-api/personal.key",
        cfgPath,
      ),
    ).toBe(false);
  });
});
