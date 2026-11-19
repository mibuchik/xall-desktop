import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGitDiffByFile, resolveSafeRepoPath } from "../electron/codeRunner";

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
});
