import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  SkillInstallScope,
  StoreMarketplaceManifest,
  StoreSkillItem,
} from "../src/lib/types";

export const DEFAULT_SKILLS_REPO = "mibuchik/xall-skills";
export const DEFAULT_SKILLS_BRANCH = "main";

const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const BRANCH_RE = /^[A-Za-z0-9_./-]+$/;
const SKILL_ID_RE = /^[a-z0-9][a-z0-9-_]*$/;

export type BinaryFetcher = (url: string) => Promise<{ ok: boolean; status: number; bytes: Uint8Array }>;

async function defaultBinaryFetcher(
  url: string,
  noCache = false,
): Promise<{ ok: boolean; status: number; bytes: Uint8Array }> {
  const resp = await fetch(url, {
    headers: { Accept: "application/octet-stream, application/json, text/plain" },
    cache: noCache ? "no-store" : "default",
    signal: AbortSignal.timeout(15_000),
  });
  const buf = new Uint8Array(await resp.arrayBuffer());
  return { ok: resp.ok, status: resp.status, bytes: buf };
}

export function normalizeRepoSpec(repo?: string): string {
  const clean = (repo || DEFAULT_SKILLS_REPO)
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");
  if (!REPO_RE.test(clean) || clean.includes("..")) {
    throw new Error(`Invalid GitHub repository spec: '${repo}' (expected 'owner/repo')`);
  }
  return clean;
}

export function normalizeBranch(branch?: string): string {
  const clean = (branch || DEFAULT_SKILLS_BRANCH).trim();
  if (!BRANCH_RE.test(clean) || clean.includes("..")) {
    throw new Error(`Invalid GitHub branch ref: '${branch}'`);
  }
  return clean;
}

export function validateSkillId(skillId: string): string {
  const clean = (skillId || "").trim();
  if (!SKILL_ID_RE.test(clean) || clean.length > 96) {
    throw new Error(`Invalid skill ID: '${skillId}'`);
  }
  return clean;
}

export function resolveSafeSubpath(rootDir: string, relPath: string): string {
  if (!relPath || relPath.includes("\0") || relPath.includes("\\") || relPath.startsWith("/")) {
    throw new Error(`Unsafe relative path: '${relPath}'`);
  }
  const normalized = path.posix.normalize(relPath);
  if (normalized === "." || normalized === ".." || normalized.startsWith("../")) {
    throw new Error(`Path traversal rejected: '${relPath}'`);
  }
  const rootAbs = path.resolve(rootDir);
  const fullAbs = path.resolve(rootAbs, normalized);
  if (fullAbs !== rootAbs && !fullAbs.startsWith(rootAbs + path.sep)) {
    throw new Error(`Path escapes target root: '${relPath}'`);
  }
  return fullAbs;
}

export function resolveInstallBaseDir(
  scope: SkillInstallScope,
  workspaceDir?: string,
  globalSkillsDir?: string,
): string {
  if (scope === "repo") {
    if (!workspaceDir || !fs.existsSync(workspaceDir)) {
      throw new Error("Active repository folder is required for workspace-scoped skill install.");
    }
    return path.join(path.resolve(workspaceDir), ".agents", "skills");
  }
  return path.resolve(globalSkillsDir || path.join(os.homedir(), ".agents", "skills"));
}

function buildRawGithubUrl(repo: string, branch: string, relPath: string): string {
  const cleanRel = relPath.replace(/^\/+/, "");
  const encodedPath = cleanRel
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${encodedPath}`;
}

export class SkillStoreClient {
  private cache = new Map<string, { at: number; data: StoreMarketplaceManifest }>();
  private readonly ttlMs = 120_000;

  async fetchMarketplace(params: {
    repo?: string;
    branch?: string;
    force?: boolean;
    fetcher?: BinaryFetcher;
  }): Promise<StoreMarketplaceManifest> {
    const repo = normalizeRepoSpec(params.repo);
    const branch = normalizeBranch(params.branch);
    const cacheKey = `${repo}@${branch}`;
    const cached = this.cache.get(cacheKey);
    if (!params.force && cached && Date.now() - cached.at < this.ttlMs) {
      return cached.data;
    }

    const baseUrl = buildRawGithubUrl(repo, branch, "marketplace.json");
    const url = params.force ? `${baseUrl}?t=${Date.now()}` : baseUrl;
    const res = params.fetcher
      ? await params.fetcher(url)
      : await defaultBinaryFetcher(url, Boolean(params.force));
    if (!res.ok) {
      throw new Error(`Failed to fetch skills registry (${res.status}) from ${repo}@${branch}`);
    }
    const text = new TextDecoder("utf-8").decode(res.bytes);
    const parsed = JSON.parse(text) as StoreMarketplaceManifest;
    if (!parsed || !Array.isArray(parsed.skills) || !Array.isArray(parsed.categories)) {
      throw new Error("Invalid marketplace.json schema in skills registry.");
    }
    this.cache.set(cacheKey, { at: Date.now(), data: parsed });
    return parsed;
  }

  async previewSkill(params: {
    repo?: string;
    branch?: string;
    skillPath: string;
    fetcher?: BinaryFetcher;
  }): Promise<{ content: string }> {
    const repo = normalizeRepoSpec(params.repo);
    const branch = normalizeBranch(params.branch);
    const safeSkillPath = params.skillPath.replace(/^\/+/, "").replace(/\/+$/, "");
    if (!safeSkillPath || safeSkillPath.includes("..") || safeSkillPath.includes("\\")) {
      throw new Error(`Unsafe skill path: '${params.skillPath}'`);
    }
    const fetcher = params.fetcher || defaultBinaryFetcher;
    const url = buildRawGithubUrl(repo, branch, `${safeSkillPath}/SKILL.md`);
    const res = await fetcher(url);
    if (!res.ok) {
      throw new Error(`Failed to load SKILL.md preview (HTTP ${res.status})`);
    }
    const content = new TextDecoder("utf-8").decode(res.bytes).slice(0, 128_000);
    return { content };
  }

  async installSkill(params: {
    repo?: string;
    branch?: string;
    skill: StoreSkillItem;
    scope: SkillInstallScope;
    workspaceDir?: string;
    globalSkillsDir?: string;
    fetcher?: BinaryFetcher;
  }): Promise<{ ok: boolean; installedDir?: string; error?: string }> {
    try {
      const repo = normalizeRepoSpec(params.repo);
      const branch = normalizeBranch(params.branch);
      const skillId = validateSkillId(params.skill.id);
      const safeSkillPath = params.skill.path.replace(/^\/+/, "").replace(/\/+$/, "");
      if (!safeSkillPath || safeSkillPath.includes("..") || safeSkillPath.includes("\\")) {
        throw new Error(`Invalid skill path in manifest: '${params.skill.path}'`);
      }

      const files = Array.isArray(params.skill.files) ? params.skill.files : [];
      if (files.length === 0 || !files.some((f) => f.path === "SKILL.md")) {
        throw new Error(`Skill '${skillId}' manifest is missing SKILL.md`);
      }

      const baseDir = resolveInstallBaseDir(params.scope, params.workspaceDir, params.globalSkillsDir);
      fs.mkdirSync(baseDir, { recursive: true });
      const targetDir = resolveSafeSubpath(baseDir, skillId);

      // Stage all downloaded & SHA-256 verified files into an isolated sibling temp directory first
      const stagingDir = path.join(baseDir, `.tmp-${skillId}-${crypto.randomBytes(4).toString("hex")}`);
      fs.mkdirSync(stagingDir, { recursive: true });

      const fetcher = params.fetcher || defaultBinaryFetcher;
      try {
        for (const f of files) {
          const destPath = resolveSafeSubpath(stagingDir, f.path);
          const url = buildRawGithubUrl(repo, branch, `${safeSkillPath}/${f.path}`);
          const res = await fetcher(url);
          if (!res.ok) {
            throw new Error(`Download failed for ${f.path} (HTTP ${res.status})`);
          }
          if (f.sha256) {
            const actualHash = crypto.createHash("sha256").update(res.bytes).digest("hex");
            if (actualHash !== f.sha256.toLowerCase()) {
              throw new Error(`Integrity mismatch (SHA-256) for ${skillId}/${f.path}`);
            }
          }
          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          fs.writeFileSync(destPath, res.bytes);
        }

        // Write installation metadata for version & update tracking
        const meta = {
          id: skillId,
          version: params.skill.version || "1.0.0",
          repo,
          branch,
          installedAt: Date.now(),
          files: files.map((f) => ({ path: f.path, sha256: f.sha256 })),
        };
        fs.writeFileSync(
          path.join(stagingDir, ".xall-store.json"),
          JSON.stringify(meta, null, 2),
          { encoding: "utf-8", mode: 0o600 },
        );

        // Atomic replace of existing directory (if symlink or directory exists)
        if (fs.existsSync(targetDir)) {
          fs.rmSync(targetDir, { recursive: true, force: true });
        }
        fs.renameSync(stagingDir, targetDir);
        return { ok: true, installedDir: targetDir };
      } catch (err) {
        fs.rmSync(stagingDir, { recursive: true, force: true });
        throw err;
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  uninstallSkill(params: {
    skillId: string;
    scope: SkillInstallScope;
    workspaceDir?: string;
    globalSkillsDir?: string;
  }): { ok: boolean; error?: string } {
    try {
      const skillId = validateSkillId(params.skillId);
      const baseDir = resolveInstallBaseDir(params.scope, params.workspaceDir, params.globalSkillsDir);
      const targetDir = resolveSafeSubpath(baseDir, skillId);
      if (!fs.existsSync(targetDir)) {
        return { ok: true };
      }
      fs.rmSync(targetDir, { recursive: true, force: true });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
