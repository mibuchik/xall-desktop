import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { CodeFileNode, CodeGitState, CodeRunEvent, EffortLevel } from "../src/lib/types";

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
      .slice(0, 120);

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
    const { stdout: diffOut } = await execFileAsync("git", ["diff"], {
      cwd: dir,
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return {
      isGitRepo: true,
      branch: branchOut.trim(),
      statusLines: statusOut
        .split("\n")
        .map((l) => l.trimEnd())
        .filter(Boolean),
      diff: diffOut,
    };
  } catch {
    return { isGitRepo: false, branch: "", statusLines: [], diff: "" };
  }
}

export class CodeAgentRunner {
  private active = new Map<string, ChildProcessWithoutNullStreams>();

  private resolveXallBin(): string {
    return process.env.XALL_BIN || path.join(os.homedir(), ".local", "bin", "xall");
  }

  startRun(params: {
    runId: string;
    dir: string;
    prompt: string;
    modelSpec: string;
    effort: EffortLevel;
    megaThink: boolean;
    onEvent: (ev: CodeRunEvent) => void;
  }): void {
    const { runId, dir, prompt, modelSpec, effort, megaThink, onEvent } = params;
    const bin = this.resolveXallBin();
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
      "--effort",
      effort,
      ...(megaThink ? ["--mega-think"] : []),
      "-m",
      modelSpec,
      prompt,
    ];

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
