import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { extractText } from "unpdf";
import type { Project, ProjectFile, RagCitation } from "../src/lib/types";
import { canonicalWorkspace, containedPath } from "./workspacePolicy";

export const SUPPORTED_RAG_TEXT_EXTS = new Set([
  ".md",
  ".markdown",
  ".txt",
  ".rst",
  ".json",
  ".yaml",
  ".yml",
  ".toml",
  ".csv",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".rs",
  ".go",
  ".java",
  ".kt",
  ".c",
  ".cpp",
  ".cc",
  ".h",
  ".hpp",
  ".css",
  ".scss",
  ".html",
  ".xml",
  ".sql",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".env.example",
]);

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "dist-electron",
  "build",
  "out",
  ".venv",
  "venv",
  "__pycache__",
  "target",
  ".next",
  ".astro",
  ".cache",
  "coverage",
  ".turbo",
]);

const MAX_TEXT_FILE_BYTES = 256 * 1024;
const MAX_PDF_FILE_BYTES = 20 * 1024 * 1024;
const MAX_FOLDER_FILES = 160;
const MAX_TOTAL_INDEX_BYTES = 4 * 1024 * 1024;
const MAX_CHUNK_CHARS = 950;
const CHUNK_OVERLAP_LINES = 3;

export interface IndexedChunk {
  id: string;
  fileId: string;
  fileName: string;
  startLine: number;
  endLine: number;
  page?: number;
  text: string;
  tokens: string[];
  nameTokens: string[];
}

/** Unicode-aware tokenizer supporting Cyrillic, Latin, snake_case, and camelCase identifiers. */
export function tokenizeForRag(input: string): string[] {
  if (!input) return [];
  // Split camelCase boundaries before lowercasing
  const separated = input.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_/\\.:-]+/g, " ");
  const matches = separated.toLowerCase().match(/\p{L}[\p{L}\p{N}]{1,}|\p{N}{2,}/gu);
  return matches ? matches : [];
}

export function chunkProjectFile(file: ProjectFile): IndexedChunk[] {
  const raw = file.content || "";
  if (!raw.trim()) return [];
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const nameTokens = tokenizeForRag(file.name);
  const chunks: IndexedChunk[] = [];

  let i = 0;
  let currentPage: number | undefined;

  while (i < lines.length) {
    const startLine = i + 1;
    let buf = "";
    let endIdx = i;
    let chunkPage = currentPage;

    while (endIdx < lines.length) {
      const line = lines[endIdx];
      const pageMatch = /^\[Page\s+(\d+)\]\s*$/.exec(line.trim());
      if (pageMatch) {
        currentPage = Number.parseInt(pageMatch[1], 10);
        if (chunkPage === undefined) chunkPage = currentPage;
      }
      const nextLen = buf.length + line.length + 1;
      if (buf.length > 0 && nextLen > MAX_CHUNK_CHARS) {
        break;
      }
      buf += (buf ? "\n" : "") + line;
      endIdx++;
      if (buf.length >= MAX_CHUNK_CHARS) break;
    }

    const trimmed = buf.trim();
    if (trimmed) {
      const endLine = Math.max(startLine, endIdx);
      chunks.push({
        id: `chk_${crypto.createHash("sha1").update(`${file.id}:${startLine}:${endLine}`).digest("hex").slice(0, 10)}`,
        fileId: file.id,
        fileName: file.name,
        startLine,
        endLine,
        page: chunkPage,
        text: trimmed,
        tokens: tokenizeForRag(trimmed),
        nameTokens,
      });
    }

    if (endIdx >= lines.length) break;
    const stepBack = Math.min(CHUNK_OVERLAP_LINES, Math.max(0, endIdx - i - 1));
    i = Math.max(i + 1, endIdx - stepBack);
  }

  return chunks;
}

export function searchProjectKnowledge(
  files: readonly ProjectFile[],
  query: string,
  topK = 5,
): RagCitation[] {
  const queryTokens = Array.from(new Set(tokenizeForRag(query)));
  if (queryTokens.length === 0 || files.length === 0) return [];

  const chunks: IndexedChunk[] = [];
  for (const f of files) {
    chunks.push(...chunkProjectFile(f));
  }
  if (chunks.length === 0) return [];

  // Build Okapi BM25 statistics
  const N = chunks.length;
  const docFreq = new Map<string, number>();
  let totalLen = 0;

  for (const ch of chunks) {
    totalLen += ch.tokens.length;
    const uniq = new Set([...ch.tokens, ...ch.nameTokens]);
    for (const tok of uniq) {
      docFreq.set(tok, (docFreq.get(tok) || 0) + 1);
    }
  }
  const avgdl = Math.max(1, totalLen / N);
  const k1 = 1.2;
  const b = 0.75;

  const scored: Array<{ chunk: IndexedChunk; score: number }> = [];

  for (const ch of chunks) {
    if (ch.tokens.length === 0) continue;
    const tfMap = new Map<string, number>();
    for (const t of ch.tokens) {
      tfMap.set(t, (tfMap.get(t) || 0) + 1);
    }
    const nameSet = new Set(ch.nameTokens);
    let score = 0;
    const docLen = ch.tokens.length;

    for (const qt of queryTokens) {
      const df = docFreq.get(qt) || 0;
      if (df === 0) continue;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const tf = tfMap.get(qt) || 0;
      if (tf > 0) {
        score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (docLen / avgdl))));
      }
      if (nameSet.has(qt)) {
        score += idf * 1.4;
      }
    }

    if (score > 0) {
      scored.push({ chunk: ch, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, topK)).map(({ chunk, score }) => ({
    id: chunk.id,
    fileId: chunk.fileId,
    fileName: chunk.fileName,
    startLine: chunk.startLine,
    endLine: chunk.endLine,
    page: chunk.page,
    score: Number(score.toFixed(3)),
    snippet: chunk.text,
  }));
}

export function buildRagContextBlock(project: Project, query: string): {
  contextBlock: string;
  citations: RagCitation[];
} {
  if (!project.files || project.files.length === 0) {
    return { contextBlock: "", citations: [] };
  }
  const totalChars = project.files.reduce((acc, f) => acc + (f.content?.length || 0), 0);
  const useRag = project.ragEnabled !== false && (totalChars > 12_000 || project.files.length > 3);

  const citations = searchProjectKnowledge(project.files, query, 6);

  if (useRag) {
    if (citations.length === 0) {
      const fallbackSummary = project.files
        .slice(0, 12)
        .map((f) => `- ${f.name} (${(f.size / 1024).toFixed(1)} KB)`)
        .join("\n");
      return {
        contextBlock: `Project knowledge index (${project.files.length} files, no direct keyword match for this turn):\n${fallbackSummary}`,
        citations: [],
      };
    }
    const blocks = citations.map((c, idx) => {
      const loc = c.page ? `${c.fileName} · p.${c.page}` : `${c.fileName}:L${c.startLine}-L${c.endLine}`;
      return `[#${idx + 1} Source: ${loc}]\n${c.snippet}`;
    });
    return {
      contextBlock:
        "Retrieved local project knowledge snippets (cite sources as [file:Lstart-Lend] or [file · p.N] when answering):\n\n" +
        blocks.join("\n\n---\n\n"),
      citations,
    };
  }

  // Small project (<= 3 tiny files & <= 12K chars): include full files directly AND still surface BM25 citations
  const filesBlock = project.files
    .map((f) => `--- File: ${f.name} ---\n${f.content.slice(0, 12_000)}`)
    .join("\n\n");
  return {
    contextBlock: `Project knowledge files:\n${filesBlock}`,
    citations,
  };
}

export async function readProjectDocumentFile(filePath: string): Promise<{ name: string; content: string; size: number } | null> {
  const abs = path.resolve(filePath);
  const stat = fs.lstatSync(abs);
  if (!stat.isFile()) return null;
  const ext = path.extname(abs).toLowerCase();

  if (ext === ".pdf") {
    if (stat.size > MAX_PDF_FILE_BYTES) {
      throw new Error(`PDF exceeds 20 MB limit: ${path.basename(abs)}`);
    }
    const bytes = new Uint8Array(fs.readFileSync(abs));
    const parsed = await extractText(bytes, { mergePages: false });
    const pages = Array.isArray(parsed.text) ? parsed.text : [String(parsed.text || "")];
    const formatted = pages
      .map((pageText, idx) => `[Page ${idx + 1}]\n${String(pageText || "").trim()}`)
      .filter((p) => p.length > 10)
      .join("\n\n")
      .slice(0, 200_000);
    if (!formatted.trim()) return null;
    return {
      name: path.basename(abs),
      content: formatted,
      size: Buffer.byteLength(formatted, "utf-8"),
    };
  }

  if (!SUPPORTED_RAG_TEXT_EXTS.has(ext) && stat.size > MAX_TEXT_FILE_BYTES) {
    return null;
  }
  const rawBuf = fs.readFileSync(abs);
  // Skip binary files containing NUL bytes
  const probeLen = Math.min(rawBuf.length, 4096);
  for (let i = 0; i < probeLen; i++) {
    if (rawBuf[i] === 0) return null;
  }
  const content = rawBuf.subarray(0, MAX_TEXT_FILE_BYTES).toString("utf-8");
  if (!content.trim()) return null;
  return {
    name: path.basename(abs),
    content,
    size: Buffer.byteLength(content, "utf-8"),
  };
}

export async function importProjectFolder(folderPath: string): Promise<{
  canonicalDir: string;
  files: Array<Omit<ProjectFile, "id" | "addedAt">>;
  skippedCount: number;
}> {
  const canonicalDir = canonicalWorkspace(folderPath);
  const collected: Array<Omit<ProjectFile, "id" | "addedAt">> = [];
  let skippedCount = 0;
  let totalBytes = 0;

  const queue: string[] = [canonicalDir];
  while (queue.length > 0 && collected.length < MAX_FOLDER_FILES && totalBytes < MAX_TOTAL_INDEX_BYTES) {
    const cur = queue.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const ent of entries) {
      if (collected.length >= MAX_FOLDER_FILES || totalBytes >= MAX_TOTAL_INDEX_BYTES) break;
      if (ent.name.startsWith(".") && ent.name !== ".env.example") continue;
      if (ent.isSymbolicLink()) {
        skippedCount++;
        continue;
      }
      const fullPath = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        if (IGNORED_DIRS.has(ent.name)) continue;
        queue.push(fullPath);
        continue;
      }
      if (!ent.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (ext !== ".pdf" && !SUPPORTED_RAG_TEXT_EXTS.has(ext)) {
        skippedCount++;
        continue;
      }
      try {
        const safePath = containedPath(canonicalDir, fullPath, { type: "file", allowSymlinks: false });
        const doc = await readProjectDocumentFile(safePath);
        if (!doc) {
          skippedCount++;
          continue;
        }
        if (totalBytes + doc.size > MAX_TOTAL_INDEX_BYTES) {
          skippedCount++;
          continue;
        }
        const relName = path.relative(canonicalDir, safePath).replace(/\\/g, "/");
        collected.push({
          name: relName,
          path: safePath,
          content: doc.content,
          size: doc.size,
        });
        totalBytes += doc.size;
      } catch {
        skippedCount++;
      }
    }
  }

  return { canonicalDir, files: collected, skippedCount };
}
