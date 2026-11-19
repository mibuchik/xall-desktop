import type { AppTheme, ArtifactItem, ChatMessage } from "./types";

const XALL_ARTIFACT_RE =
  /<xall-artifact\s+([^>]+)>([\s\S]*?)(?:<\/xall-artifact>|$)/gi;

const FENCE_RE = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;

function parseAttrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9_-]+)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(raw)) !== null) {
    out[m[1].toLowerCase()] = m[2];
  }
  return out;
}

function normalizeKind(rawType: string, lang: string): ArtifactItem["kind"] {
  const t = (rawType || lang || "").toLowerCase();
  if (t === "html" || t === "text/html" || t === "htm") return "html";
  if (t === "svg" || t === "image/svg+xml") return "svg";
  if (t === "mermaid") return "mermaid";
  if (t === "markdown" || t === "md") return "markdown";
  return "code";
}

function defaultTitleFor(kind: ArtifactItem["kind"], lang: string, index: number): string {
  if (kind === "html") return `Interactive HTML Preview ${index > 1 ? index : ""}`.trim();
  if (kind === "svg") return `Vector Graphic ${index > 1 ? index : ""}`.trim();
  if (kind === "mermaid") return `Architecture Diagram ${index > 1 ? index : ""}`.trim();
  if (kind === "markdown") return `Document ${index > 1 ? index : ""}`.trim();
  const label = lang ? lang.toUpperCase() : "Code";
  return `${label} Module ${index > 1 ? index : ""}`.trim();
}

export function extractArtifactsFromMessage(
  messageId: string,
  content: string,
  versionCounters: Map<string, number>,
): { cleanMarkdown: string; artifacts: ArtifactItem[] } {
  const artifacts: ArtifactItem[] = [];
  let explicitCount = 0;

  // 1. Extract explicit <xall-artifact ...> blocks and strip them from prose
  const withoutExplicit = content.replace(XALL_ARTIFACT_RE, (_match, rawAttrs: string, body: string) => {
    explicitCount += 1;
    const attrs = parseAttrs(rawAttrs);
    const kind = normalizeKind(attrs.type || "", attrs.language || "");
    const identifier = attrs.identifier || `${kind}-${explicitCount}`;
    const version = (versionCounters.get(identifier) || 0) + 1;
    versionCounters.set(identifier, version);
    const title = attrs.title || defaultTitleFor(kind, attrs.language || kind, explicitCount);
    const language = attrs.language || (kind === "code" ? "text" : kind);
    const art: ArtifactItem = {
      id: `${messageId}:art:${artifacts.length}`,
      identifier,
      title,
      kind,
      language,
      content: body.trim(),
      version,
      messageId,
    };
    artifacts.push(art);
    return `\n\n`;
  });

  // 2. Also detect substantial fenced code blocks (HTML/SVG/Mermaid always; code >= 12 lines)
  let fenceIndex = 0;
  let m: RegExpExecArray | null;
  FENCE_RE.lastIndex = 0;
  while ((m = FENCE_RE.exec(withoutExplicit)) !== null) {
    fenceIndex += 1;
    const lang = (m[1] || "").trim().toLowerCase();
    const code = m[2].trim();
    if (!code) continue;
    const lineCount = code.split("\n").length;
    const isRichVisual = lang === "html" || lang === "svg" || lang === "mermaid";
    if (!isRichVisual && lineCount < 12) continue;

    const kind = normalizeKind("", lang);
    const identifier = `${kind}-block-${fenceIndex}`;
    const version = (versionCounters.get(identifier) || 0) + 1;
    versionCounters.set(identifier, version);
    artifacts.push({
      id: `${messageId}:fence:${fenceIndex}`,
      identifier,
      title: defaultTitleFor(kind, lang, fenceIndex),
      kind,
      language: lang || "text",
      content: code,
      version,
      messageId,
    });
  }

  return { cleanMarkdown: withoutExplicit.trim(), artifacts };
}

export function extractThreadArtifacts(messages: ChatMessage[]): {
  allArtifacts: ArtifactItem[];
  byMessage: Map<string, { cleanMarkdown: string; artifacts: ArtifactItem[] }>;
} {
  const versionCounters = new Map<string, number>();
  const allArtifacts: ArtifactItem[] = [];
  const byMessage = new Map<string, { cleanMarkdown: string; artifacts: ArtifactItem[] }>();

  for (const msg of messages) {
    if (msg.role !== "assistant") continue;
    const parsed = extractArtifactsFromMessage(msg.id, msg.content, versionCounters);
    byMessage.set(msg.id, parsed);
    allArtifacts.push(...parsed.artifacts);
  }

  return { allArtifacts, byMessage };
}

/**
 * Permanently remove a specific extracted artifact (explicit <xall-artifact>
 * block or rich fenced code block) from an assistant message's raw markdown.
 */
export function removeArtifactFromMessageContent(
  content: string,
  messageId: string,
  artifactId: string,
): string {
  const artPrefix = `${messageId}:art:`;
  const fencePrefix = `${messageId}:fence:`;

  if (artifactId.startsWith(artPrefix)) {
    const targetIdx = Number.parseInt(artifactId.slice(artPrefix.length), 10);
    if (!Number.isFinite(targetIdx) || targetIdx < 0) return content;
    let cur = 0;
    const next = content.replace(XALL_ARTIFACT_RE, (match) => {
      const hit = cur === targetIdx;
      cur += 1;
      return hit ? "" : match;
    });
    return next.replace(/\n{3,}/g, "\n\n").trim();
  }

  if (artifactId.startsWith(fencePrefix)) {
    const targetFenceIdx = Number.parseInt(artifactId.slice(fencePrefix.length), 10);
    if (!Number.isFinite(targetFenceIdx) || targetFenceIdx < 1) return content;
    let fenceIdx = 0;
    const next = content.replace(FENCE_RE, (match) => {
      fenceIdx += 1;
      return fenceIdx === targetFenceIdx ? "" : match;
    });
    return next.replace(/\n{3,}/g, "\n\n").trim();
  }

  return content;
}

export function extensionForArtifact(art: ArtifactItem): string {
  if (art.kind === "html") return "html";
  if (art.kind === "svg") return "svg";
  if (art.kind === "mermaid") return "mmd";
  if (art.kind === "markdown") return "md";
  const map: Record<string, string> = {
    typescript: "ts",
    ts: "ts",
    tsx: "tsx",
    javascript: "js",
    js: "js",
    jsx: "jsx",
    python: "py",
    py: "py",
    rust: "rs",
    go: "go",
    java: "java",
    css: "css",
    json: "json",
    bash: "sh",
    sh: "sh",
    sql: "sql",
  };
  return map[art.language.toLowerCase()] || "txt";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderOfflineMermaidSvg(source: string): string {
  // Lightweight offline flowchart SVG renderer (zero external CDN requests inside strict sandbox)
  const edges: Array<{ from: string; to: string; label?: string }> = [];
  const labels = new Map<string, string>();
  const order: string[] = [];

  const registerNode = (rawId: string, rawLabel?: string) => {
    const id = rawId.trim();
    if (!id) return;
    if (!labels.has(id)) {
      labels.set(id, (rawLabel || id).replace(/^["'[\]({]+|["'[\])}]+$/g, "").trim() || id);
      order.push(id);
    } else if (rawLabel) {
      labels.set(id, rawLabel.replace(/^["'[\]({]+|["'[\])}]+$/g, "").trim() || id);
    }
  };

  for (const rawLine of source.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("%%") || /^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram)/i.test(line)) {
      continue;
    }
    const edgeMatch = line.match(
      /^([A-Za-z0-9_-]+)(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?\s*(?:-->|==>|-.->|--\s*([^->]+)\s*-->)\s*(?:\|([^|]+)\|\s*)?([A-Za-z0-9_-]+)(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?/,
    );
    if (edgeMatch) {
      const fromId = edgeMatch[1];
      const fromLbl = edgeMatch[2] || edgeMatch[3] || edgeMatch[4];
      const edgeLbl = edgeMatch[5] || edgeMatch[6];
      const toId = edgeMatch[7];
      const toLbl = edgeMatch[8] || edgeMatch[9] || edgeMatch[10];
      registerNode(fromId, fromLbl);
      registerNode(toId, toLbl);
      edges.push({ from: fromId, to: toId, label: edgeLbl?.trim() });
    }
  }

  if (order.length === 0) {
    return `<pre class="mmd-fallback">${escapeHtml(source)}</pre>`;
  }

  const nodeW = 210;
  const nodeH = 48;
  const gapY = 44;
  const padX = 48;
  const padY = 32;
  const coords = new Map<string, { x: number; y: number }>();

  // Arrange into 2 columns if > 5 nodes, else vertical clean Swiss flow
  const cols = order.length > 5 ? 2 : 1;
  order.forEach((id, i) => {
    const col = cols === 2 ? i % 2 : 0;
    const row = cols === 2 ? Math.floor(i / 2) : i;
    coords.set(id, {
      x: padX + col * (nodeW + 96),
      y: padY + row * (nodeH + gapY),
    });
  });

  const rows = Math.ceil(order.length / cols);
  const svgW = padX * 2 + cols * nodeW + (cols - 1) * 96;
  const svgH = padY * 2 + rows * nodeH + Math.max(0, rows - 1) * gapY;

  const edgeSvg = edges
    .map((e) => {
      const a = coords.get(e.from);
      const b = coords.get(e.to);
      if (!a || !b) return "";
      const x1 = a.x + nodeW / 2;
      const y1 = a.y + nodeH;
      const x2 = b.x + nodeW / 2;
      const y2 = b.y;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const labelEl = e.label
        ? `<rect x="${midX - 46}" y="${midY - 11}" width="92" height="20" rx="6" fill="#0e1422" stroke="#1b2436" /><text x="${midX}" y="${midY + 3}" text-anchor="middle" font-size="11" fill="#94a3b8" font-family="IBM Plex Sans, system-ui, sans-serif">${escapeHtml(e.label.slice(0, 16))}</text>`
        : "";
      return `<path d="M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}" fill="none" stroke="#68d0dd" stroke-width="1.75" marker-end="url(#arrow)" />${labelEl}`;
    })
    .join("");

  const nodeSvg = order
    .map((id) => {
      const pos = coords.get(id)!;
      const text = labels.get(id) || id;
      return `<g transform="translate(${pos.x}, ${pos.y})">
        <rect width="${nodeW}" height="${nodeH}" rx="10" fill="#111827" stroke="#29354d" stroke-width="1.4" />
        <text x="${nodeW / 2}" y="${nodeH / 2 + 5}" text-anchor="middle" font-size="13" font-weight="500" fill="#f8fafc" font-family="IBM Plex Sans, system-ui, sans-serif">${escapeHtml(text.slice(0, 26))}</text>
      </g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="100%" style="max-width:${svgW}px;height:auto;display:block;margin:auto">
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#68d0dd" />
      </marker>
    </defs>
    ${edgeSvg}
    ${nodeSvg}
  </svg>`;
}

export function buildSandboxDocument(artifact: ArtifactItem, theme: AppTheme = "warm-charcoal"): string {
  // Explicit CSP + explicit color-scheme inside isolated sandboxed blob iframe (no allow-same-origin!)
  const sandboxCsp =
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:;";

  const isLight =
    theme === "warm-paper" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: light)").matches);

  const scheme = isLight ? "light" : "dark";
  const bg = isLight ? "#f5f3ee" : theme === "linear-graphite" ? "#121315" : "#1f1e1c";
  const surf = isLight ? "#ffffff" : theme === "linear-graphite" ? "#18191c" : "#272623";
  const fg = isLight ? "#1f1e1b" : "#ecebe4";
  const muted = isLight ? "#5c5950" : "#aba89f";
  const border = isLight ? "rgba(31, 30, 27, 0.11)" : "rgba(255, 250, 238, 0.09)";

  const baseHead = `
    <meta charset="UTF-8" />
    <meta name="color-scheme" content="${scheme}" />
    <meta http-equiv="Content-Security-Policy" content="${sandboxCsp}" />
    <style>
      :root { color-scheme: ${scheme}; }
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        background: ${bg};
        color: ${fg};
        font-family: "Inter", "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        line-height: 1.6;
      }
      .stage { min-height: 100vh; padding: 24px; display: flex; align-items: center; justify-content: center; }
      .doc { max-width: 720px; margin: 0 auto; padding: 28px; }
      pre.mmd-fallback {
        background: ${surf};
        border: 1px solid ${border};
        border-radius: 10px;
        padding: 16px;
        color: ${muted};
        font-family: "JetBrainsMono Nerd Font", "Geist Mono", monospace;
        font-size: 13px;
        overflow: auto;
      }
    </style>
  `;

  if (artifact.kind === "html") {
    const hasDocTag = /<!doctype|<html/i.test(artifact.content);
    if (hasDocTag) {
      if (/<head[^>]*>/i.test(artifact.content)) {
        return artifact.content.replace(
          /<head[^>]*>/i,
          (m) =>
            `${m}<meta name="color-scheme" content="${scheme}" /><meta http-equiv="Content-Security-Policy" content="${sandboxCsp}" />`,
        );
      }
      return `<!doctype html><html lang="en"><head>${baseHead}</head><body>${artifact.content}</body></html>`;
    }
    return `<!doctype html><html lang="en"><head>${baseHead}</head><body>${artifact.content}</body></html>`;
  }

  if (artifact.kind === "svg") {
    return `<!doctype html><html lang="en"><head>${baseHead}</head><body><div class="stage">${artifact.content}</div></body></html>`;
  }

  if (artifact.kind === "mermaid") {
    return `<!doctype html><html lang="en"><head>${baseHead}</head><body><div class="stage">${renderOfflineMermaidSvg(artifact.content)}</div></body></html>`;
  }

  // Markdown preview
  return `<!doctype html><html lang="en"><head>${baseHead}</head><body><article class="doc"><pre style="white-space:pre-wrap;font-family:inherit;font-size:14.5px;color:${fg};margin:0">${escapeHtml(artifact.content)}</pre></article></body></html>`;
}
