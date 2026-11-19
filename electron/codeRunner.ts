import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type {
  CodeFileDiff,
  CodeFileNode,
  CodeGitState,
  CodeRunEvent,
  EffortLevel,
  ShellTaskEvent,
  SkillEntry,
  WorkspaceArtifactEntry,
} from "../src/lib/types";

const execFileAsync = promisify(execFile);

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
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const filtered = entries
      .filter((e) => !IGNORED_DIRS.has(e.name) && (!e.name.startsWith(".") || e.name === ".gitignore"))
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

export function readSafeFile(filePath: string, maxBytes = 256_000): { content: string; truncated: boolean } {
  const stat = fs.statSync(filePath);
  const truncated = stat.size > maxBytes;
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(Math.min(stat.size, maxBytes));
    fs.readSync(fd, buf, 0, buf.length, 0);
    return { content: buf.toString("utf-8"), truncated };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Ensures `relPath` stays strictly inside `rootDir` (blocks path traversal).
 */
export function resolveSafeRepoPath(rootDir: string, relPath: string): string | null {
  const clean = relPath.trim();
  if (!clean || clean.startsWith("-") || path.isAbsolute(clean)) return null;
  const root = path.resolve(rootDir);
  const resolved = path.resolve(root, clean);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    return null;
  }
  return resolved;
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

export async function inspectWorkspaceGit(dir: string): Promise<CodeGitState> {
  try {
    const { stdout: branchOut } = await execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: dir,
      timeout: 3000,
    });
    const { stdout: statusOut } = await execFileAsync("git", ["status", "--short"], {
      cwd: dir,
      timeout: 3000,
    });
    const { stdout: unstagedDiff } = await execFileAsync("git", ["diff"], {
      cwd: dir,
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const { stdout: stagedDiff } = await execFileAsync("git", ["diff", "--cached"], {
      cwd: dir,
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });

    const combinedDiff = [unstagedDiff.trimEnd(), stagedDiff.trimEnd()].filter(Boolean).join("\n");
    const statusLines = statusOut
      .split("\n")
      .map((l) => l.trimEnd())
      .filter(Boolean);
    const parsed = parseGitDiffByFile(statusLines, combinedDiff);

    return {
      isGitRepo: true,
      branch: branchOut.trim(),
      statusLines,
      diff: combinedDiff,
      files: parsed.files,
      totalAdded: parsed.totalAdded,
      totalRemoved: parsed.totalRemoved,
    };
  } catch {
    return {
      isGitRepo: false,
      branch: "",
      statusLines: [],
      diff: "",
      files: [],
      totalAdded: 0,
      totalRemoved: 0,
    };
  }
}

export async function discardWorkspaceFile(
  dir: string,
  relPath: string,
): Promise<{ ok: boolean; error?: string }> {
  const safePath = resolveSafeRepoPath(dir, relPath);
  if (!safePath) {
    return { ok: false, error: "Invalid file path outside repository root." };
  }
  try {
    await execFileAsync("git", ["checkout", "HEAD", "--", relPath], {
      cwd: dir,
      timeout: 5000,
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

const CODE_SUBAGENT_PROMPT_HEADER = [
  "[XaLL Orchestration Guide]",
  "- For independent research, parallel edits, or isolated verification, call the `subagent` tool (`agent`, `description`, `prompt`, optional `sessionID` for follow-ups).",
  "- New child sessions start fresh: pass complete context and non-overlapping file scopes; never sleep/poll waiting for a subagent — continue non-overlapping work or report launch and await `<subagent>` completion.",
  "- When a task matches an available skill, load its instructions first with the `skill` tool (`id`).",
].join("\n");

export function resolveXallBin(): string {
  return process.env.XALL_BIN || path.join(os.homedir(), ".local", "bin", "xall");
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
    continueSession?: boolean;
    worktree?: boolean;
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
      continueSession = false,
      worktree = false,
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

    const args = [
      "--standalone",
      "run",
      "--archived",
      "--auto",
      "--thinking",
      "--effort",
      effort,
      ...(megaThink ? ["--mega-think"] : []),
      ...(continueSession ? ["--continue"] : []),
      ...(worktree ? ["--worktree"] : []),
      "-m",
      modelSpec,
    ];

    for (const rel of files) {
      const safe = resolveSafeRepoPath(dir, rel);
      if (safe && fs.existsSync(safe)) {
        args.push("--file", safe);
      }
    }

    const finalPrompt = continueSession ? prompt : `${CODE_SUBAGENT_PROMPT_HEADER}\n\n${prompt}`;
    args.push(finalPrompt);

    const proc = spawn(bin, args, {
      cwd: dir,
      env: { ...process.env, PWD: dir, NO_COLOR: "1" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.active.set(runId, proc);

    proc.stdout.setEncoding("utf-8");
    proc.stderr.setEncoding("utf-8");
    proc.stdout.on("data", (chunk: string) => onEvent({ runId, type: "stdout", chunk }));
    proc.stderr.on("data", (chunk: string) => onEvent({ runId, type: "stderr", chunk }));
    proc.on("error", (err) => {
      this.active.delete(runId);
      onEvent({ runId, type: "error", chunk: err.message });
    });
    proc.on("close", (code) => {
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
    const shellBin = fs.existsSync("/bin/bash") ? "/bin/bash" : "/bin/sh";
    const proc = spawn(shellBin, ["-lc", command], {
      cwd: dir,
      env: { ...process.env, PWD: dir, NO_COLOR: "1" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.active.set(taskId, proc);

    proc.stdout.setEncoding("utf-8");
    proc.stderr.setEncoding("utf-8");
    proc.stdout.on("data", (chunk: string) => onEvent({ taskId, type: "stdout", chunk }));
    proc.stderr.on("data", (chunk: string) => onEvent({ taskId, type: "stderr", chunk }));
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
      const st = fs.statSync(skillDir);
      if (!st.isDirectory()) continue;
      const skillFile = path.join(skillDir, "SKILL.md");
      if (!fs.existsSync(skillFile)) continue;
      const raw = fs.readFileSync(skillFile, "utf-8").slice(0, 8192);
      const parsed = parseSkillFrontmatter(raw, child.name);
      let installedVersion: string | undefined;
      let installedRepo: string | undefined;
      const metaPath = path.join(skillDir, ".xall-store.json");
      if (fs.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as {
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
  const globalRoot = globalSkillsDir || path.join(os.homedir(), ".agents", "skills");
  const byId = new Map<string, SkillEntry>();
  for (const s of scanSkillsDirectory(globalRoot, "global")) {
    byId.set(s.id, s);
  }
  if (workspaceDir) {
    const repoRoot = path.join(workspaceDir, ".agents", "skills");
    for (const s of scanSkillsDirectory(repoRoot, "repo")) {
      byId.set(s.id, s);
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id));
}

export function readSkillContent(
  skillId: string,
  workspaceDir?: string,
  globalSkillsDir?: string,
): { content: string; skill: SkillEntry } | null {
  const all = listInstalledSkills(workspaceDir, globalSkillsDir);
  const found = all.find((s) => s.id === skillId || s.name === skillId);
  if (!found) return null;
  try {
    const content = fs.readFileSync(found.filePath, "utf-8").slice(0, 64_000);
    return { content, skill: found };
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
  const cwd = params.dir && fs.existsSync(params.dir) ? params.dir : os.homedir();
  const effort = params.effort || "high";
  const args = [
    "--standalone",
    "run",
    "--archived",
    "--auto",
    "--thinking",
    "--effort",
    effort,
    ...(params.worktree ? ["--worktree"] : []),
    "-m",
    params.modelSpec,
    params.prompt,
  ];

  return await new Promise((resolve) => {
    const proc = spawn(bin, args, {
      cwd,
      env: { ...process.env, PWD: cwd, NO_COLOR: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const MAX_OUT = 24_000;
    const append = (chunk: Buffer) => {
      if (output.length < MAX_OUT) {
        output += chunk.toString("utf-8").slice(0, MAX_OUT - output.length);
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
