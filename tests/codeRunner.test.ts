import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CodeAgentRunner,
  ShellTaskRunner,
  WorkspaceSnapshotTracker,
  buildUnifiedDiff,
  discardWorkspaceFile,
  initWorkspaceGit,
  inspectWorkspaceGit,
  isBroadRootDir,
  listInstalledSkills,
  listRepoMarkdownArtifacts,
  normalizeCodeModelSpec,
  parseCodeRunJsonLine,
  parseGitDiffByFile,
  parseSkillFrontmatter,
  readSkillContent,
  resolveSafeRepoPath,
  stripAnsiOutput,
} from "../electron/codeRunner";

const tmpDirs: string[] = [];

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe("codeRunner git diff parser and path guard", () => {
  it("parses per-file diffs and computes exact +/- line counts", () => {
    const statusLines = ["M  src/a.ts", "A  src/b.ts", "?? notes.txt"];
    const rawDiff = [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -1,2 +1,3 @@",
      "-const x = 1;",
      "+const x = 2;",
      "+const y = 3;",
      "diff --git a/src/b.ts b/src/b.ts",
      "--- /dev/null",
      "+++ b/src/b.ts",
      "@@ -0,0 +1,2 @@",
      "+export const ok = true;",
      "+export const v = 2;",
    ].join("\n");

    const parsed = parseGitDiffByFile(statusLines, rawDiff);
    expect(parsed.files).toHaveLength(3);
    expect(parsed.totalAdded).toBe(4);
    expect(parsed.totalRemoved).toBe(1);

    expect(parsed.files[0]).toMatchObject({ path: "src/a.ts", status: "M", added: 2, removed: 1 });
    expect(parsed.files[1]).toMatchObject({ path: "src/b.ts", status: "A", added: 2, removed: 0 });
    expect(parsed.files[2]).toMatchObject({ path: "notes.txt", status: "??", added: 0, removed: 0, diff: "" });
  });

  it("blocks path traversal and leading-dash flags in resolveSafeRepoPath", () => {
    const root = "/tmp/demo-repo";
    expect(resolveSafeRepoPath(root, "src/index.ts")).toBe(path.join(root, "src/index.ts"));
    expect(resolveSafeRepoPath(root, "../etc/passwd")).toBeNull();
    expect(resolveSafeRepoPath(root, "/etc/passwd")).toBeNull();
    expect(resolveSafeRepoPath(root, "--force")).toBeNull();
    expect(resolveSafeRepoPath(root, "")).toBeNull();
  });

  it("lists markdown artifacts from repo root and docs while ignoring node_modules", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-art-scan-"));
    tmpDirs.push(dir);
    fs.writeFileSync(path.join(dir, "README.md"), "# Demo", "utf-8");
    fs.mkdirSync(path.join(dir, "docs"), { recursive: true });
    fs.writeFileSync(path.join(dir, "docs", "xall_overview_plan.md"), "# Plan", "utf-8");
    fs.mkdirSync(path.join(dir, "node_modules", "pkg"), { recursive: true });
    fs.writeFileSync(path.join(dir, "node_modules", "pkg", "README.md"), "ignore", "utf-8");

    const found = listRepoMarkdownArtifacts(dir);
    expect(found.map((f) => f.relPath).sort()).toEqual(["README.md", "docs/xall_overview_plan.md"]);
    expect(found.find((f) => f.relPath === "docs/xall_overview_plan.md")?.title).toBe("Xall Overview Plan");
  });

  it("streams stdout and exit code from ShellTaskRunner", async () => {
    const runner = new ShellTaskRunner();
    const chunks: string[] = [];
    const exitCode = await new Promise<number>((resolve) => {
      runner.startCommand({
        taskId: "t1",
        dir: os.tmpdir(),
        command: "printf 'hello-xall-terminal'",
        onEvent: (ev) => {
          if (ev.type === "stdout" && ev.chunk) chunks.push(ev.chunk);
          if (ev.type === "exit") resolve(ev.exitCode ?? -1);
        },
      });
    });
    expect(exitCode).toBe(0);
    expect(chunks.join("")).toBe("hello-xall-terminal");
  });

  it("parses YAML skill frontmatter and scans global + repo skills safely", () => {
    const parsed = parseSkillFrontmatter(
      "---\nname: skill-router\ndescription: >-\n  First line\n  second line.\n---\n# Body\n",
      "fallback",
    );
    expect(parsed).toEqual({ name: "skill-router", description: "First line second line." });

    const globalDir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-skills-global-"));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-skills-repo-"));
    tmpDirs.push(globalDir, repoDir);

    fs.mkdirSync(path.join(globalDir, "alpha-skill"), { recursive: true });
    fs.writeFileSync(
      path.join(globalDir, "alpha-skill", "SKILL.md"),
      "---\nname: alpha-skill\ndescription: Global alpha\n---\nGlobal body",
      "utf-8",
    );
    fs.mkdirSync(path.join(repoDir, ".agents", "skills", "alpha-skill"), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, ".agents", "skills", "alpha-skill", "SKILL.md"),
      "---\nname: alpha-skill\ndescription: Repo override\n---\nRepo body",
      "utf-8",
    );

    const skills = listInstalledSkills(repoDir, globalDir);
    expect(skills).toHaveLength(1);
    expect(skills[0]).toMatchObject({ id: "alpha-skill", description: "Repo override", source: "repo" });

    const loaded = readSkillContent("alpha-skill", repoDir, globalDir);
    expect(loaded?.content).toContain("Repo body");
    expect(readSkillContent("../../etc/passwd", repoDir, globalDir)).toBeNull();
  });

  it("computes unified diffs, tracks non-git folder changes, discards, and resets baseline", async () => {
    const u = buildUnifiedDiff("app.ts", "const a = 1;\nconst b = 2;\n", "const a = 1;\nconst b = 3;\nconst c = 4;\n");
    expect(u.added).toBe(2);
    expect(u.removed).toBe(1);
    expect(u.diff).toContain("@@");
    expect(u.diff).toContain("-const b = 2;");
    expect(u.diff).toContain("+const b = 3;");
    expect(u.diff).toContain("+const c = 4;");

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-nongit-"));
    tmpDirs.push(dir);
    fs.writeFileSync(path.join(dir, "main.py"), "x = 1\ny = 2\n", "utf-8");

    const tracker = new WorkspaceSnapshotTracker();
    const initial = await inspectWorkspaceGit(dir, tracker);
    expect(initial.isGitRepo).toBe(false);
    expect(initial.mode).toBe("snapshot");
    expect(initial.files).toHaveLength(0);
    expect(initial.canInitGit).toBe(true);

    // Modify existing file & create a brand new file
    fs.writeFileSync(path.join(dir, "main.py"), "x = 1\ny = 99\n", "utf-8");
    fs.writeFileSync(path.join(dir, "new_helper.py"), "def hi():\n    return 42\n", "utf-8");

    const changed = await inspectWorkspaceGit(dir, tracker);
    expect(changed.files.map((f) => `${f.status}:${f.path}`)).toEqual([
      "M:main.py",
      "A:new_helper.py",
    ]);
    expect(changed.totalAdded).toBe(3);
    expect(changed.totalRemoved).toBe(1);

    // Discard restores main.py and removes newly added new_helper.py
    expect((await discardWorkspaceFile(dir, "main.py", tracker)).ok).toBe(true);
    expect(fs.readFileSync(path.join(dir, "main.py"), "utf-8")).toBe("x = 1\ny = 2\n");
    expect((await discardWorkspaceFile(dir, "new_helper.py", tracker)).ok).toBe(true);
    expect(fs.existsSync(path.join(dir, "new_helper.py"))).toBe(false);

    // Edit again and accept baseline
    fs.writeFileSync(path.join(dir, "main.py"), "x = 777\n", "utf-8");
    tracker.resetBaseline(dir);
    const afterReset = await inspectWorkspaceGit(dir, tracker);
    expect(afterReset.files).toHaveLength(0);
  });

  it("guards home/root directories against git init and supports unborn git repos with untracked diffs", async () => {
    expect(isBroadRootDir(os.homedir())).toBe(true);
    expect(isBroadRootDir("/")).toBe(true);
    const homeInit = await initWorkspaceGit(os.homedir());
    expect(homeInit.ok).toBe(false);

    // Fresh git init (0 commits / unborn HEAD) + untracked text file gets real +line diff
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-unborn-git-"));
    tmpDirs.push(dir);
    const tracker = new WorkspaceSnapshotTracker();
    expect((await initWorkspaceGit(dir, tracker)).ok).toBe(true);
    fs.writeFileSync(path.join(dir, "hello.ts"), "export const v = 1;\nexport const w = 2;\n", "utf-8");

    const state = await inspectWorkspaceGit(dir, tracker);
    expect(state.isGitRepo).toBe(true);
    expect(state.mode).toBe("git");
    expect(state.files).toHaveLength(1);
    expect(state.files[0]).toMatchObject({ path: "hello.ts", status: "??", added: 2, removed: 0 });
    expect(state.files[0].diff).toContain("+export const v = 1;");
  });

  it("normalizes local xall-turbo/ollama model specs with :latest and strips ANSI VT sequences", () => {
    expect(normalizeCodeModelSpec("xall-turbo/xallmi-lem")).toBe("xall-turbo/xallmi-lem:latest");
    expect(normalizeCodeModelSpec("xall-turbo/xallmi-lem:latest")).toBe("xall-turbo/xallmi-lem:latest");
    expect(normalizeCodeModelSpec("xall-turbo/xallbi-ion")).toBe("xall-turbo/xallbi-ion:latest");
    expect(normalizeCodeModelSpec("xall/xallmi-lem")).toBe("xall-turbo/xallmi-lem:latest");
    expect(normalizeCodeModelSpec("xall/xallbi-ion")).toBe("xall-turbo/xallbi-ion:latest");
    expect(normalizeCodeModelSpec("ollama/xallmi-lem#high")).toBe("ollama/xallmi-lem:latest#high");
    expect(normalizeCodeModelSpec("")).toBe("xall-turbo/xallmi-lem:latest");
    expect(normalizeCodeModelSpec("openai/gpt-5")).toBe("openai/gpt-5");

    expect(stripAnsiOutput("\u001b[91m\u001b[1mError: \u001b[0mModel unavailable")).toBe(
      "Error: Model unavailable",
    );
    expect(stripAnsiOutput("\u001b[0m\n> build · xallmi-lem:latest\nOK")).toBe(
      "\n> build · xallmi-lem:latest\nOK",
    );
  });

  it("parses xall run --format json NDJSON lines into reasoning, tool, answer, error, and stdout fallback", () => {
    const rEv = parseCodeRunJsonLine(
      JSON.stringify({
        type: "reasoning",
        part: { text: "Checking package.json first.\n", time: { start: 1000, end: 1850 } },
      }),
      "run_1",
    );
    expect(rEv).toEqual([
      { runId: "run_1", type: "reasoning", chunk: "Checking package.json first.", thinkingMs: 850 },
    ]);

    const tEv = parseCodeRunJsonLine(
      JSON.stringify({
        type: "tool_use",
        part: {
          id: "call_1",
          tool: "read",
          state: {
            status: "completed",
            input: { path: "package.json" },
            output: "name: xall-desktop",
            title: "read",
            time: { start: 2000, end: 2040 },
          },
        },
      }),
      "run_1",
    );
    expect(tEv).toHaveLength(1);
    expect(tEv[0]).toMatchObject({
      runId: "run_1",
      type: "tool",
      chunk: "[read] package.json\n",
      toolStep: {
        id: "call_1",
        tool: "read",
        status: "completed",
        durationMs: 40,
      },
    });

    const aEv = parseCodeRunJsonLine(
      JSON.stringify({ type: "text", part: { text: "Привет! Чем займёмся?" } }),
      "run_1",
    );
    expect(aEv).toEqual([{ runId: "run_1", type: "answer", chunk: "Привет! Чем займёмся?" }]);

    const eEv = parseCodeRunJsonLine(
      JSON.stringify({ type: "error", error: { message: "Model unavailable" } }),
      "run_1",
    );
    expect(eEv).toEqual([{ runId: "run_1", type: "error", chunk: "Model unavailable" }]);

    expect(parseCodeRunJsonLine(JSON.stringify({ type: "step_start" }), "run_1")).toEqual([]);
    expect(
      parseCodeRunJsonLine(JSON.stringify({ type: "step_start", sessionID: "ses_abc123" }), "run_1"),
    ).toEqual([{ runId: "run_1", type: "session", sessionId: "ses_abc123" }]);
    expect(parseCodeRunJsonLine(JSON.stringify({ type: "step_finish" }), "run_1")).toEqual([]);
    expect(parseCodeRunJsonLine("\u001b[0mplain fallback line", "run_1")).toEqual([
      { runId: "run_1", type: "stdout", chunk: "plain fallback line\n" },
    ]);
  });

  it("promotes final reasoning chunk to answer when CLI exits 0 without text or tool events", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-runner-promo-"));
    tmpDirs.push(dir);
    const fakeBin = path.join(dir, "fake-xall.sh");
    fs.writeFileSync(
      fakeBin,
      [
        "#!/usr/bin/env bash",
        'echo \'{"type":"step_start","sessionID":"ses_promo1"}\'',
        'echo \'{"type":"reasoning","part":{"text":"Привет! Готов помочь с кодом.\\n"}}\'',
        'echo \'{"type":"step_finish"}\'',
      ].join("\n"),
      { mode: 0o755 },
    );

    const prevBin = process.env.XALL_BIN;
    process.env.XALL_BIN = fakeBin;
    try {
      const runner = new CodeAgentRunner();
      const events: Array<{ type: string; chunk?: string; exitCode?: number }> = [];
      await new Promise<void>((resolve) => {
        runner.startRun({
          runId: "run_promo",
          dir,
          prompt: "привет",
          modelSpec: "xallbi-nam",
          effort: "advanced",
          megaThink: false,
          onEvent: (ev) => {
            events.push({ type: ev.type, chunk: ev.chunk, exitCode: ev.exitCode });
            if (ev.type === "exit") resolve();
          },
        });
      });

      const answerIdx = events.findIndex((e) => e.type === "answer");
      const exitIdx = events.findIndex((e) => e.type === "exit");
      expect(answerIdx).toBeGreaterThan(-1);
      expect(answerIdx).toBeLessThan(exitIdx);
      expect(events[answerIdx].chunk).toBe("Привет! Готов помочь с кодом.");
      expect(events[exitIdx].exitCode).toBe(0);
    } finally {
      if (prevBin === undefined) delete process.env.XALL_BIN;
      else process.env.XALL_BIN = prevBin;
    }
  });

  it("never leaks internal chain-of-thought monologue into answer when CLI stops mid-thought", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-runner-cot-"));
    tmpDirs.push(dir);
    const fakeBin = path.join(dir, "fake-xall-cot.sh");
    fs.writeFileSync(
      fakeBin,
      [
        "#!/usr/bin/env bash",
        `printf '%s\\n' '{"type":"step_start","sessionID":"ses_cot"}'`,
        `printf '%s\\n' '{"type":"reasoning","part":{"text":"The user wants me to inspect the router. Let me think step by step about the network."}}'`,
        `printf '%s\\n' '{"type":"step_finish"}'`,
      ].join("\n"),
      { mode: 0o755 },
    );

    const prevBin = process.env.XALL_BIN;
    process.env.XALL_BIN = fakeBin;
    try {
      const runner = new CodeAgentRunner();
      const events: Array<{ type: string; chunk?: string }> = [];
      await new Promise<void>((resolve) => {
        runner.startRun({
          runId: "run_cot_block",
          dir,
          prompt: "test",
          modelSpec: "xallbi-nam",
          effort: "over_ultra",
          megaThink: true,
          onEvent: (ev) => {
            events.push({ type: ev.type, chunk: ev.chunk });
            if (ev.type === "exit") resolve();
          },
        });
      });
      expect(events.some((e) => e.type === "reasoning")).toBe(true);
      expect(events.some((e) => e.type === "answer")).toBe(false);
    } finally {
      if (prevBin === undefined) delete process.env.XALL_BIN;
      else process.env.XALL_BIN = prevBin;
    }
  });
});
