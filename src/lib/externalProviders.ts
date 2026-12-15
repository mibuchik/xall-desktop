import type { ExternalApiProtocol, ExternalApiProvider } from "./types";

export interface ExternalProviderPreset {
  key: string;
  name: string;
  protocol: ExternalApiProtocol;
  baseUrl: string;
  keyPlaceholder: string;
  starterModels: string[];
}

export const EXTERNAL_PROVIDER_PRESETS: readonly ExternalProviderPreset[] = [
  {
    key: "openai",
    name: "OpenAI",
    protocol: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    keyPlaceholder: "sk-proj-...",
    starterModels: ["gpt-4.1", "gpt-4.1-mini", "o4-mini"],
  },
  {
    key: "anthropic",
    name: "Anthropic",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com",
    keyPlaceholder: "sk-ant-...",
    starterModels: ["claude-sonnet-4-20250514", "claude-3-7-sonnet-20250219"],
  },
  {
    key: "gemini",
    name: "Google Gemini",
    protocol: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keyPlaceholder: "AIza...",
    starterModels: ["gemini-2.5-pro", "gemini-2.5-flash"],
  },
  {
    key: "openrouter",
    name: "OpenRouter",
    protocol: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    keyPlaceholder: "sk-or-v1-...",
    starterModels: ["openai/gpt-4.1", "google/gemini-2.5-pro", "deepseek/deepseek-r1"],
  },
  {
    key: "deepseek",
    name: "DeepSeek",
    protocol: "openai-compatible",
    baseUrl: "https://api.deepseek.com/v1",
    keyPlaceholder: "sk-...",
    starterModels: ["deepseek-chat", "deepseek-reasoner"],
  },
  {
    key: "groq",
    name: "Groq",
    protocol: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    keyPlaceholder: "gsk_...",
    starterModels: ["llama-3.3-70b-versatile", "qwen/qwen3-32b"],
  },
  {
    key: "xai",
    name: "xAI",
    protocol: "openai-compatible",
    baseUrl: "https://api.x.ai/v1",
    keyPlaceholder: "xai-...",
    starterModels: ["grok-3", "grok-3-mini"],
  },
  {
    key: "custom",
    name: "Custom API",
    protocol: "openai-compatible",
    baseUrl: "http://127.0.0.1:1234/v1",
    keyPlaceholder: "sk-... (optional for local)",
    starterModels: [],
  },
] as const;

export function makeExternalChatModelValue(providerId: string, modelId: string): string {
  return `ext:${providerId}:${modelId}`;
}

export function parseExternalChatModelValue(value: string): { providerId: string; modelId: string } | null {
  if (!value.startsWith("ext:")) return null;
  const rest = value.slice(4);
  const sep = rest.indexOf(":");
  if (sep <= 0 || sep === rest.length - 1) return null;
  const providerId = rest.slice(0, sep).trim();
  const modelId = rest.slice(sep + 1).trim();
  if (!providerId || !modelId) return null;
  return { providerId, modelId };
}

export function makeExternalCodeModelSpec(providerId: string, modelId: string): string {
  return `${providerId}/${modelId}`;
}

export function parseExternalCodeModelSpec(
  spec: string,
  providers: readonly ExternalApiProvider[],
): { provider: ExternalApiProvider; modelId: string } | null {
  const trimmed = spec.trim();
  const slash = trimmed.indexOf("/");
  if (slash <= 0 || slash === trimmed.length - 1) return null;
  const providerId = trimmed.slice(0, slash);
  const modelId = trimmed.slice(slash + 1);
  const provider = providers.find((p) => p.id === providerId);
  if (!provider) return null;
  return { provider, modelId };
}

export function isBuiltInXaLLModel(model: string): boolean {
  const m = model.trim().toLowerCase();
  return (
    !m ||
    m === "xallmi-lem" ||
    m === "xallmi-hom" ||
    m === "xallbi-ion" ||
    m === "xallbi-com" ||
    m === "xallbi-nam" ||
    m === "xall-auto" ||
    m.startsWith("xallmi-lem:") ||
    m.startsWith("xallmi-hom:") ||
    m.startsWith("xallbi-ion:") ||
    m.startsWith("xallbi-com:") ||
    m.startsWith("xallbi-nam:") ||
    m.startsWith("xall-turbo/") ||
    m.startsWith("ollama/")
  );
}

export function maskApiKey(rawKey: string): string {
  const clean = rawKey.trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

export function normalizeBaseUrl(rawUrl: string, protocol: ExternalApiProtocol): string {
  let clean = rawUrl.trim().replace(/\/+$/, "");
  if (!clean) {
    if (protocol === "anthropic") return "https://api.anthropic.com";
    if (protocol === "gemini") return "https://generativelanguage.googleapis.com/v1beta";
    return "https://api.openai.com/v1";
  }
  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  // Strip accidental trailing endpoint suffixes users sometimes paste from docs
  if (protocol === "openai-compatible") {
    clean = clean.replace(/\/chat\/completions$/i, "").replace(/\/models$/i, "");
  } else if (protocol === "anthropic") {
    clean = clean.replace(/\/v1\/messages$/i, "").replace(/\/messages$/i, "");
  } else if (protocol === "gemini") {
    clean = clean.replace(/\/models\/?$/i, "");
  }
  return clean.replace(/\/+$/, "");
}

export function parseModelListText(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,]+/)) {
    const item = part.trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function slugifyProviderId(name: string, existingIds: ReadonlySet<string>): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24)
    .replace(/_+$/, "");
  const base = `ext_${ascii || "provider"}`;
  if (!existingIds.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}_${i}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  return `${base}_${Date.now().toString(36)}`;
}

export function providerEnvVarName(providerId: string): string {
  const core = providerId
    .replace(/^ext_/i, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  return `XALL_EXT_KEY_${core || "CUSTOM"}`;
}

export function protocolBadgeLabel(protocol: ExternalApiProtocol): string {
  if (protocol === "anthropic") return "Anthropic";
  if (protocol === "gemini") return "Gemini";
  return "OpenAI";
}

export function formatShortModelBadge(model: string, providers: readonly ExternalApiProvider[] = []): string {
  const extChat = parseExternalChatModelValue(model);
  if (extChat) {
    const shortId = extChat.modelId.split("/").pop() || extChat.modelId;
    return shortId.length > 18 ? `${shortId.slice(0, 17)}…` : shortId;
  }
  const extCode = parseExternalCodeModelSpec(model, providers);
  if (extCode) {
    const shortId = extCode.modelId.split("/").pop() || extCode.modelId;
    return shortId.length > 18 ? `${shortId.slice(0, 17)}…` : shortId;
  }
  if (model.startsWith("ext_")) {
    const slash = model.indexOf("/");
    const tail = slash > 0 ? model.slice(slash + 1) : model;
    const shortId = tail.split("/").pop() || tail;
    return shortId.length > 18 ? `${shortId.slice(0, 17)}…` : shortId;
  }
  const low = model.toLowerCase();
  if (low.includes("nam")) return "NaM";
  if (low.includes("com")) return "CoM";
  if (low.includes("ion")) return "IoN";
  if (low.includes("hom")) return "HoM";
  if (low.includes("auto")) return "Auto";
  return "LeM";
}

export function formatChatMessageModelLabel(model: string, providers: readonly ExternalApiProvider[] = []): string {
  const ext = parseExternalChatModelValue(model);
  if (ext) {
    const prov = providers.find((p) => p.id === ext.providerId);
    return prov ? `${ext.modelId} (${prov.name})` : ext.modelId;
  }
  return model;
}
