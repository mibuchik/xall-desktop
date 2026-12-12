import type { AppLanguage, DiffReviewComment } from "./types";

export interface ParsedDiffLine {
  index: number;
  filePath: string;
  kind: "add" | "del" | "ctx" | "hunk" | "meta";
  oldLine: number | null;
  newLine: number | null;
  text: string;
  commentable: boolean;
}

export function parseUnifiedDiffLines(
  rawDiff: string,
  fallbackFilePath = "",
): ParsedDiffLine[] {
  if (!rawDiff) return [];
  const rawLines = rawDiff.split("\n");
  const out: ParsedDiffLine[] = [];

  let currentFile = fallbackFilePath;
  let oldNum = 0;
  let newNum = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const diffMatch = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
    if (diffMatch) {
      currentFile = diffMatch[2];
      out.push({
        index: i,
        filePath: currentFile,
        kind: "hunk",
        oldLine: null,
        newLine: null,
        text: line,
        commentable: false,
      });
      continue;
    }

    if (line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("index ") || line.startsWith("new file ") || line.startsWith("deleted file ")) {
      out.push({
        index: i,
        filePath: currentFile,
        kind: "meta",
        oldLine: null,
        newLine: null,
        text: line,
        commentable: false,
      });
      continue;
    }

    const hunkMatch = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunkMatch) {
      oldNum = Number(hunkMatch[1]);
      newNum = Number(hunkMatch[2]);
      out.push({
        index: i,
        filePath: currentFile,
        kind: "hunk",
        oldLine: null,
        newLine: null,
        text: line,
        commentable: false,
      });
      continue;
    }

    if (line.startsWith("+")) {
      const assignedNew = newNum > 0 ? newNum : 1;
      newNum = assignedNew + 1;
      out.push({
        index: i,
        filePath: currentFile,
        kind: "add",
        oldLine: null,
        newLine: assignedNew,
        text: line,
        commentable: Boolean(currentFile),
      });
      continue;
    }

    if (line.startsWith("-")) {
      const assignedOld = oldNum > 0 ? oldNum : 1;
      oldNum = assignedOld + 1;
      out.push({
        index: i,
        filePath: currentFile,
        kind: "del",
        oldLine: assignedOld,
        newLine: null,
        text: line,
        commentable: Boolean(currentFile),
      });
      continue;
    }

    const assignedOld = oldNum > 0 ? oldNum : null;
    const assignedNew = newNum > 0 ? newNum : null;
    if (oldNum > 0) oldNum += 1;
    if (newNum > 0) newNum += 1;
    out.push({
      index: i,
      filePath: currentFile,
      kind: "ctx",
      oldLine: assignedOld,
      newLine: assignedNew,
      text: line,
      commentable: Boolean(currentFile && (assignedNew !== null || assignedOld !== null)),
    });
  }

  return out;
}

export function buildReviewFixPrompt(
  comments: readonly DiffReviewComment[],
  language: AppLanguage,
): { prompt: string; files: string[] } {
  const files = Array.from(new Set(comments.map((c) => c.filePath).filter(Boolean)));
  const header =
    language === "ru"
      ? "Исправь следующие замечания из ревью diff. Внеси точечные правки, сохрани стиль кода и подтверди сборкой/тестами:"
      : "Address the following inline diff review comments with clean, focused edits and verify with build/tests:";

  const items = comments.map((c, idx) => {
    const loc = `${c.filePath}:${c.lineNumber}${c.side === "old" ? " (removed line)" : ""}`;
    const snippet = c.codeLine.trim().slice(0, 140);
    return `${idx + 1}. \`${loc}\`${snippet ? ` — code: \`${snippet}\`` : ""}\n   Review comment: ${c.comment.trim()}`;
  });

  return {
    prompt: `${header}\n\n${items.join("\n\n")}`,
    files,
  };
}
