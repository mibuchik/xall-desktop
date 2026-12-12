import os from "node:os";
import path from "node:path";
import type { PermissionMode } from "../src/lib/types";

export const PERMISSION_MODES: readonly PermissionMode[] = [
  "read-only",
  "workspace-write",
  "full-auto",
];

export const SENSITIVE_HOME_REL_PATHS: readonly string[] = [
  ".ssh",
  ".gnupg",
  ".config",
  ".npmrc",
  ".aws",
  ".kube",
  ".docker",
  ".cache/huggingface",
  ".local/share/xall-desktop",
  ".local/share/xall-api",
  ".netrc",
  ".git-credentials",
  ".pypirc",
  ".env",
  ".bash_history",
  ".zsh_history",
  ".mozilla",
  ".config/chromium",
  ".config/google-chrome",
];

export function isPermissionMode(value: unknown): value is PermissionMode {
  return value === "read-only" || value === "workspace-write" || value === "full-auto";
}

export function normalizePermissionMode(value: unknown, fallback: PermissionMode = "workspace-write"): PermissionMode {
  return isPermissionMode(value) ? value : fallback;
}

export function isHomeDir(dir: string, homeOverride?: string): boolean {
  if (!dir) return false;
  const resolved = path.resolve(dir);
  const home = path.resolve(homeOverride || os.homedir());
  return process.platform === "win32"
    ? resolved.toLowerCase() === home.toLowerCase()
    : resolved === home;
}

export function isSensitiveHomePath(rootDir: string, relPath: string, homeOverride?: string): boolean {
  if (!isHomeDir(rootDir, homeOverride)) return false;
  const norm = relPath
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  if (!norm) return false;
  const cmpNorm = process.platform === "win32" ? norm.toLowerCase() : norm;
  return SENSITIVE_HOME_REL_PATHS.some((blocked) => {
    const cmpBlocked = process.platform === "win32" ? blocked.toLowerCase() : blocked;
    return cmpNorm === cmpBlocked || cmpNorm.startsWith(`${cmpBlocked}/`);
  });
}

export interface ResolvedPermissionPlan {
  mode: PermissionMode;
  isHomeWorkspace: boolean;
  cliAgent?: "plan";
  allowShell: boolean;
  allowCheckpoints: boolean;
  effectiveWorktree: boolean;
  requiresHomeFullAutoApproval: boolean;
  promptGuard: string;
}

export function resolvePermissionPlan(params: {
  mode?: PermissionMode;
  dir: string;
  isGitRepo: boolean;
  requestedWorktree?: boolean;
  homeOverride?: string;
}): ResolvedPermissionPlan {
  const mode = normalizePermissionMode(params.mode);
  const isHomeWorkspace = isHomeDir(params.dir, params.homeOverride);

  const sensitiveList = SENSITIVE_HOME_REL_PATHS.map((p) => `~/${p}`).join(", ");
  const homeBlockNotice = isHomeWorkspace
    ? [
        `- HOME DIRECTORY PROTECTION ACTIVE (${params.dir}): NEVER read, edit, move, or delete sensitive user files or credential stores: ${sensitiveList}.`,
        "- Only touch files explicitly requested by the user inside their project or target folder.",
      ].join("\n")
    : "";

  if (mode === "read-only") {
    return {
      mode,
      isHomeWorkspace,
      cliAgent: "plan",
      allowShell: false,
      allowCheckpoints: false,
      effectiveWorktree: false,
      requiresHomeFullAutoApproval: false,
      promptGuard: [
        "[XaLL Execution Policy: READ-ONLY]",
        "- You are strictly limited to reading, searching, analyzing, reviewing, and planning.",
        "- NEVER modify, create, rename, or delete any file, and NEVER run mutating shell or git commands.",
        homeBlockNotice,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  if (mode === "full-auto") {
    const effectiveWorktree = isHomeWorkspace
      ? Boolean(params.isGitRepo && params.requestedWorktree)
      : Boolean(params.isGitRepo && (params.requestedWorktree ?? true));

    return {
      mode,
      isHomeWorkspace,
      allowShell: true,
      allowCheckpoints: true,
      effectiveWorktree,
      requiresHomeFullAutoApproval: isHomeWorkspace,
      promptGuard: [
        isHomeWorkspace
          ? "[XaLL Execution Policy: FULL-AUTO (HOME DIRECTORY — SENSITIVE PATHS LOCKED)]"
          : "[XaLL Execution Policy: FULL-AUTO]",
        "- Execute end-to-end inside the active workspace, verify changes with tests/build checks, and keep edits minimal and reversible.",
        effectiveWorktree
          ? "- Running in isolated Git worktree mode for safety."
          : "- Running directly in the workspace (non-Git or worktree disabled); be careful not to overwrite unrelated files.",
        homeBlockNotice,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  // Default: workspace-write
  return {
    mode: "workspace-write",
    isHomeWorkspace,
    allowShell: true,
    allowCheckpoints: true,
    effectiveWorktree: Boolean(params.requestedWorktree && params.isGitRepo),
    requiresHomeFullAutoApproval: false,
    promptGuard: [
      "[XaLL Execution Policy: WORKSPACE-WRITE]",
      "- Restrict all file reads and writes strictly to the active workspace directory.",
      "- Avoid destructive operations (rm -rf, git reset --hard, force pushes) unless explicitly requested.",
      homeBlockNotice,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export function formatHomeFullAutoApprovalDetail(dir: string): string {
  const sampleProtected = SENSITIVE_HOME_REL_PATHS.slice(0, 10)
    .map((p) => `~/${p}`)
    .join(", ");
  return [
    `Workspace: ${dir}`,
    "",
    "You selected Full-Auto mode inside your Home directory (~).",
    "• Non-Git home directory runs automatically without Git worktree isolation.",
    `• Sensitive dotfiles remain strictly protected (${sampleProtected}, etc.).`,
    "• A bounded pre-run checkpoint will be recorded where possible, but prefer opening a dedicated project folder for large changes.",
  ].join("\n");
}
