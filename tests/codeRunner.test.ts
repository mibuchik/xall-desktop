import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ShellTaskRunner,
  listRepoMarkdownArtifacts,
  parseGitDiffByFile,
  resolveSafeRepoPath,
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
});
