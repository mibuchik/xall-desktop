import type { ChatMessage, CodeRunRecord } from "./types";

export interface ContextBudgetSnapshot {
  usedTokens: number;
  limitTokens: number;
  pct: number;
  level: "ok" | "warn" | "high";
  formattedUsed: string;
  formattedLimit: string;
}

export function getModelContextLimit(model: string): number {
  const low = (model || "").toLowerCase();
  if (low.includes("xallbi-nam") || low.includes("nam")) return 1_048_576;
  if (low.includes("xallbi-ion") || low.includes("ion")) return 1_048_576;
  if (low.includes("xallbi-com") || low.includes("com")) return 524_288;
  if (low.includes("xallmi-lem") || low.includes("lem")) return 524_288;
  if (low.includes("xallmi-hom") || low.includes("hom")) return 262_144;
  if (low.includes("xall-auto")) return 524_288;
  if (low.includes("gemini")) return 1_048_576;
  if (low.includes("claude")) return 200_000;
  if (low.includes("gpt-5") || low.includes("gpt-4.1")) return 400_000;
  if (low.includes("gpt-4o") || low.includes("o3") || low.includes("o4") || low.includes("deepseek")) {
    return 128_000;
  }
  return 131_072;
}

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  // Mixed Latin/Cyrillic/code averages ~3.2 chars per token on modern BPE tokenizers.
  return Math.max(1, Math.ceil(text.length / 3.2));
}

export function formatCompactTokens(tokens: number): string {
  const safe = Math.max(0, Math.round(tokens));
  if (safe >= 1_000_000) {
    const m = safe / 1_048_576;
    return Number.isInteger(m) || Math.abs(m - Math.round(m)) < 0.05
      ? `${Math.round(m)}M`
      : `${m.toFixed(1)}M`;
  }
  if (safe >= 1_000) {
    const k = safe / 1024;
    if (k >= 100 || Math.abs(k - Math.round(k)) < 0.05) {
      return `${Math.round(k)}K`;
    }
    return `${k.toFixed(1)}K`;
  }
  return String(safe);
}

function finalizeBudget(usedTokens: number, limitTokens: number): ContextBudgetSnapshot {
  const safeLimit = Math.max(4096, limitTokens);
  const safeUsed = Math.max(0, Math.round(usedTokens));
  const rawPct = (safeUsed / safeLimit) * 100;
  const pct = safeUsed === 0 ? 0 : Math.min(100, Math.max(1, Math.round(rawPct)));
  const level: ContextBudgetSnapshot["level"] =
    rawPct >= 85 ? "high" : rawPct >= 65 ? "warn" : "ok";
  return {
    usedTokens: safeUsed,
    limitTokens: safeLimit,
    pct,
    level,
    formattedUsed: formatCompactTokens(safeUsed),
    formattedLimit: formatCompactTokens(safeLimit),
  };
}

export function estimateChatMessagesTokens(messages: readonly ChatMessage[]): number {
  let total = 0;
  for (const m of messages) {
    total += 6; // role/framing overhead
    total += estimateTextTokens(m.content || "");
    if (m.attachments && m.attachments.length > 0) {
      for (const att of m.attachments) {
        if (att.textContent) {
          total += estimateTextTokens(att.textContent.slice(0, 32_000));
        } else if (att.dataUrl) {
          total += 1200; // typical vision tile budget
        }
      }
    }
  }
  return total;
}

export function computeThreadContextUsage(
  messages: readonly ChatMessage[],
  model: string,
): ContextBudgetSnapshot {
  const limitTokens = getModelContextLimit(model);
  const heuristicTokens = estimateChatMessagesTokens(messages);

  // If the latest completed assistant turn reported real server prompt/output usage,
  // incorporate it (plus any newer messages added after it).
  let reportedFloor = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "assistant" && m.metrics && (m.metrics.inputTokens || m.metrics.outputTokens)) {
      const base = (m.metrics.inputTokens || 0) + (m.metrics.outputTokens || 0);
      const tailTokens = estimateChatMessagesTokens(messages.slice(i + 1));
      reportedFloor = base + tailTokens;
      break;
    }
  }

  return finalizeBudget(Math.max(heuristicTokens, reportedFloor), limitTokens);
}

export function computeCodeSessionContextUsage(
  runs: readonly CodeRunRecord[],
  modelSpec: string,
): ContextBudgetSnapshot {
  const limitTokens = getModelContextLimit(modelSpec);
  let total = 0;
  for (const run of runs) {
    total += 16;
    total += estimateTextTokens(run.prompt || "");
    total += estimateTextTokens(run.answer || "");
    if (run.tools && run.tools.length > 0) {
      for (const step of run.tools) {
        total += 12;
        if (step.output) {
          total += estimateTextTokens(step.output.slice(0, 2000));
        }
      }
    }
  }
  return finalizeBudget(total, limitTokens);
}
