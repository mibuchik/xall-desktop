import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { CheckpointRollbackResult, CheckpointSummary } from "../src/lib/types";
import { isBroadRootDir, openWorkspaceGit, resolveSafeRepoPath } from "./codeRunner";
import { isSensitiveHomePath } from "./permissionPolicy";
import { containedPath, lstatIfPresent, openContainedFile } from "./workspacePolicy";

const MAX_CHECKPOINTS_PER_WORKSPACE = 30;
const MAX_CHECKPOINT_FILES = 250;
const MAX_CHECKPOINT_FILE_BYTES = 512 * 1024;
const MAX_CHECKPOINT_TOTAL_BYTES = 16 * 1024 * 1024;
const MAX_SNAPSHOT_DEPTH = 4;

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".venv",
  ".venv-train",
  "__pycache__",
  ".pytest_cache",
  ".ruff_cache",
  "dist",
  "dist-electron",
  "build",
  "target",
  ".turbo",
]);

interface StoredCheckpoint {
  summary: CheckpointSummary;
  /** Exact raw file contents of files captured before the run (dirty/untracked in Git mode, or all scanned files in snapshot mode). */
  savedFiles: Map<string, Buffer>;
  /** Relative paths that existed in the working tree as untracked files before the run (Git mode) or existed in scan (snapshot mode). */
  preExistingPaths: Set<string>;
  /** Tracked paths that were already deleted from working tree before the run (Git mode). */
  preDeletedTracked: Set<string>;
  /** Whether snapshot scan was shallow (e.g. home dir). */
  shallowOnly: boolean;
}

function readContainedBytes(rootDir: string, relPath: string, maxBytes: number): Buffer | null {
  try {
    const fd = openContainedFile(rootDir, relPath);
    try {
      const { size } = fs.fstatSync(fd);
      if (size > maxBytes) return null;
      const buf = Buffer.alloc(size);
      if (size > 0) {
        fs.readSync(fd, buf, 0, size, 0);
      }
      return buf;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

function atomicWriteBuffer(rootDir: string, relPath: string, content: Buffer): void {
  const safePath = resolveSafeRepoPath(rootDir, relPath);
  if (!safePath) throw new Error(`Invalid workspace path: ${relPath}`);
  const destination = containedPath(rootDir, safePath, { type: "file", allowMissing: true });
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  containedPath(rootDir, destination, { type: "file", allowMissing: true });
  const existingStat = lstatIfPresent(destination);
  const temp = path.join(path.dirname(destination), `.xall-ckpt-${randomUUID()}`);
  try {
    fs.writeFileSync(temp, content, { flag: "wx", mode: existingStat?.mode });
    fs.renameSync(temp, destination);
  } finally {
    if (lstatIfPresent(temp)?.isFile()) {
      try {
        fs.unlinkSync(temp);
      } catch {
        // ignore
      }
    }
  }
}

function safeUnlinkFile(rootDir: string, relPath: string): boolean {
  if (isSensitiveHomePath(rootDir, relPath)) return false;
  const safePath = resolveSafeRepoPath(rootDir, relPath);
  if (!safePath) return false;
  try {
    const target = containedPath(rootDir, safePath, { type: "file", allowMissing: true });
    const st = lstatIfPresent(target);
    if (st && st.isFile() && !st.isSymbolicLink()) {
      fs.unlinkSync(target);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

interface ParsedPorcelainEntry {
  status: string;
  relPath: string;
}

function parsePorcelainZ(stdout: string): ParsedPorcelainEntry[] {
  const entries: ParsedPorcelainEntry[] = [];
  const tokens = stdout.split("\0");
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok || tok.length < 4) continue;
    const status = tok.slice(0, 2);
    const relPath = tok.slice(3).split(path.sep).join("/");
    if (!relPath) continue;
    entries.push({ status, relPath });
    // Renames/copies emit an extra NUL-separated original path token right after.
    if (status[0] === "R" || status[0] === "C" || status[1] === "R" || status[1] === "C") {
      i += 1;
    }
  }
  return entries;
}

function scanNonGitFiles(
  rootDir: string,
  shallowOnly: boolean,
): { files: Map<string, Buffer>; paths: Set<string> } {
  const absRoot = path.resolve(rootDir);
  const files = new Map<string, Buffer>();
  const paths = new Set<string>();
  let totalBytes = 0;
  const maxDepth = shallowOnly ? 0 : MAX_SNAPSHOT_DEPTH;

  const walk = (currentDir: string, depth: number) => {
    if (files.size >= MAX_CHECKPOINT_FILES || totalBytes >= MAX_CHECKPOINT_TOTAL_BYTES) return;
    let entries: fs.Dirent[];
    try {
      const safeDir = containedPath(absRoot, currentDir, { type: "directory" });
      entries = fs.readdirSync(safeDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.size >= MAX_CHECKPOINT_FILES || totalBytes >= MAX_CHECKPOINT_TOTAL_BYTES) return;
      if (IGNORED_DIRS.has(entry.name)) continue;
      if (entry.name.startsWith(".") && entry.name !== ".env.example") continue;
      if (entry.isSymbolicLink()) continue;

      const full = path.join(currentDir, entry.name);
      const rel = path.relative(absRoot, full).split(path.sep).join("/");
      if (isSensitiveHomePath(absRoot, rel)) continue;

      if (entry.isDirectory()) {
        if (depth < maxDepth) walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      const buf = readContainedBytes(absRoot, rel, MAX_CHECKPOINT_FILE_BYTES);
      if (!buf) continue;
      if (totalBytes + buf.length > MAX_CHECKPOINT_TOTAL_BYTES) continue;
      files.set(rel, buf);
      paths.add(rel);
      totalBytes += buf.length;
    }
  };

  walk(absRoot, 0);
  return { files, paths };
}

export class CheckpointManager {
  private byWorkspace = new Map<string, StoredCheckpoint[]>();

  async captureBeforeRun(params: {
    dir: string;
    runId: string;
    prompt: string;
  }): Promise<CheckpointSummary | null> {
    const absRoot = path.resolve(params.dir);
    if (!fs.existsSync(absRoot)) return null;

    const id = `ckpt_${randomUUID().slice(0, 12)}`;
    const createdAt = Date.now();
    const cleanPrompt = params.prompt.trim().replace(/\s+/g, " ").slice(0, 140);

    // Prefer Git-aware checkpoint when inside a real repository rooted at absRoot
    try {
      const git = await openWorkspaceGit(absRoot);
      const inside = await git(["rev-parse", "--is-inside-work-tree"]);
      if (inside.stdout.trim() === "true") {
        let headSha: string | null = null;
        try {
          const headRes = await git(["rev-parse", "HEAD"]);
          headSha = headRes.stdout.trim() || null;
        } catch {
          headSha = null; // unborn HEAD
        }

        const statusRes = await git(["status", "--porcelain", "-z", "-uall", "--ignore-submodules=all"], {
          timeout: 6000,
          maxBuffer: 4 * 1024 * 1024,
        });
        const entries = parsePorcelainZ(statusRes.stdout);
        const savedFiles = new Map<string, Buffer>();
        const preExistingPaths = new Set<string>();
        const preDeletedTracked = new Set<string>();
        let totalBytes = 0;

        for (const entry of entries) {
          if (isSensitiveHomePath(absRoot, entry.relPath)) continue;
          const isDeleted = entry.status[0] === "D" || entry.status[1] === "D";
          if (isDeleted) {
            preDeletedTracked.add(entry.relPath);
            continue;
          }
          preExistingPaths.add(entry.relPath);
          if (savedFiles.size >= MAX_CHECKPOINT_FILES || totalBytes >= MAX_CHECKPOINT_TOTAL_BYTES) {
            continue;
          }
          const buf = readContainedBytes(absRoot, entry.relPath, MAX_CHECKPOINT_FILE_BYTES);
          if (buf && totalBytes + buf.length <= MAX_CHECKPOINT_TOTAL_BYTES) {
            savedFiles.set(entry.relPath, buf);
            totalBytes += buf.length;
          }
        }

        const summary: CheckpointSummary = {
          id,
          runId: params.runId,
          workspaceDir: absRoot,
          prompt: cleanPrompt,
          mode: "git",
          headSha,
          fileCount: savedFiles.size + preDeletedTracked.size,
          createdAt,
        };

        this.storeCheckpoint(absRoot, {
          summary,
          savedFiles,
          preExistingPaths,
          preDeletedTracked,
          shallowOnly: false,
        });
        return { ...summary };
      }
    } catch {
      // Fallback to bounded non-Git file snapshot below
    }

    const shallowOnly = isBroadRootDir(absRoot);
    const scanned = scanNonGitFiles(absRoot, shallowOnly);
    const summary: CheckpointSummary = {
      id,
      runId: params.runId,
      workspaceDir: absRoot,
      prompt: cleanPrompt,
      mode: "snapshot",
      headSha: null,
      fileCount: scanned.files.size,
      createdAt,
    };
    this.storeCheckpoint(absRoot, {
      summary,
      savedFiles: scanned.files,
      preExistingPaths: scanned.paths,
      preDeletedTracked: new Set(),
      shallowOnly,
    });
    return { ...summary };
  }

  private storeCheckpoint(absRoot: string, record: StoredCheckpoint): void {
    const list = this.byWorkspace.get(absRoot) || [];
    list.unshift(record);
    if (list.length > MAX_CHECKPOINTS_PER_WORKSPACE) {
      list.length = MAX_CHECKPOINTS_PER_WORKSPACE;
    }
    this.byWorkspace.set(absRoot, list);
  }

  list(dir: string): CheckpointSummary[] {
    const absRoot = path.resolve(dir);
    return (this.byWorkspace.get(absRoot) || []).map((item) => ({ ...item.summary }));
  }

  getByRunId(dir: string, runId: string): CheckpointSummary | null {
    const absRoot = path.resolve(dir);
    const found = (this.byWorkspace.get(absRoot) || []).find((item) => item.summary.runId === runId);
    return found ? { ...found.summary } : null;
  }

  async rollback(dir: string, checkpointId: string): Promise<CheckpointRollbackResult> {
    const absRoot = path.resolve(dir);
    const list = this.byWorkspace.get(absRoot) || [];
    const target = list.find((item) => item.summary.id === checkpointId);
    if (!target) {
      return {
        ok: false,
        restoredFiles: [],
        deletedFiles: [],
        error: "Checkpoint not found (checkpoints persist for the current app session).",
      };
    }

    const restoredFiles: string[] = [];
    const deletedFiles: string[] = [];

    if (target.summary.mode === "git") {
      try {
        const git = await openWorkspaceGit(absRoot);
        let currentHead: string | null = null;
        try {
          const headRes = await git(["rev-parse", "HEAD"]);
          currentHead = headRes.stdout.trim() || null;
        } catch {
          currentHead = null;
        }
        if (target.summary.headSha && currentHead && currentHead !== target.summary.headSha) {
          return {
            ok: false,
            restoredFiles,
            deletedFiles,
            error: `Git HEAD moved since checkpoint (${target.summary.headSha.slice(0, 7)} → ${currentHead.slice(0, 7)}). Revert or reset commits manually before rolling back files.`,
          };
        }

        // Inspect all current dirty / untracked paths
        const statusRes = await git(["status", "--porcelain", "-z", "-uall", "--ignore-submodules=all"], {
          timeout: 6000,
          maxBuffer: 4 * 1024 * 1024,
        });
        const currentEntries = parsePorcelainZ(statusRes.stdout);

        for (const entry of currentEntries) {
          if (isSensitiveHomePath(absRoot, entry.relPath)) continue;
          const isUntracked = entry.status === "??";
          if (isUntracked) {
            if (!target.preExistingPaths.has(entry.relPath)) {
              if (safeUnlinkFile(absRoot, entry.relPath)) {
                deletedFiles.push(entry.relPath);
              }
            }
            continue;
          }

          // Tracked path: if it was clean at checkpoint time, restore from HEAD!
          if (!target.savedFiles.has(entry.relPath) && !target.preDeletedTracked.has(entry.relPath)) {
            if (target.summary.headSha) {
              const safe = resolveSafeRepoPath(absRoot, entry.relPath);
              if (safe) {
                containedPath(absRoot, safe, { type: "file", allowMissing: true });
                // Unstage if staged, then restore working copy from HEAD
                try {
                  await git(["reset", "-q", "HEAD", "--", entry.relPath], { timeout: 5000 });
                } catch {
                  // ignore if unborn or newly added
                }
                try {
                  const treeCheck = await git(["ls-tree", "-z", "HEAD", "--", entry.relPath]);
                  if (/^100(?:644|755) blob [0-9a-f]+\t/.test(treeCheck.stdout)) {
                    await git(["checkout", "--no-recurse-submodules", "HEAD", "--", entry.relPath], { timeout: 5000 });
                    restoredFiles.push(entry.relPath);
                  } else if (safeUnlinkFile(absRoot, entry.relPath)) {
                    deletedFiles.push(entry.relPath);
                  }
                } catch {
                  // ignore non-blob entries
                }
              }
            } else if (safeUnlinkFile(absRoot, entry.relPath)) {
              deletedFiles.push(entry.relPath);
            }
          }
        }

        // Restore all exact pre-run dirty & untracked files captured in the checkpoint
        for (const [relPath, buf] of target.savedFiles.entries()) {
          if (isSensitiveHomePath(absRoot, relPath)) continue;
          const existing = readContainedBytes(absRoot, relPath, MAX_CHECKPOINT_FILE_BYTES);
          if (!existing || !existing.equals(buf)) {
            atomicWriteBuffer(absRoot, relPath, buf);
            if (!restoredFiles.includes(relPath)) restoredFiles.push(relPath);
          }
        }

        // Re-apply pre-existing deletions of tracked files if agent recreated them
        for (const relPath of target.preDeletedTracked) {
          if (safeUnlinkFile(absRoot, relPath)) {
            deletedFiles.push(relPath);
          }
        }

        target.summary.rolledBackAt = Date.now();
        return { ok: true, restoredFiles, deletedFiles };
      } catch (err) {
        return {
          ok: false,
          restoredFiles,
          deletedFiles,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    // Non-Git snapshot rollback
    try {
      const current = scanNonGitFiles(absRoot, target.shallowOnly);

      // Remove newly created files within the scanned scope
      for (const relPath of current.paths) {
        if (!target.preExistingPaths.has(relPath)) {
          if (safeUnlinkFile(absRoot, relPath)) {
            deletedFiles.push(relPath);
          }
        }
      }

      // Restore modified or deleted files from baseline snapshot
      for (const [relPath, buf] of target.savedFiles.entries()) {
        if (isSensitiveHomePath(absRoot, relPath)) continue;
        const nowBuf = current.files.get(relPath);
        if (!nowBuf || !nowBuf.equals(buf)) {
          atomicWriteBuffer(absRoot, relPath, buf);
          restoredFiles.push(relPath);
        }
      }

      target.summary.rolledBackAt = Date.now();
      return { ok: true, restoredFiles, deletedFiles };
    } catch (err) {
      return {
        ok: false,
        restoredFiles,
        deletedFiles,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
