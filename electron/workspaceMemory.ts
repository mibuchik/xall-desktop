import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { WorkspaceInstructionsSnapshot } from "../src/lib/types";
import { containedPath, lstatIfPresent, openContainedFile } from "./workspacePolicy";

const MAX_REPO_INSTRUCTIONS_BYTES = 64 * 1024;
const MAX_GLOBAL_INSTRUCTIONS_BYTES = 32 * 1024;

export function resolveGlobalInstructionsPath(overridePath?: string): string {
  if (overridePath) return path.resolve(overridePath);
  if (process.platform === "win32") {
    const base = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(base, "xall", "AGENTS.md");
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(xdg, "xall", "AGENTS.md");
}

function readRegularUtf8File(filePath: string, maxBytes: number): { exists: boolean; content: string } {
  try {
    const st = fs.lstatSync(filePath);
    if (!st.isFile()) return { exists: false, content: "" };
    const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
    const fd = fs.openSync(filePath, flags);
    try {
      const info = fs.fstatSync(fd);
      if (!info.isFile()) return { exists: false, content: "" };
      const buf = Buffer.alloc(Math.min(info.size, maxBytes));
      const read = fs.readSync(fd, buf, 0, buf.length, 0);
      return { exists: true, content: buf.toString("utf-8", 0, read) };
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return { exists: false, content: "" };
  }
}

function readContainedText(rootDir: string, relPath: string, maxBytes: number): string | null {
  try {
    const fd = openContainedFile(rootDir, relPath);
    try {
      const { size } = fs.fstatSync(fd);
      const buf = Buffer.alloc(Math.min(size, maxBytes));
      const read = fs.readSync(fd, buf, 0, buf.length, 0);
      return buf.toString("utf-8", 0, read);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

export function readWorkspaceInstructions(
  dir: string,
  globalPathOverride?: string,
): WorkspaceInstructionsSnapshot {
  const workspaceDir = dir ? path.resolve(dir) : "";
  const repoPath = workspaceDir ? path.join(workspaceDir, "AGENTS.md") : "";
  const globalPath = resolveGlobalInstructionsPath(globalPathOverride);

  let repoExists = false;
  let repoContent = "";
  if (workspaceDir) {
    const content = readContainedText(workspaceDir, "AGENTS.md", MAX_REPO_INSTRUCTIONS_BYTES);
    if (content !== null) {
      repoExists = true;
      repoContent = content;
    }
  }

  const globalRead = readRegularUtf8File(globalPath, MAX_GLOBAL_INSTRUCTIONS_BYTES);
  const parts: string[] = [];
  if (globalRead.exists && globalRead.content.trim()) {
    parts.push(`[Global Instructions (${globalPath})]\n${globalRead.content.trim()}`);
  }
  if (repoExists && repoContent.trim()) {
    parts.push(`[Workspace Instructions (${repoPath})]\n${repoContent.trim()}`);
  }

  return {
    workspaceDir,
    repoPath,
    repoExists,
    repoContent,
    globalPath,
    globalExists: globalRead.exists,
    globalContent: globalRead.content,
    combined: parts.join("\n\n"),
  };
}

function atomicWriteUtf8(targetPath: string, content: string, mode?: number): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const temp = path.join(dir, `.xall-agents-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, content, { encoding: "utf-8", flag: "wx", mode });
    fs.renameSync(temp, targetPath);
  } finally {
    if (lstatIfPresent(temp)?.isFile()) {
      try {
        fs.unlinkSync(temp);
      } catch {
        // ignore cleanup error
      }
    }
  }
}

export function saveWorkspaceInstructions(
  dir: string,
  content: string,
  scope: "repo" | "global" = "repo",
  globalPathOverride?: string,
): WorkspaceInstructionsSnapshot {
  if (typeof content !== "string") {
    throw new Error("Instructions content must be a string");
  }
  const normalized = content.replace(/\r\n/g, "\n");
  const byteLen = Buffer.byteLength(normalized, "utf-8");
  const limit = scope === "global" ? MAX_GLOBAL_INSTRUCTIONS_BYTES : MAX_REPO_INSTRUCTIONS_BYTES;
  if (byteLen > limit) {
    throw new Error(`AGENTS.md exceeds maximum size of ${Math.round(limit / 1024)} KB`);
  }

  if (scope === "global") {
    const globalPath = resolveGlobalInstructionsPath(globalPathOverride);
    const parent = path.dirname(globalPath);
    fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
    atomicWriteUtf8(globalPath, normalized, 0o600);
    return readWorkspaceInstructions(dir, globalPathOverride);
  }

  const root = path.resolve(dir);
  const destination = containedPath(root, "AGENTS.md", { type: "file", allowMissing: true });
  atomicWriteUtf8(destination, normalized);
  return readWorkspaceInstructions(root, globalPathOverride);
}

const SKIP_INIT_DIRS = new Set([
  ".git",
  "node_modules",
  ".venv",
  "__pycache__",
  "dist",
  "dist-electron",
  "build",
  "target",
  ".next",
  ".turbo",
]);

function parseMakefileTargets(content: string): string[] {
  const targets: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const m = /^([a-zA-Z0-9][a-zA-Z0-9_-]*):(?!=)/.exec(line);
    if (m && !targets.includes(m[1])) {
      targets.push(m[1]);
      if (targets.length >= 10) break;
    }
  }
  return targets;
}

export function generateInitialAgentsMd(dir: string): string {
  const root = path.resolve(dir);
  const projectName = path.basename(root) || "workspace";
  const stacks: string[] = [];
  const commands: string[] = [];
  const keyFiles: string[] = [];

  // 1. Top-level directory scan
  const topDirs: string[] = [];
  const topFiles: string[] = [];
  try {
    const safeRoot = containedPath(root, root, { type: "directory" });
    const entries = fs.readdirSync(safeRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (SKIP_INIT_DIRS.has(entry.name)) continue;
      if (entry.name.startsWith(".") && entry.name !== ".github") continue;
      if (entry.isDirectory()) topDirs.push(`${entry.name}/`);
      else if (entry.isFile()) topFiles.push(entry.name);
    }
  } catch {
    // ignore unreadable workspace
  }

  // 2. Inspect Node / TypeScript / Bun manifest
  const pkgRaw = readContainedText(root, "package.json", 64_000);
  let detectedName = projectName;
  let detectedDesc = "";
  if (pkgRaw) {
    keyFiles.push("package.json");
    try {
      const pkg = JSON.parse(pkgRaw) as {
        name?: string;
        description?: string;
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      if (pkg.name) detectedName = pkg.name;
      if (pkg.description) detectedDesc = pkg.description;

      const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      const runner = topFiles.includes("bun.lock") || topFiles.includes("bun.lockb")
        ? "bun run"
        : topFiles.includes("pnpm-lock.yaml")
          ? "pnpm"
          : topFiles.includes("yarn.lock")
            ? "yarn"
            : "npm run";

      const jsStack: string[] = [];
      if ("typescript" in allDeps) jsStack.push("TypeScript");
      if ("react" in allDeps) jsStack.push("React");
      if ("electron" in allDeps) jsStack.push("Electron");
      if ("next" in allDeps) jsStack.push("Next.js");
      if ("vite" in allDeps) jsStack.push("Vite");
      if ("astro" in allDeps) jsStack.push("Astro");
      if ("tailwindcss" in allDeps) jsStack.push("Tailwind CSS");
      if ("vitest" in allDeps) jsStack.push("Vitest");
      stacks.push(jsStack.length > 0 ? `Node/JS (${jsStack.join(", ")})` : "Node.js / JavaScript");

      const importantScripts = ["dev", "build", "typecheck", "lint", "test", "check"];
      const scripts = pkg.scripts || {};
      for (const name of importantScripts) {
        if (scripts[name]) {
          commands.push(`- \`${runner} ${name}\` — \`${scripts[name]}\``);
        }
      }
      for (const [name, script] of Object.entries(scripts)) {
        if (!importantScripts.includes(name) && commands.length < 10) {
          commands.push(`- \`${runner} ${name}\` — \`${script}\``);
        }
      }
    } catch {
      stacks.push("Node.js");
    }
  }

  // 3. Inspect Python manifest
  const pyprojectRaw = readContainedText(root, "pyproject.toml", 64_000);
  if (pyprojectRaw) {
    keyFiles.push("pyproject.toml");
    const nameMatch = /^name\s*=\s*["']([^"']+)["']/m.exec(pyprojectRaw);
    if (nameMatch && detectedName === projectName) detectedName = nameMatch[1];
    const pyTools: string[] = ["Python"];
    if (/fastapi/i.test(pyprojectRaw)) pyTools.push("FastAPI");
    if (/pytest/i.test(pyprojectRaw)) pyTools.push("pytest");
    if (/ruff/i.test(pyprojectRaw)) pyTools.push("ruff");
    stacks.push(pyTools.join(" / "));
    if (/pytest/i.test(pyprojectRaw)) commands.push("- `pytest` — run Python test suite");
    if (/ruff/i.test(pyprojectRaw)) commands.push("- `ruff check .` — lint Python code");
  }

  // 4. Inspect Rust manifest
  const cargoRaw = readContainedText(root, "Cargo.toml", 32_000);
  if (cargoRaw) {
    keyFiles.push("Cargo.toml");
    stacks.push("Rust (Cargo)");
    commands.push("- `cargo test` — run Rust tests");
    commands.push("- `cargo clippy --all-targets` — static analysis");
  }

  // 5. Inspect Go manifest
  const goModRaw = readContainedText(root, "go.mod", 32_000);
  if (goModRaw) {
    keyFiles.push("go.mod");
    stacks.push("Go");
    commands.push("- `go test -race ./...` — run Go tests with race detector");
  }

  // 6. Inspect Makefile
  const makeRaw = readContainedText(root, "Makefile", 32_000);
  if (makeRaw) {
    keyFiles.push("Makefile");
    const targets = parseMakefileTargets(makeRaw);
    if (targets.length > 0) {
      commands.push(`- Makefile targets: ${targets.map((t) => `\`make ${t}\``).join(", ")}`);
    }
  }

  // 7. README summary line if description missing
  if (!detectedDesc) {
    const readmeRaw = readContainedText(root, "README.md", 8_000);
    if (readmeRaw) {
      keyFiles.push("README.md");
      const para = readmeRaw
        .split(/\r?\n\r?\n/)
        .map((p) => p.trim())
        .find((p) => p && !p.startsWith("#") && !p.startsWith("![") && !p.startsWith("<"));
      if (para) {
        detectedDesc = para.replace(/\s+/g, " ").slice(0, 220);
      }
    }
  }

  const lines: string[] = [
    `# AGENTS.md — ${detectedName}`,
    "",
    "## Project Overview",
    detectedDesc || `Workspace \`${detectedName}\` managed with XaLL Desktop.`,
    stacks.length > 0 ? `- **Detected stack:** ${stacks.join("; ")}` : "- **Detected stack:** General workspace",
    keyFiles.length > 0 ? `- **Key manifests:** ${keyFiles.map((f) => `\`${f}\``).join(", ")}` : "",
    "",
    "## Directory Layout",
    topDirs.length > 0
      ? topDirs.slice(0, 16).map((d) => `- \`${d}\``).join("\n")
      : "- Root-level workspace files (no major subdirectories detected).",
    "",
    "## Build, Lint & Test Commands",
    commands.length > 0
      ? commands.join("\n")
      : "- Document your build, lint, and test commands here so the agent verifies every change.",
    "",
    "## Engineering Guardrails",
    "- Read relevant source files before editing; keep diffs focused and avoid unrelated refactors.",
    "- Run typecheck, linter, and test suite after making changes and report actual results.",
    "- Never hardcode secrets, API keys, or credentials into tracked files.",
    "- Prefer atomic, reversible edits and update documentation/tests when changing behavior.",
    "",
  ];

  return lines.filter((line, idx, arr) => !(line === "" && arr[idx - 1] === "")).join("\n");
}
