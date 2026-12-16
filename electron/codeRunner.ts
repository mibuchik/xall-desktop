import { randomUUID } from "node:crypto";
import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify, stripVTControlCharacters } from "node:util";
import type {
  CodeFileDiff,
  CodeFileNode,
  CodeGitState,
  CodeRunEvent,
  CodeRunToolStep,
  EffortLevel,
  ShellTaskEvent,
  SkillEntry,
  WorkspaceArtifactEntry,
} from "../src/lib/types";

import { resolveInstallBaseDir } from "./skillStore";
import { canonicalWorkspace, containedPath, lstatIfPresent, openContainedFile, relativeWithin } from "./workspacePolicy";

const execFileAsync = promisify(execFile);

const IS_WIN = process.platform === "win32";
const NULL_DEVICE = IS_WIN ? "NUL" : "/dev/null";

const GIT_SETTINGS = [
  "core.fsmonitor=false", `core.hooksPath=${NULL_DEVICE}`, "core.sshCommand=false",
  "protocol.ext.allow=never", "credential.helper=", "core.pager=cat",
  "protocol.allow=never", "submodule.recurse=false", "core.untrackedCache=false", `core.attributesFile=${NULL_DEVICE}`,
];

export function hardenedGitArgs(args: string[], settings: string[] = []): string[] {
  return ["--no-pager", "--no-optional-locks", ...[...GIT_SETTINGS, ...settings].flatMap((value) => ["-c", value]), ...args];
}

function runGit(
  dir: string,
  args: string[],
  options: { timeout?: number; maxBuffer?: number } = {},
  settings: string[] = [],
) {
  const root = path.resolve(dir);
  if (canonicalWorkspace(root) !== root) throw new Error("Workspace root changed");
  const gitEnv: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    LC_ALL: "C",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: NULL_DEVICE,
    GIT_ATTR_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_LITERAL_PATHSPECS: "1",
  };
  if (IS_WIN) {
    for (const k of ["SYSTEMROOT", "WINDIR", "COMSPEC", "USERPROFILE", "PATHEXT", "TEMP", "TMP"]) {
      if (process.env[k] !== undefined) gitEnv[k] = process.env[k];
    }
  }
  return execFileAsync("git", hardenedGitArgs(args, settings), {
    cwd: root, timeout: 3000, ...options,
    env: gitEnv,
  });
}

export async function openWorkspaceGit(dir: string) {
  const root = path.resolve(dir);
  // Don't discover a parent repository or follow a gitfile outside the selected root.
  const gitDir = containedPath(root, ".git", { type: "directory" });
  if (lstatIfPresent(path.join(gitDir, "commondir"))) throw new Error("External Git metadata is not supported");
  containedPath(root, ".git/config", { type: "file", allowMissing: true });
  const gitArgs = ["--git-dir", gitDir, "--work-tree", root];
  const config = await runGit(root, [...gitArgs, "config", "--includes", "--null", "--name-only", "--list"]);
  const filters = new Set<string>();
  for (const key of config.stdout.split("\0")) {
    const match = /^(filter\..+)\.(?:clean|smudge|process|required)$/.exec(key);
    if (match) filters.add(match[1]);
  }
  const settings = [...filters].flatMap((key) => [`${key}.clean=`, `${key}.smudge=`, `${key}.process=`, `${key}.required=false`]);
  return (args: string[], options?: { timeout?: number; maxBuffer?: number }) =>
    runGit(root, [...gitArgs, ...args], options, settings);
}

export function codeAgentPromptArgs(prompt: string): ["--", string] {
  return ["--", prompt];
}

const CHILD_ENV = [
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "LC_CTYPE", "TERM", "TMPDIR", "TZ",
  "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME", "XDG_RUNTIME_DIR",
  "SSL_CERT_FILE", "SSL_CERT_DIR", "SYSTEMROOT", "WINDIR", "COMSPEC", "USERPROFILE",
  "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "PATHEXT", "HOMEDRIVE", "HOMEPATH",
];

export function codeAgentEnvironment(cwd: string, selected: Record<string, string> = {}, ambient = process.env): NodeJS.ProcessEnv {
  const baseline = Object.fromEntries(CHILD_ENV.filter((key) => ambient[key] !== undefined).map((key) => [key, ambient[key]]));
  return { ...baseline, ...selected, PWD: cwd, NO_COLOR: "1" };
}

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".venv",
  ".venv-train",
  ".venv-evalplus",
  ".venv-bigcode",
  ".venv-swebench",
  ".venv-terminalbench",
  "__pycache__",
  ".pytest_cache",
  ".ruff_cache",
  "dist",
  "dist-electron",
  "build",
  "target",
  ".turbo",
]);

export function readDirectoryTree(rootDir: string, maxDepth = 4): CodeFileNode[] {
  const walk = (dir: string, depth: number): CodeFileNode[] => {
    if (depth > maxDepth) return [];
    let entries: fs.Dirent[];
    try {
      const safeDir = containedPath(path.resolve(rootDir), dir, { type: "directory" });
      entries = fs.readdirSync(safeDir, { withFileTypes: true });
    } catch {
      return [];
    }
    const filtered = entries
      .filter((e) => (e.isFile() || e.isDirectory() || e.isSymbolicLink()) && !IGNORED_DIRS.has(e.name) && (!e.name.startsWith(".") || e.name === ".gitignore"))
      .sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 140);

    return filtered.map((entry) => {
      const full = path.join(dir, entry.name);
      const rel = path.relative(rootDir, full);
      if (entry.isDirectory()) {
        return {
          name: entry.name,
          path: full,
          relPath: rel,
          isDir: true,
          children: walk(full, depth + 1),
        };
      }
      return { name: entry.name, path: full, relPath: rel, isDir: false };
    });
  };
  return walk(rootDir, 0);
}

export function readSafeFile(rootDir: string, filePath: string, maxBytes = 256_000): { content: string; truncated: boolean } {
  const fd = openContainedFile(rootDir, filePath);
  try {
    const { size } = fs.fstatSync(fd);
    const buf = Buffer.alloc(Math.min(size, maxBytes));
    const read = fs.readSync(fd, buf, 0, buf.length, 0);
    return { content: buf.toString("utf-8", 0, read), truncated: size > maxBytes };
  } finally {
    fs.closeSync(fd);
  }
}

export function resolveSafeRepoPath(rootDir: string, relPath: string): string | null {
  if (typeof relPath !== "string" || !relPath || relPath.startsWith("-") || relPath.includes("\0") || path.isAbsolute(relPath)) return null;
  const root = path.resolve(rootDir);
  const resolved = path.resolve(root, relPath);
  try {
    const relative = relativeWithin(root, resolved);
    // Never edit or attach Git metadata through workspace actions.
    return relative && relative.split(path.sep)[0] !== ".git" ? resolved : null;
  } catch {
    return null;
  }
}

/**
 * Parses `git status --short` + unified `git diff` into structured per-file diffs with +/- counts.
 */
export function parseGitDiffByFile(
  statusLines: string[],
  rawDiff: string,
): { files: CodeFileDiff[]; totalAdded: number; totalRemoved: number } {
  const statusMap = new Map<string, string>();
  const orderedPaths: string[] = [];

  for (const raw of statusLines) {
    if (raw.length < 4) continue;
    const code = raw.slice(0, 2).trim() || "M";
    let filePath = raw.slice(3).trim();
    const renameIdx = filePath.indexOf(" -> ");
    if (renameIdx !== -1) {
      filePath = filePath.slice(renameIdx + 4).trim();
    }
    filePath = filePath.replace(/^"|"$/g, "");
    if (!filePath) continue;
    statusMap.set(filePath, code);
    if (!orderedPaths.includes(filePath)) orderedPaths.push(filePath);
  }

  const diffMap = new Map<string, { diff: string; added: number; removed: number }>();
  if (rawDiff.trim()) {
    const chunks = rawDiff.split(/^diff --git /m).filter(Boolean);
    for (const chunk of chunks) {
      const fullChunk = `diff --git ${chunk}`.trimEnd();
      const firstLine = fullChunk.split("\n", 1)[0] || "";
      const match = firstLine.match(/^diff --git a\/(.+?) b\/(.+)$/);
      const filePath = match ? match[2] : "";
      if (!filePath) continue;

      let added = 0;
      let removed = 0;
      for (const line of fullChunk.split("\n")) {
        if (line.startsWith("+") && !line.startsWith("+++")) added += 1;
        else if (line.startsWith("-") && !line.startsWith("---")) removed += 1;
      }

      const existing = diffMap.get(filePath);
      if (existing) {
        existing.diff += `\n\n${fullChunk}`;
        existing.added += added;
        existing.removed += removed;
      } else {
        diffMap.set(filePath, { diff: fullChunk, added, removed });
      }
      if (!orderedPaths.includes(filePath)) orderedPaths.push(filePath);
    }
  }

  let totalAdded = 0;
  let totalRemoved = 0;
  const files: CodeFileDiff[] = orderedPaths.map((filePath) => {
    const d = diffMap.get(filePath);
    const added = d?.added || 0;
    const removed = d?.removed || 0;
    totalAdded += added;
    totalRemoved += removed;
    return {
      path: filePath,
      status: statusMap.get(filePath) || "M",
      added,
      removed,
      diff: d?.diff || "",
    };
  });

  return { files, totalAdded, totalRemoved };
}

const MAX_SNAPSHOT_FILES = 500;
const MAX_SNAPSHOT_TOTAL_BYTES = 16 * 1024 * 1024;
const MAX_SNAPSHOT_FILE_BYTES = 256 * 1024;
const MAX_SNAPSHOT_DEPTH = 4;

export function isBroadRootDir(dir: string): boolean {
  const abs = path.resolve(dir || "");
  const home = path.resolve(os.homedir());
  const root = path.parse(abs).root;
  return (
    abs === home ||
    abs === root ||
    abs === "/tmp" ||
    abs === "/var" ||
    abs === "/usr" ||
    abs === "/etc"
  );
}

function readTextFileIfSafe(root: string, fullPath: string): string | null {
  try {
    const { content, truncated } = readSafeFile(root, fullPath, MAX_SNAPSHOT_FILE_BYTES);
    return truncated || content.slice(0, 8192).includes("\0") ? null : content.replace(/\r\n/g, "\n");
  } catch {
    return null;
  }
}

function splitLinesForDiff(text: string): string[] {
  if (!text) return [];
  const norm = text.replace(/\r\n/g, "\n");
  const lines = norm.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

export function buildUnifiedDiff(
  relPath: string,
  beforeText: string,
  afterText: string,
  contextLines = 3,
): { diff: string; added: number; removed: number } {
  const aLines = splitLinesForDiff(beforeText);
  const bLines = splitLinesForDiff(afterText);

  if (aLines.length === 0 && bLines.length === 0) {
    return { diff: "", added: 0, removed: 0 };
  }

  if (aLines.length === 0) {
    const body = bLines.map((l) => `+${l}`).join("\n");
    const diff = [
      `diff --git a/${relPath} b/${relPath}`,
      "--- /dev/null",
      `+++ b/${relPath}`,
      `@@ -0,0 +1,${bLines.length} @@`,
      body,
    ].join("\n");
    return { diff, added: bLines.length, removed: 0 };
  }

  if (bLines.length === 0) {
    const body = aLines.map((l) => `-${l}`).join("\n");
    const diff = [
      `diff --git a/${relPath} b/${relPath}`,
      `--- a/${relPath}`,
      "+++ /dev/null",
      `@@ -1,${aLines.length} +0,0 @@`,
      body,
    ].join("\n");
    return { diff, added: 0, removed: aLines.length };
  }

  // Trim identical prefix & suffix so edits in large files stay O(changed^2)
  let prefix = 0;
  while (prefix < aLines.length && prefix < bLines.length && aLines[prefix] === bLines[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < aLines.length - prefix &&
    suffix < bLines.length - prefix &&
    aLines[aLines.length - 1 - suffix] === bLines[bLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  if (prefix + suffix >= aLines.length && prefix + suffix >= bLines.length) {
    return { diff: "", added: 0, removed: 0 };
  }

  const aMid = aLines.slice(prefix, aLines.length - suffix);
  const bMid = bLines.slice(prefix, bLines.length - suffix);

  type Op = { type: "eq" | "del" | "add"; line: string };
  const midOps: Op[] = [];

  // Run exact LCS when middle slice is reasonably bounded; otherwise clean block replace
  if (aMid.length * bMid.length <= 250_000) {
    const m = aMid.length;
    const n = bMid.length;
    const dp = new Int32Array((m + 1) * (n + 1));
    const stride = n + 1;
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (aMid[i] === bMid[j]) {
          dp[i * stride + j] = dp[(i + 1) * stride + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * stride + j];
          const right = dp[i * stride + (j + 1)];
          dp[i * stride + j] = down >= right ? down : right;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (aMid[i] === bMid[j]) {
        midOps.push({ type: "eq", line: aMid[i] });
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
        midOps.push({ type: "del", line: aMid[i] });
        i++;
      } else {
        midOps.push({ type: "add", line: bMid[j] });
        j++;
      }
    }
    while (i < m) midOps.push({ type: "del", line: aMid[i++] });
    while (j < n) midOps.push({ type: "add", line: bMid[j++] });
  } else {
    for (const l of aMid) midOps.push({ type: "del", line: l });
    for (const l of bMid) midOps.push({ type: "add", line: l });
  }

  let added = 0;
  let removed = 0;
  for (const op of midOps) {
    if (op.type === "add") added++;
    else if (op.type === "del") removed++;
  }
  if (added === 0 && removed === 0) {
    return { diff: "", added: 0, removed: 0 };
  }

  // Reconstruct trimmed context around the changed region
  const ctxBeforeStart = Math.max(0, prefix - contextLines);
  const ctxBefore = aLines.slice(ctxBeforeStart, prefix);
  const ctxAfter = aLines.slice(
    aLines.length - suffix,
    Math.min(aLines.length, aLines.length - suffix + contextLines),
  );

  const oldStart = ctxBeforeStart + 1;
  const oldCount = ctxBefore.length + aMid.length + ctxAfter.length;
  const newStart = ctxBeforeStart + 1;
  const newCount = ctxBefore.length + bMid.length + ctxAfter.length;

  const bodyLines: string[] = [
    ...ctxBefore.map((l) => ` ${l}`),
    ...midOps.map((op) => (op.type === "add" ? `+${op.line}` : op.type === "del" ? `-${op.line}` : ` ${op.line}`)),
    ...ctxAfter.map((l) => ` ${l}`),
  ];

  const diff = [
    `diff --git a/${relPath} b/${relPath}`,
    `--- a/${relPath}`,
    `+++ b/${relPath}`,
    `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`,
    ...bodyLines,
  ].join("\n");

  return { diff, added, removed };
}

interface SnapshotRecord {
  baseline: Map<string, string>;
  limited: boolean;
  createdAt: number;
}

export class WorkspaceSnapshotTracker {
  private snapshots = new Map<string, SnapshotRecord>();

  private scanWorkspaceFiles(dir: string, shallowOnly: boolean): { files: Map<string, string>; limited: boolean } {
    const absRoot = path.resolve(dir);
    const files = new Map<string, string>();
    let totalBytes = 0;
    let limited = shallowOnly;
    const maxDepth = shallowOnly ? 0 : MAX_SNAPSHOT_DEPTH;

    const walk = (currentDir: string, depth: number) => {
      if (files.size >= MAX_SNAPSHOT_FILES || totalBytes >= MAX_SNAPSHOT_TOTAL_BYTES) {
        limited = true;
        return;
      }
      let entries: fs.Dirent[];
      try {
        const safeDir = containedPath(absRoot, currentDir, { type: "directory" });
        entries = fs.readdirSync(safeDir, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (files.size >= MAX_SNAPSHOT_FILES || totalBytes >= MAX_SNAPSHOT_TOTAL_BYTES) {
          limited = true;
          return;
        }
        if (IGNORED_DIRS.has(entry.name)) continue;
        if (entry.name.startsWith(".") && entry.name !== ".env.example") continue;
        if (entry.isSymbolicLink()) continue;

        const full = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          if (depth < maxDepth) {
            walk(full, depth + 1);
          } else if (!shallowOnly) {
            limited = true;
          }
          continue;
        }
        if (!entry.isFile()) continue;
        const text = readTextFileIfSafe(absRoot, full);
        if (text === null) continue;
        const rel = path.relative(absRoot, full).split(path.sep).join("/");
        files.set(rel, text);
        totalBytes += Buffer.byteLength(text, "utf-8");
      }
    };

    walk(absRoot, 0);
    return { files, limited };
  }

  ensureBaseline(dir: string): SnapshotRecord {
    const abs = path.resolve(dir);
    const existing = this.snapshots.get(abs);
    if (existing) return existing;
    const shallow = isBroadRootDir(abs);
    const scanned = this.scanWorkspaceFiles(abs, shallow);
    const record: SnapshotRecord = {
      baseline: scanned.files,
      limited: scanned.limited,
      createdAt: Date.now(),
    };
    this.snapshots.set(abs, record);
    return record;
  }

  trackFiles(dir: string, relPaths: string[]): void {
    if (!dir || relPaths.length === 0) return;
    const abs = path.resolve(dir);
    const rec = this.ensureBaseline(abs);
    for (const rel of relPaths) {
      const cleanRel = rel.split(path.sep).join("/");
      if (rec.baseline.has(cleanRel)) continue;
      const safe = resolveSafeRepoPath(abs, cleanRel);
      if (!safe) continue;
      const text = readTextFileIfSafe(abs, safe);
      if (text !== null) {
        rec.baseline.set(cleanRel, text);
      }
    }
  }

  resetBaseline(dir: string): SnapshotRecord {
    const abs = path.resolve(dir);
    this.snapshots.delete(abs);
    return this.ensureBaseline(abs);
  }

  clear(dir: string): void {
    this.snapshots.delete(path.resolve(dir));
  }

  inspectChanges(dir: string): CodeGitState {
    const abs = path.resolve(dir);
    const rec = this.ensureBaseline(abs);
    const shallow = isBroadRootDir(abs);
    const currentScan = this.scanWorkspaceFiles(abs, shallow);
    const current = currentScan.files;

    // Also inspect any explicitly tracked files even in shallow mode
    for (const rel of rec.baseline.keys()) {
      if (!current.has(rel)) {
        const safe = resolveSafeRepoPath(abs, rel);
        if (safe && fs.existsSync(safe)) {
          const text = readTextFileIfSafe(abs, safe);
          if (text !== null) current.set(rel, text);
        }
      }
    }

    const allPaths = Array.from(new Set([...rec.baseline.keys(), ...current.keys()])).sort();
    const files: CodeFileDiff[] = [];
    const statusLines: string[] = [];
    const diffChunks: string[] = [];
    let totalAdded = 0;
    let totalRemoved = 0;

    for (const rel of allPaths) {
      const hadBefore = rec.baseline.has(rel);
      const hasNow = current.has(rel);
      const before = rec.baseline.get(rel) ?? "";
      const after = current.get(rel) ?? "";
      if (hadBefore && hasNow && before === after) continue;

      const status = !hadBefore ? "A" : !hasNow ? "D" : "M";
      const d = buildUnifiedDiff(rel, before, after);
      if (!d.diff && hadBefore && hasNow) continue;

      files.push({
        path: rel,
        status,
        added: d.added,
        removed: d.removed,
        diff: d.diff,
      });
      statusLines.push(`${status}  ${rel}`);
      if (d.diff) diffChunks.push(d.diff);
      totalAdded += d.added;
      totalRemoved += d.removed;
    }

    return {
      isGitRepo: false,
      mode: "snapshot",
      branch: "",
      statusLines,
      diff: diffChunks.join("\n\n"),
      files,
      totalAdded,
      totalRemoved,
      snapshotLimited: rec.limited || currentScan.limited,
      canInitGit: !shallow,
    };
  }

  discardFile(dir: string, relPath: string): { ok: boolean; error?: string } {
    const abs = path.resolve(dir);
    const safePath = resolveSafeRepoPath(abs, relPath);
    if (!safePath) {
      return { ok: false, error: "Invalid file path outside workspace root." };
    }
    const rec = this.ensureBaseline(abs);
    const cleanRel = relPath.split(path.sep).join("/");
    try {
      const destination = containedPath(abs, safePath, { type: "file", allowMissing: true });
      if (rec.baseline.has(cleanRel)) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        containedPath(abs, destination, { type: "file", allowMissing: true });
        const temp = path.join(path.dirname(destination), `.xall-restore-${randomUUID()}`);
        try {
          fs.writeFileSync(temp, rec.baseline.get(cleanRel)!, { encoding: "utf-8", flag: "wx", mode: lstatIfPresent(destination)?.mode });
          fs.renameSync(temp, destination);
        } finally {
          if (lstatIfPresent(temp)?.isFile()) fs.unlinkSync(temp);
        }
      } else if (lstatIfPresent(destination)) {
        fs.unlinkSync(destination);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}

const SAFE_GIT_BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;

export function isSafeGitBranchRef(ref: string): boolean {
  if (typeof ref !== "string" || !SAFE_GIT_BRANCH_RE.test(ref)) return false;
  if (ref.includes("..") || ref.includes("@{") || ref.includes("//") || ref.endsWith(".lock") || ref.endsWith("/")) {
    return false;
  }
  return true;
}

export async function inspectWorkspaceGit(
  dir: string,
  snapshotTracker?: WorkspaceSnapshotTracker,
  baseBranch?: string,
): Promise<CodeGitState> {
  let git: Awaited<ReturnType<typeof openWorkspaceGit>>;
  try {
    git = await openWorkspaceGit(dir);
    const { stdout } = await git(["rev-parse", "--is-inside-work-tree"]);
    if (stdout.trim() !== "true") throw new Error("Not a workspace repository");
  } catch {
    if (snapshotTracker) {
      return snapshotTracker.inspectChanges(dir);
    }
    return {
      isGitRepo: false,
      mode: "snapshot",
      branch: "",
      statusLines: [],
      diff: "",
      files: [],
      totalAdded: 0,
      totalRemoved: 0,
      snapshotLimited: isBroadRootDir(dir),
      canInitGit: !isBroadRootDir(dir),
    };
  }

  // Real Git repo (supports unborn HEAD before first commit!)
  let branch = "main";
  try {
    const { stdout } = await git(["symbolic-ref", "--short", "HEAD"]);
    if (stdout.trim()) branch = stdout.trim();
  } catch {
    try {
      const { stdout } = await git(["rev-parse", "--abbrev-ref", "HEAD"]);
      if (stdout.trim()) branch = stdout.trim();
    } catch {
      branch = "HEAD";
    }
  }

  let baseBranches: string[] = [];
  try {
    const { stdout } = await git(["for-each-ref", "--format=%(refname:short)", "refs/heads/"]);
    const rawBranches = stdout
      .split("\n")
      .map((b) => b.trim())
      .filter((b) => Boolean(b) && isSafeGitBranchRef(b));
    // Prioritize standard integration branches first
    const priority = ["main", "master", "develop", "dev"];
    baseBranches = rawBranches.sort((a, b) => {
      const ai = priority.indexOf(a);
      const bi = priority.indexOf(b);
      if (ai !== -1 || bi !== -1) {
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      }
      return a.localeCompare(b);
    }).slice(0, 20);
  } catch {
    baseBranches = [];
  }

  const cleanBase = baseBranch?.trim() || "";
  if (cleanBase) {
    if (!isSafeGitBranchRef(cleanBase)) {
      throw new Error("Invalid base branch name");
    }
    let nameStatusOut = "";
    try {
      const res = await git(["diff", "--name-status", "--ignore-submodules=all", `${cleanBase}...HEAD`], {
        timeout: 5000,
      });
      nameStatusOut = res.stdout;
    } catch {
      nameStatusOut = "";
    }
    let baseDiffOut = "";
    try {
      const res = await git(
        ["diff", "--no-ext-diff", "--no-textconv", "--ignore-submodules=all", `${cleanBase}...HEAD`],
        { timeout: 6000, maxBuffer: 4 * 1024 * 1024 },
      );
      baseDiffOut = res.stdout;
    } catch {
      baseDiffOut = "";
    }
    const statusLines = nameStatusOut
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split("\t");
        const code = (parts[0] || "M").slice(0, 1);
        const rel = parts[parts.length - 1] || "";
        return `${code}  ${rel}`;
      });
    const parsed = parseGitDiffByFile(statusLines, baseDiffOut);
    return {
      isGitRepo: true,
      mode: "git",
      branch,
      diffBase: cleanBase,
      baseBranches,
      statusLines,
      diff: baseDiffOut.trimEnd(),
      files: parsed.files,
      totalAdded: parsed.totalAdded,
      totalRemoved: parsed.totalRemoved,
      canInitGit: false,
    };
  }

  let statusOut = "";
  try {
    const res = await git(["status", "--short", "--ignore-submodules=all"]);
    statusOut = res.stdout;
  } catch {
    statusOut = "";
  }

  let unstagedDiff = "";
  try {
    const res = await git(["diff", "--no-ext-diff", "--no-textconv", "--ignore-submodules=all"], {
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });
    unstagedDiff = res.stdout;
  } catch {
    unstagedDiff = "";
  }

  let stagedDiff = "";
  try {
    const res = await git(["diff", "--cached", "--no-ext-diff", "--no-textconv", "--ignore-submodules=all"], {
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });
    stagedDiff = res.stdout;
  } catch {
    stagedDiff = "";
  }

  const diffChunks = [unstagedDiff.trimEnd(), stagedDiff.trimEnd()].filter(Boolean);
  const statusLines = statusOut
    .split("\n")
    .map((l) => l.trimEnd())
    .filter(Boolean);
  const parsed = parseGitDiffByFile(statusLines, diffChunks.join("\n"));

  // Synthesize readable +line diffs for untracked (??) text files so Review works for new files too
  let extraAdded = 0;
  const extraChunks: string[] = [];
  for (const f of parsed.files) {
    if ((f.status === "??" || f.status === "A") && !f.diff) {
      const safe = resolveSafeRepoPath(dir, f.path);
      if (safe) {
        const text = readTextFileIfSafe(dir, safe);
        if (text !== null && text.length > 0) {
          const synth = buildUnifiedDiff(f.path, "", text);
          f.diff = synth.diff;
          f.added = synth.added;
          extraAdded += synth.added;
          if (synth.diff) extraChunks.push(synth.diff);
        }
      }
    }
  }

  const combinedDiff = [...diffChunks, ...extraChunks].join("\n\n");

  return {
    isGitRepo: true,
    mode: "git",
    branch,
    baseBranches,
    statusLines,
    diff: combinedDiff,
    files: parsed.files,
    totalAdded: parsed.totalAdded + extraAdded,
    totalRemoved: parsed.totalRemoved,
    canInitGit: false,
  };
}

export async function discardWorkspaceFile(
  dir: string,
  relPath: string,
  snapshotTracker?: WorkspaceSnapshotTracker,
): Promise<{ ok: boolean; error?: string }> {
  const safePath = resolveSafeRepoPath(dir, relPath);
  if (!safePath) {
    return { ok: false, error: "Invalid file path outside repository root." };
  }

  try {
    const root = path.resolve(dir);
    containedPath(root, safePath, { type: "file", allowMissing: true });
    if (!lstatIfPresent(path.join(root, ".git"))) {
      return snapshotTracker?.discardFile(root, relPath) ?? { ok: false, error: "Snapshot tracker unavailable for non-git folder." };
    }
    const git = await openWorkspaceGit(root);
    const literalPath = path.relative(root, safePath);
    const { stdout } = await git(["ls-tree", "-z", "HEAD", "--", literalPath]);
    if (!/^100(?:644|755) blob [0-9a-f]+\t/.test(stdout) || stdout.split("\0").length !== 2) {
      throw new Error("Git restore requires a regular file in HEAD");
    }
    containedPath(root, safePath, { type: "file", allowMissing: true });
    containedPath(root, ".git/index", { type: "file", allowMissing: true });
    await git(["checkout", "--no-recurse-submodules", "HEAD", "--", literalPath], { timeout: 5000 });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function initWorkspaceGit(
  dir: string,
  snapshotTracker?: WorkspaceSnapshotTracker,
): Promise<{ ok: boolean; error?: string }> {
  if (!dir || !fs.existsSync(dir)) {
    return { ok: false, error: "Workspace folder does not exist." };
  }
  if (isBroadRootDir(dir)) {
    return { ok: false, error: "Refusing to run git init in home or system root directory." };
  }
  try {
    const root = path.resolve(dir);
    if (lstatIfPresent(path.join(root, ".git"))) throw new Error("Workspace already has Git metadata");
    await runGit(root, ["init", "--template="], { timeout: 5000 });
    snapshotTracker?.clear(dir);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const CODE_SUBAGENT_PROMPT_HEADER = [
  "[XaLL Orchestration Guide]",
  "- For independent research, parallel edits, or isolated verification, call the `subagent` tool (`agent`, `description`, `prompt`, optional `sessionID` for follow-ups).",
  "- New child sessions start fresh: pass complete context and non-overlapping file scopes; never sleep/poll waiting for a subagent — continue non-overlapping work or report launch and await `<subagent>` completion.",
  "- When a task matches an available skill, load its instructions first with the `skill` tool (`id`).",
].join("\n");

export function resolveXallBin(): string {
  if (process.env.XALL_BIN) return process.env.XALL_BIN;
  if (IS_WIN) {
    const candidates = [
      path.join(os.homedir(), ".local", "bin", "xall.exe"),
      process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "xall-code", "xall.exe") : "",
      process.env.APPDATA ? path.join(process.env.APPDATA, "npm", "xall.cmd") : "",
    ].filter(Boolean);
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return candidates[0];
  }
  return path.join(os.homedir(), ".local", "bin", "xall");
}

export function stripAnsiOutput(text: string): string {
  return stripVTControlCharacters(text);
}

function summarizeToolInput(input?: Record<string, unknown>): string {
  if (!input) return "";
  for (const key of ["path", "filePath", "command", "pattern", "query", "url", "description"]) {
    const val = input[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim().slice(0, 90);
    }
  }
  return "";
}

/**
 * Parse a single line emitted by `xall run --format json` (NDJSON) into
 * structured CodeRunEvent(s), falling back cleanly to plain `stdout` for
 * any non-JSON lines.
 */
export function parseCodeRunJsonLine(rawLine: string, runId: string): CodeRunEvent[] {
  const clean = stripAnsiOutput(rawLine).trim();
  if (!clean) return [];
  if (!clean.startsWith("{")) {
    return [{ runId, type: "stdout", chunk: `${clean}\n` }];
  }

  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(clean) as Record<string, unknown>;
  } catch {
    return [{ runId, type: "stdout", chunk: `${clean}\n` }];
  }

  const evType = typeof obj.type === "string" ? obj.type : "";
  const sessionId = typeof obj.sessionID === "string" && obj.sessionID.trim() ? obj.sessionID.trim() : undefined;
  const part =
    obj.part && typeof obj.part === "object"
      ? (obj.part as Record<string, unknown>)
      : undefined;

  if (evType === "step_start") {
    return sessionId ? [{ runId, type: "session", sessionId }] : [];
  }
  if (evType === "step_finish") {
    return [];
  }

  if (evType === "reasoning") {
    const text = typeof part?.text === "string" ? stripAnsiOutput(part.text).trim() : "";
    if (!text) return [];
    const timeObj =
      part?.time && typeof part.time === "object"
        ? (part.time as { start?: number; end?: number })
        : undefined;
    const thinkingMs =
      typeof timeObj?.start === "number" && typeof timeObj?.end === "number" && timeObj.end >= timeObj.start
        ? timeObj.end - timeObj.start
        : undefined;
    return [{ runId, type: "reasoning", chunk: text, thinkingMs }];
  }

  if (evType === "tool_use" && part) {
    const state =
      part.state && typeof part.state === "object"
        ? (part.state as Record<string, unknown>)
        : {};
    const toolName = typeof part.tool === "string" ? part.tool : "tool";
    const id =
      typeof part.id === "string"
        ? part.id
        : typeof part.partID === "string"
          ? part.partID
          : `tool_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const rawStatus = typeof state.status === "string" ? state.status : "completed";
    const status: CodeRunToolStep["status"] =
      rawStatus === "error" || rawStatus === "failed"
        ? "error"
        : rawStatus === "running" || rawStatus === "pending"
          ? "running"
          : "completed";
    const input =
      state.input && typeof state.input === "object" && !Array.isArray(state.input)
        ? (state.input as Record<string, unknown>)
        : undefined;
    const output =
      typeof state.output === "string"
        ? stripAnsiOutput(state.output).slice(0, 6000)
        : undefined;
    const title = typeof state.title === "string" ? state.title : undefined;
    const timeObj =
      state.time && typeof state.time === "object"
        ? (state.time as { start?: number; end?: number })
        : undefined;
    const durationMs =
      typeof timeObj?.start === "number" && typeof timeObj?.end === "number" && timeObj.end >= timeObj.start
        ? timeObj.end - timeObj.start
        : undefined;
    const toolStep: CodeRunToolStep = {
      id,
      tool: toolName,
      title,
      status,
      input,
      output,
      durationMs,
    };
    const argPreview = summarizeToolInput(input);
    const summaryLine = argPreview ? `[${toolName}] ${argPreview}\n` : `[${toolName}]\n`;
    return [{ runId, type: "tool", toolStep, chunk: summaryLine }];
  }

  if (evType === "text") {
    const text = typeof part?.text === "string" ? stripAnsiOutput(part.text) : "";
    if (!text.trim()) return [];
    return [{ runId, type: "answer", chunk: text }];
  }

  if (evType === "retry") {
    const attempt = typeof obj.attempt === "number" ? obj.attempt : undefined;
    const errObj =
      obj.error && typeof obj.error === "object"
        ? (obj.error as Record<string, unknown>)
        : undefined;
    const status = typeof errObj?.status === "number" ? `HTTP ${errObj.status}` : "";
    const msg =
      typeof errObj?.message === "string"
        ? errObj.message
        : typeof obj.message === "string"
          ? obj.message
          : "Upstream request failed";
    const prefix = attempt ? `[retry #${attempt}]` : "[retry]";
    const detail = [status, stripAnsiOutput(msg)].filter(Boolean).join(": ");
    return [{ runId, type: "stderr", chunk: `${prefix} ${detail}\n` }];
  }

  if (evType === "error") {
    const errObj =
      obj.error && typeof obj.error === "object"
        ? (obj.error as Record<string, unknown>)
        : undefined;
    const msg =
      typeof errObj?.message === "string"
        ? errObj.message
        : typeof obj.message === "string"
          ? obj.message
          : clean;
    return [{ runId, type: "error", chunk: stripAnsiOutput(msg) }];
  }

  return [];
}

/**
 * Normalize XaLL Code CLI model specs so local xall-turbo/ollama IDs always
 * include a tag (e.g. `:latest`) and legacy `xall/` prefixes map to `xall-turbo/`.
 */
export function normalizeCodeModelSpec(spec: string): string {
  const trimmed = spec.trim();
  if (!trimmed) return "xall-turbo/xallmi-lem:latest";
  if (trimmed === "xallmi-lem" || trimmed === "xall-auto" || trimmed === "xall/xall-auto") {
    return "xall-turbo/xallmi-lem:latest";
  }
  if (trimmed === "xallmi-hom") {
    return "xall-turbo/xallmi-hom:latest";
  }
  if (trimmed === "xallbi-ion") {
    return "xall-turbo/xallbi-ion:latest";
  }
  if (trimmed === "xallbi-com") {
    return "xall-turbo/xallbi-com:latest";
  }
  if (trimmed === "xallbi-nam") {
    return "xall-turbo/xallbi-nam:latest";
  }

  let normalized = trimmed.startsWith("xall/")
    ? `xall-turbo/${trimmed.slice("xall/".length)}`
    : trimmed;

  const slashIdx = normalized.indexOf("/");
  if (slashIdx > 0) {
    const provider = normalized.slice(0, slashIdx);
    const modelPart = normalized.slice(slashIdx + 1);
    if (provider === "xall-turbo" || provider === "ollama") {
      const hashIdx = modelPart.indexOf("#");
      const baseName = hashIdx >= 0 ? modelPart.slice(0, hashIdx) : modelPart;
      const suffix = hashIdx >= 0 ? modelPart.slice(hashIdx) : "";
      if (baseName && !baseName.includes(":")) {
        normalized = `${provider}/${baseName}:latest${suffix}`;
      }
    }
  }
  return normalized;
}

function redactCodeToolStep(step: NonNullable<CodeRunEvent["toolStep"]>, redact: (text: string) => string): NonNullable<CodeRunEvent["toolStep"]> {
  function redactValue(value: unknown): unknown {
    if (typeof value === "string") return redact(value);
    if (Array.isArray(value)) return value.map(redactValue);
    if (value && typeof value === "object") return redactRecord(value);
    return value;
  }
  function redactRecord(value: object): Record<string, unknown> {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [redact(key), redactValue(item)]));
  }
  return {
    ...step,
    id: redact(step.id), tool: redact(step.tool), title: step.title && redact(step.title),
    input: step.input && redactRecord(step.input), output: step.output && redact(step.output),
  };
}

const INTERNAL_COT_RE =
  /(?:^|\b)(?:the user (?:wants|asked|says|is asking)|let me (?:think|check|recompute|analyze|verify)|actually,\s*let(?:'s| me)|i need to (?:check|think|solve|stop)|hmm,\s*(?:let|maybe|but)|пользователь просит|давай(?:те)? подумаем|сначала проверю)\b/i;

function isPromotableShortDirectReply(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= 320 && !INTERNAL_COT_RE.test(trimmed);
}

export class CodeAgentRunner {
  private active = new Map<string, ChildProcessWithoutNullStreams>();

  startRun(params: {
    runId: string;
    dir: string;
    prompt: string;
    modelSpec: string;
    effort: EffortLevel;
    megaThink: boolean;
    files?: string[];
    sessionId?: string;
    continueSession?: boolean;
    worktree?: boolean;
    agent?: "plan";
    systemPrefix?: string;
    policyGuard?: string;
    extraEnv?: Record<string, string>;
    onEvent: (ev: CodeRunEvent) => void;
  }): void {
    const {
      runId,
      dir,
      prompt,
      modelSpec,
      effort,
      megaThink,
      files = [],
      sessionId,
      continueSession = false,
      worktree = false,
      agent,
      systemPrefix,
      policyGuard,
      extraEnv,
      onEvent,
    } = params;
    const bin = resolveXallBin();
    if (!fs.existsSync(bin)) {
      onEvent({
        runId,
        type: "error",
        chunk: `XaLL Code CLI binary not found at ${bin}. Set XALL_BIN or install xall-code.`,
      });
      return;
    }

    const cwd = canonicalWorkspace(dir);
    if (cwd !== path.resolve(dir)) throw new Error("Workspace root changed");
    const resolvedModelSpec = normalizeCodeModelSpec(modelSpec);
    const cleanSessionId = sessionId?.trim() || "";

    const args = [
      "--standalone",
      "run",
      "--archived",
      ...(agent ? ["--agent", agent] : ["--auto"]),
      "--thinking",
      "--format",
      "json",
      "--effort",
      effort,
      ...(megaThink ? ["--mega-think"] : []),
      ...(cleanSessionId ? ["--session", cleanSessionId] : continueSession ? ["--continue"] : []),
      ...(worktree ? ["--worktree"] : []),
      "-m",
      resolvedModelSpec,
    ];

    for (const rel of files) {
      const safe = resolveSafeRepoPath(cwd, rel);
      if (!safe) throw new Error("Invalid workspace attachment");
      args.push("--file", containedPath(cwd, safe, { type: "file", allowSymlinks: true }));
    }

    const promptSections: string[] = [];
    if (!cleanSessionId && !continueSession) {
      promptSections.push(CODE_SUBAGENT_PROMPT_HEADER);
      if (systemPrefix?.trim()) promptSections.push(systemPrefix.trim());
    }
    if (policyGuard?.trim()) {
      promptSections.push(policyGuard.trim());
    }
    promptSections.push(prompt);
    const finalPrompt = promptSections.join("\n\n");
    args.push(...codeAgentPromptArgs(finalPrompt));
    const secrets = Object.values(extraEnv ?? {}).filter(Boolean);
    const redact = (text: string) => secrets.reduce((value, secret) => value.replaceAll(secret, "[redacted]"), text);

    const proc = spawn(bin, args, {
      cwd,
      env: codeAgentEnvironment(cwd, extraEnv),
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.active.set(runId, proc);

    proc.stdout.setEncoding("utf-8");
    proc.stderr.setEncoding("utf-8");
    let stdoutBuf = "";
    let emittedSession = false;
    let sawAnswer = false;
    let sawTool = false;
    let lastReasoning = "";
    const flushLine = (line: string) => {
      for (const ev of parseCodeRunJsonLine(line, runId)) {
        if (ev.chunk) ev.chunk = redact(ev.chunk);
        if (ev.sessionId) ev.sessionId = redact(ev.sessionId);
        if (ev.toolStep) ev.toolStep = redactCodeToolStep(ev.toolStep, redact);
        if (ev.type === "session") {
          if (emittedSession) continue;
          emittedSession = true;
        }
        if (ev.type === "answer" && ev.chunk?.trim()) sawAnswer = true;
        if (ev.type === "tool") sawTool = true;
        if (ev.type === "reasoning" && ev.chunk?.trim()) lastReasoning = ev.chunk.trim();
        onEvent(ev);
      }
    };
    proc.stdout.on("data", (chunk: string) => {
      stdoutBuf += chunk;
      let nl = stdoutBuf.indexOf("\n");
      while (nl !== -1) {
        const line = stdoutBuf.slice(0, nl);
        stdoutBuf = stdoutBuf.slice(nl + 1);
        flushLine(line);
        nl = stdoutBuf.indexOf("\n");
      }
    });
    let stderrBuf = "";
    const emitStderr = (text: string) => {
      const clean = redact(stripAnsiOutput(text));
      if (clean) onEvent({ runId, type: "stderr", chunk: clean });
    };
    proc.stderr.on("data", (chunk: string) => {
      stderrBuf += chunk;
      const end = stderrBuf.lastIndexOf("\n");
      if (end !== -1) {
        emitStderr(stderrBuf.slice(0, end + 1));
        stderrBuf = stderrBuf.slice(end + 1);
      }
    });
    proc.on("error", (err) => {
      this.active.delete(runId);
      onEvent({ runId, type: "error", chunk: redact(err.message) });
    });
    proc.on("close", (code) => {
      if (stderrBuf) emitStderr(stderrBuf);
      if (stdoutBuf.trim()) {
        flushLine(stdoutBuf);
        stdoutBuf = "";
      }
      if ((code ?? 0) === 0 && !sawAnswer && !sawTool && isPromotableShortDirectReply(lastReasoning)) {
        onEvent({ runId, type: "answer", chunk: lastReasoning });
      }
      this.active.delete(runId);
      onEvent({ runId, type: "exit", exitCode: code ?? 0 });
    });
  }

  stopRun(runId: string): void {
    const proc = this.active.get(runId);
    if (proc) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // ignore
      }
      this.active.delete(runId);
    }
  }

  shutdown(): void {
    for (const [, proc] of this.active) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
    this.active.clear();
  }
}

function humanizeDocTitle(filename: string): string {
  const base = filename.replace(/\.md$/i, "");
  if (base.toLowerCase() === "readme") return "README";
  return base
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export function listRepoMarkdownArtifacts(rootDir: string, limit = 24): WorkspaceArtifactEntry[] {
  const found: WorkspaceArtifactEntry[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 2 || found.length >= limit * 2) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      if (entry.name.startsWith(".") && entry.name !== ".agents") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (/\.md$/i.test(entry.name)) {
        try {
          const st = fs.statSync(full);
          const rel = path.relative(rootDir, full);
          found.push({
            id: `repo:${rel}`,
            title: humanizeDocTitle(entry.name),
            relPath: rel,
            fullPath: full,
            source: "repo",
            updatedAt: st.mtimeMs,
          });
        } catch {
          // ignore unreadable file
        }
      }
    }
  };
  walk(rootDir, 0);
  return found.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
}

export class ShellTaskRunner {
  private active = new Map<string, ChildProcessWithoutNullStreams>();

  startCommand(params: {
    taskId: string;
    dir: string;
    command: string;
    onEvent: (ev: ShellTaskEvent) => void;
  }): void {
    const { taskId, dir, command, onEvent } = params;
    const cwd = canonicalWorkspace(dir);
    if (cwd !== path.resolve(dir)) throw new Error("Workspace root changed");
    let shellBin: string;
    let shellArgs: string[];
    if (IS_WIN) {
      const psExe = path.join(
        process.env.SYSTEMROOT || "C:\\Windows",
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      );
      if (fs.existsSync(psExe)) {
        shellBin = psExe;
        shellArgs = ["-NoProfile", "-NonInteractive", "-Command", command];
      } else {
        shellBin = process.env.COMSPEC || "cmd.exe";
        shellArgs = ["/d", "/s", "/c", command];
      }
    } else {
      shellBin = fs.existsSync("/bin/bash") ? "/bin/bash" : "/bin/sh";
      shellArgs = ["-lc", command];
    }
    const proc = spawn(shellBin, shellArgs, {
      cwd,
      env: codeAgentEnvironment(cwd),
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.active.set(taskId, proc);

    proc.stdout.setEncoding("utf-8");
    proc.stderr.setEncoding("utf-8");
    proc.stdout.on("data", (chunk: string) =>
      onEvent({ taskId, type: "stdout", chunk: stripAnsiOutput(chunk) }),
    );
    proc.stderr.on("data", (chunk: string) =>
      onEvent({ taskId, type: "stderr", chunk: stripAnsiOutput(chunk) }),
    );
    proc.on("error", (err) => {
      this.active.delete(taskId);
      onEvent({ taskId, type: "error", chunk: err.message });
    });
    proc.on("close", (code) => {
      this.active.delete(taskId);
      onEvent({ taskId, type: "exit", exitCode: code ?? 0 });
    });
  }

  stopCommand(taskId: string): void {
    const proc = this.active.get(taskId);
    if (proc) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // ignore
      }
      this.active.delete(taskId);
    }
  }

  shutdown(): void {
    for (const [, proc] of this.active) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
    this.active.clear();
  }
}

export function parseSkillFrontmatter(raw: string, fallbackName: string): { name: string; description: string } {
  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) {
    const heading = raw.match(/^#\s+(.+)$/m)?.[1]?.trim();
    return { name: heading || fallbackName, description: "" };
  }
  const lines = fmMatch[1].split(/\r?\n/);
  let name = fallbackName;
  let description = "";
  let collectingDesc = false;
  const descLines: string[] = [];

  for (const line of lines) {
    if (collectingDesc) {
      if (/^\s+/.test(line)) {
        descLines.push(line.trim());
        continue;
      }
      collectingDesc = false;
    }
    const nameMatch = line.match(/^name:\s*(.+)$/);
    if (nameMatch) {
      name = nameMatch[1].trim().replace(/^['"]|['"]$/g, "");
      continue;
    }
    const descMatch = line.match(/^description:\s*(.*)$/);
    if (descMatch) {
      const val = descMatch[1].trim();
      if (val === ">" || val === ">-" || val === "|" || val === "|-") {
        collectingDesc = true;
      } else {
        description = val.replace(/^['"]|['"]$/g, "");
      }
    }
  }
  if (descLines.length > 0 && !description) {
    description = descLines.join(" ").trim();
  }
  return { name: name || fallbackName, description };
}

function scanSkillsDirectory(baseDir: string, source: "global" | "repo"): SkillEntry[] {
  if (!baseDir || !fs.existsSync(baseDir)) return [];
  const entries: SkillEntry[] = [];
  let children: fs.Dirent[];
  try {
    children = fs.readdirSync(baseDir, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const child of children) {
    if (child.name.startsWith(".")) continue;
    const skillDir = path.join(baseDir, child.name);
    try {
      containedPath(baseDir, skillDir, { type: "directory" });
      const skillFile = path.join(skillDir, "SKILL.md");
      containedPath(baseDir, skillFile, { type: "file" });
      const raw = readSafeFile(baseDir, skillFile, 8192).content;
      const parsed = parseSkillFrontmatter(raw, child.name);
      let installedVersion: string | undefined;
      let installedRepo: string | undefined;
      const metaPath = path.join(skillDir, ".xall-store.json");
      if (fs.existsSync(metaPath)) {
        try {
          containedPath(baseDir, metaPath, { type: "file" });
          const meta = JSON.parse(readSafeFile(baseDir, metaPath, 32_000).content) as {
            version?: string;
            repo?: string;
          };
          installedVersion = meta.version;
          installedRepo = meta.repo;
        } catch {
          // ignore invalid metadata
        }
      }
      entries.push({
        id: child.name,
        name: parsed.name,
        description: parsed.description,
        source,
        filePath: skillFile,
        installedVersion,
        installedRepo,
      });
    } catch {
      // ignore unreadable or broken symlinks
    }
  }
  return entries;
}

export function listInstalledSkills(workspaceDir?: string, globalSkillsDir?: string): SkillEntry[] {
  const byId = new Map<string, SkillEntry>();
  for (const source of ["global", "repo"] as const) {
    if (source === "repo" && !workspaceDir) continue;
    try {
      const root = resolveInstallBaseDir(source, workspaceDir, globalSkillsDir);
      for (const skill of scanSkillsDirectory(root, source)) byId.set(skill.id, skill);
    } catch {
      // Unavailable or unsafe skill root.
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id));
}

export function readSkillContent(
  skillId: string,
  workspaceDir?: string,
  globalSkillsDir?: string,
): { content: string; skill: SkillEntry } | null {
  const found = listInstalledSkills(workspaceDir, globalSkillsDir).find((s) => s.id === skillId || s.name === skillId);
  if (!found) return null;
  try {
    const root = resolveInstallBaseDir(found.source, workspaceDir, globalSkillsDir);
    containedPath(root, found.filePath, { type: "file" });
    return { content: readSafeFile(root, found.filePath, 64_000).content, skill: found };
  } catch {
    return null;
  }
}

export async function runSubagentOnce(params: {
  dir: string;
  prompt: string;
  modelSpec: string;
  effort?: EffortLevel;
  worktree?: boolean;
  agent?: "plan";
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; exitCode: number; output: string }> {
  const bin = resolveXallBin();
  if (!fs.existsSync(bin)) {
    return {
      ok: false,
      exitCode: 127,
      output: `XaLL Code CLI binary not found at ${bin}. Set XALL_BIN or install xall-code.`,
    };
  }
  const cwd = canonicalWorkspace(params.dir);
  if (cwd !== path.resolve(params.dir)) throw new Error("Workspace root changed");
  const effort = params.effort || "high";
  const args = [
    "--standalone",
    "run",
    "--archived",
    ...(params.agent ? ["--agent", params.agent] : ["--auto"]),
    "--thinking",
    "--effort",
    effort,
    ...(params.worktree ? ["--worktree"] : []),
    "-m",
    normalizeCodeModelSpec(params.modelSpec),
    ...codeAgentPromptArgs(params.prompt),
  ];

  return await new Promise((resolve) => {
    const proc = spawn(bin, args, {
      cwd,
      env: codeAgentEnvironment(cwd),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const MAX_OUT = 24_000;
    const append = (chunk: Buffer) => {
      if (output.length < MAX_OUT) {
        const clean = stripAnsiOutput(chunk.toString("utf-8"));
        output += clean.slice(0, MAX_OUT - output.length);
      }
    };
    proc.stdout.on("data", append);
    proc.stderr.on("data", append);

    let finished = false;
    const finish = (ok: boolean, exitCode: number, extra?: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (params.signal) params.signal.removeEventListener("abort", onAbort);
      const finalOut = extra ? `${output}\n${extra}`.trim() : output.trim();
      resolve({ ok, exitCode, output: finalOut || "(no output)" });
    };

    const onAbort = () => {
      try {
        proc.kill("SIGTERM");
      } catch {
        // ignore
      }
      finish(false, 130, "[subagent cancelled]");
    };
    if (params.signal) {
      if (params.signal.aborted) {
        onAbort();
        return;
      }
      params.signal.addEventListener("abort", onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      try {
        proc.kill("SIGTERM");
      } catch {
        // ignore
      }
      finish(false, 124, "[subagent timed out]");
    }, params.timeoutMs ?? 180_000);

    proc.on("error", (err) => finish(false, 1, err.message));
    proc.on("close", (code) => finish((code ?? 0) === 0, code ?? 0));
  });
}
