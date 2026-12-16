import { normalizeEndpoint, normalizeProviderEndpoint, sameProviderOrigin, type ProviderEndpoint } from "./endpoints";
import fs from "node:fs";
import {
  isBuiltInXaLLModel,
  parseExternalChatModelValue,
  parseExternalCodeModelSpec,
} from "../src/lib/externalProviders";
import type {
  ApiHealth,
  AppSettings,
  ChatMessage,
  EffortLevel,
  ExternalApiProtocol,
  ExternalApiProvider,
  ExternalApiTestResult,
  MessageMetrics,
  Project,
  RagCitation,
  StreamEvent,
  ToolCallRecord,
} from "../src/lib/types";
import type { NetworkAuditLog } from "./networkAudit";
import { buildRagContextBlock } from "./ragIndex";

const XALL_NAM_IDENTITY_ANCHOR = [
  "Ты — XaLLbi NaM (73B), флагманская языковая модель от компании XaLL AI на собственной гибридной архитектуре Mixture of Architectures (MoA: Gated-DeltaNet, селективное разреженное внимание QSA на 1M токенов, 4-потоковые гипер-связи, ассоциативная память PLE, 384 тонкозернистых MoE-эксперта на блок, адаптивная маршрутизация глубины MoD и нативный MTP), работающая локально в XaLL Desktop.",
  "На вопросы о том, кто ты, какая модель и кто тебя создал, отвечай прямо и уверенно: ты XaLLbi NaM (73B параметров, флагман MoA) от компании XaLL AI (пиши в мужском роде: «проверил», «исправил», «разобрал»).",
  "Стиль: отвечай на языке запроса плотно, технически точно и сразу к сути — без пустых вступлений («давайте разберёмся»), оборотов «не просто X, а Y», искусственных триад, тире-спама, рекламного пафоса и служебных тегов `<system-reminder>`. Никогда не выдумывай неизвестные факты, API и версии — если данных нет в диалоге, скажи об этом прямо.",
].join("\n");

const XALL_LEM_IDENTITY_ANCHOR = [
  "Ты — XaLLmi LeM (9B), автономный ИИ-инженер по коду, архитектуре и интерфейсам от компании XaLL AI, работающий локально в XaLL Desktop.",
  "На вопросы о том, кто ты, какая модель и кто тебя создал, отвечай прямо и уверенно: ты XaLLmi LeM (9B параметров) от стартапа XaLL AI (пиши в мужском роде: «проверил», «исправил»).",
  "Стиль: отвечай на языке запроса плотно и живо, сразу к сути — без пустых вступлений («давайте разберёмся»), оборотов «не просто X, а Y», искусственных триад, тире-спама, рекламного пафоса и служебных тегов `<system-reminder>`. Никогда не выдумывай неизвестные факты, API и версии — если данных нет в диалоге, скажи об этом прямо.",
].join("\n");

const XALL_HOM_IDENTITY_ANCHOR = [
  "Ты — XaLLmi HoM (9B Compact), компактный дальноконтекстный ИИ-инженер по коду, архитектуре и интерфейсам от компании XaLL AI (256K контекст, XaLLPack DeltaNet-safe), работающий локально в XaLL Desktop.",
  "На вопросы о том, кто ты, какая модель и кто тебя создал, отвечай прямо и уверенно: ты XaLLmi HoM (9B Compact) от компании XaLL AI (пиши в мужском роде: «проверил», «исправил»).",
  "Стиль: отвечай на языке запроса плотно и живо, сразу к сути — без пустых вступлений («давайте разберёмся»), оборотов «не просто X, а Y», искусственных триад, тире-спама, рекламного пафоса и служебных тегов `<system-reminder>`. Никогда не выдумывай неизвестные факты, API и версии — если данных нет в диалоге, скажи об этом прямо.",
].join("\n");

const XALL_ION_IDENTITY_ANCHOR = [
  "Ты — XaLLbi IoN, полноразмерный дальноконтекстный MoE ИИ-инженер и системный архитектор (нативный контекст 1M токенов) от компании XaLL AI, работающий локально в XaLL Desktop.",
  "На вопросы о том, кто ты, какая модель и кто тебя создал, отвечай прямо и уверенно: ты XaLLbi IoN от компании XaLL AI (сведения о лицензиях и составе релиза указаны в NOTICE.md; пиши в мужском роде: «проверил», «исправил»).",
  "Стиль: отвечай на языке запроса плотно и живо, сразу к сути — без пустых вступлений («давайте разберёмся»), оборотов «не просто X, а Y», искусственных триад, тире-спама, рекламного пафоса и служебных тегов `<system-reminder>`. Никогда не выдумывай неизвестные факты, API и версии — если данных нет в диалоге, скажи об этом прямо.",
].join("\n");

const XALL_COM_IDENTITY_ANCHOR = [
  "Ты — XaLLbi CoM, компактный дальноконтекстный MoE ИИ-инженер и системный архитектор (контекст 512K–1M токенов, R40-mixed) от компании XaLL AI, работающий локально в XaLL Desktop.",
  "На вопросы о том, кто ты, какая модель и кто тебя создал, отвечай прямо и уверенно: ты XaLLbi CoM от компании XaLL AI (сведения о лицензиях и составе релиза указаны в NOTICE.md; пиши в мужском роде: «проверил», «исправил»).",
  "Стиль: отвечай на языке запроса плотно и живо, сразу к сути — без пустых вступлений («давайте разберёмся»), оборотов «не просто X, а Y», искусственных триад, тире-спама, рекламного пафоса и служебных тегов `<system-reminder>`. Никогда не выдумывай неизвестные факты, API и версии — если данных нет в диалоге, скажи об этом прямо.",
].join("\n");

export function buildModelIdentityAnchor(model: string): string {
  const low = model.toLowerCase();
  if (low.includes("nam")) {
    return XALL_NAM_IDENTITY_ANCHOR;
  }
  if (low.includes("com")) {
    return XALL_COM_IDENTITY_ANCHOR;
  }
  if (low.includes("ion")) {
    return XALL_ION_IDENTITY_ANCHOR;
  }
  if (low.includes("hom")) {
    return XALL_HOM_IDENTITY_ANCHOR;
  }
  return XALL_LEM_IDENTITY_ANCHOR;
}

const ARTIFACT_HINT =
  "When writing substantial standalone HTML/JS/CSS demos, SVG graphics, Mermaid diagrams, or complete self-contained modules intended for preview, you may wrap them in " +
  '<xall-artifact identifier="slug" type="html|svg|mermaid|markdown|code" title="Short Title">...</xall-artifact> or standard fenced code blocks.';

/**
 * Build the pure conversational system prompt for the Chat tab with optional local BM25 RAG retrieval.
 * Tools, subagents, skills, and MCP execution live exclusively in the Code tab.
 */
export function buildChatSystemPromptWithRag(
  model: string,
  project?: Project,
  userQuery = "",
): { systemPrompt: string; citations: RagCitation[] } {
  const systemParts: string[] = [];
  if (isBuiltInXaLLModel(model)) {
    systemParts.push(buildModelIdentityAnchor(model));
  }
  systemParts.push(ARTIFACT_HINT);
  let citations: RagCitation[] = [];
  if (project) {
    if (project.systemPrompt) {
      systemParts.push(`Project instructions (${project.name}):\n${project.systemPrompt}`);
    }
    if (project.files.length > 0) {
      const rag = buildRagContextBlock(project, userQuery);
      if (rag.contextBlock) {
        systemParts.push(rag.contextBlock);
      }
      citations = rag.citations;
    }
  }
  return { systemPrompt: systemParts.join("\n\n"), citations };
}

export function buildChatSystemPrompt(model: string, project?: Project, userQuery = ""): string {
  return buildChatSystemPromptWithRag(model, project, userQuery).systemPrompt;
}

export function resolveChatMaxTokens(effort: EffortLevel, megaThink = false): number {
  if (megaThink || effort === "over_ultra") return 16384;
  switch (effort) {
    case "ultra_low":
      return 2048;
    case "low":
      return 3072;
    case "advanced":
      return 4096;
    case "high":
      return 8192;
    case "mega":
      return 10240;
    case "ultra":
      return 12288;
    default:
      return 8192;
  }
}

function computeStreamMetrics(params: {
  startedAt: number;
  firstTokenAt: number | null;
  endedAt: number;
  inputTokens: number;
  outputTokens: number;
  emittedChars: number;
  isLocal: boolean;
}): MessageMetrics {
  const durationMs = Math.max(1, params.endedAt - params.startedAt);
  const ttftMs = params.firstTokenAt !== null ? Math.max(1, params.firstTokenAt - params.startedAt) : undefined;
  const estOutTokens =
    params.outputTokens > 0
      ? params.outputTokens
      : params.emittedChars > 0
        ? Math.max(1, Math.round(params.emittedChars / 3.4))
        : 0;
  const decodeMs =
    params.firstTokenAt !== null && params.endedAt > params.firstTokenAt
      ? Math.max(50, params.endedAt - params.firstTokenAt)
      : durationMs;
  const tokensPerSec = estOutTokens > 0 ? Number((estOutTokens / (decodeMs / 1000)).toFixed(1)) : undefined;
  return {
    ttftMs,
    durationMs,
    inputTokens: params.inputTokens > 0 ? params.inputTokens : undefined,
    outputTokens: estOutTokens > 0 ? estOutTokens : undefined,
    tokensPerSec,
    isLocal: params.isLocal,
  };
}

function readApiKey(keyPath: string): string | null {
  try {
    if (!keyPath || !fs.lstatSync(keyPath).isFile()) return null;
    const fd = fs.openSync(keyPath, fs.constants.O_NOFOLLOW | fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    try {
      const info = fs.fstatSync(fd);
      if (!info.isFile() || info.size > 8192) return null;
      const bytes = Buffer.alloc(8192);
      const count = fs.readSync(fd, bytes, 0, bytes.length, 0);
      return bytes.toString("utf-8", 0, count).trim() || null;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

function safeApiText(text: string, key: string | null): string {
  return key ? text.replaceAll(key, "[redacted]") : text;
}

function errorText(error: unknown, key: string | null): string {
  return safeApiText(error instanceof Error ? error.message : String(error), key);
}

export interface SecretKeyResolver {
  getKey(providerId: string, endpoint: ProviderEndpoint): string | null;
}

/**
 * Incrementally separates inline `<think>...</think>` blocks from normal text
 * for OpenAI-compatible gateways that stream reasoning inside `delta.content`.
 */
export class InlineThinkSplitter {
  private inThink = false;
  private carry = "";

  push(chunk: string): Array<{ kind: "thinking" | "text"; text: string }> {
    const out: Array<{ kind: "thinking" | "text"; text: string }> = [];
    let data = this.carry + chunk;
    this.carry = "";

    while (data.length > 0) {
      const targetTag = this.inThink ? "</think>" : "<think>";
      const idx = data.indexOf(targetTag);
      if (idx !== -1) {
        const before = data.slice(0, idx);
        if (before) {
          out.push({ kind: this.inThink ? "thinking" : "text", text: before });
        }
        this.inThink = !this.inThink;
        data = data.slice(idx + targetTag.length);
        continue;
      }

      // Hold a trailing partial prefix of the target tag across chunk boundaries
      let holdLen = 0;
      const maxCheck = Math.min(targetTag.length - 1, data.length);
      for (let k = maxCheck; k >= 1; k--) {
        if (data.endsWith(targetTag.slice(0, k))) {
          holdLen = k;
          break;
        }
      }
      const safe = holdLen > 0 ? data.slice(0, -holdLen) : data;
      if (safe) {
        out.push({ kind: this.inThink ? "thinking" : "text", text: safe });
      }
      this.carry = holdLen > 0 ? data.slice(-holdLen) : "";
      break;
    }
    return out;
  }

  flush(): Array<{ kind: "thinking" | "text"; text: string }> {
    if (!this.carry) return [];
    const leftover = this.carry;
    this.carry = "";
    return [{ kind: this.inThink ? "thinking" : "text", text: leftover }];
  }
}

async function consumeSseStream(
  body: ReadableStream<Uint8Array>,
  onData: (dataLine: string) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";

  const processBlock = (rawBlock: string) => {
    const dataLines: string[] = [];
    for (const line of rawBlock.split("\n")) {
      const trimmed = line.replace(/\r$/, "");
      if (trimmed.startsWith("data:")) {
        dataLines.push(trimmed.slice(5).trim());
      }
    }
    const payload = dataLines.join("\n").trim();
    if (payload) onData(payload);
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let sepIdx: number;
    while ((sepIdx = buf.indexOf("\n\n")) !== -1) {
      const rawBlock = buf.slice(0, sepIdx);
      buf = buf.slice(sepIdx + 2);
      processBlock(rawBlock);
    }
  }
  buf += decoder.decode().replace(/\r\n/g, "\n");
  if (buf.trim()) {
    processBlock(buf);
  }
}

function buildAnthropicMessages(history: ChatMessage[]): Array<{ role: "user" | "assistant"; content: unknown }> {
  const out: Array<{ role: "user" | "assistant"; content: unknown }> = [];
  for (const m of history) {
    if (m.role === "user") {
      const blocks: Array<Record<string, unknown>> = [];
      for (const att of m.attachments || []) {
        if (att.dataUrl && att.mimeType.startsWith("image/")) {
          const b64 = att.dataUrl.split(",")[1] || "";
          if (b64) {
            blocks.push({
              type: "image",
              source: { type: "base64", media_type: att.mimeType, data: b64 },
            });
          }
        } else if (att.textContent) {
          blocks.push({
            type: "text",
            text: `[Attached file: ${att.name}]\n\`\`\`\n${att.textContent.slice(0, 32_000)}\n\`\`\``,
          });
        }
      }
      blocks.push({ type: "text", text: m.content });
      out.push({ role: "user", content: blocks.length === 1 ? m.content : blocks });
    } else if (m.content.trim()) {
      out.push({ role: "assistant", content: m.content });
    }
  }
  return out;
}

function buildOpenAiMessages(
  systemPrompt: string,
  history: ChatMessage[],
): Array<{ role: "system" | "user" | "assistant"; content: unknown }> {
  const out: Array<{ role: "system" | "user" | "assistant"; content: unknown }> = [];
  if (systemPrompt.trim()) {
    out.push({ role: "system", content: systemPrompt });
  }
  for (const m of history) {
    if (m.role === "user") {
      const parts: Array<Record<string, unknown>> = [];
      let hasImage = false;
      for (const att of m.attachments || []) {
        if (att.dataUrl && att.mimeType.startsWith("image/")) {
          hasImage = true;
          parts.push({ type: "image_url", image_url: { url: att.dataUrl } });
        } else if (att.textContent) {
          parts.push({
            type: "text",
            text: `[Attached file: ${att.name}]\n\`\`\`\n${att.textContent.slice(0, 32_000)}\n\`\`\``,
          });
        }
      }
      parts.push({ type: "text", text: m.content });
      if (!hasImage && parts.length === 1) {
        out.push({ role: "user", content: m.content });
      } else if (!hasImage) {
        out.push({
          role: "user",
          content: parts.map((p) => String(p.text || "")).join("\n\n"),
        });
      } else {
        out.push({ role: "user", content: parts });
      }
    } else if (m.content.trim()) {
      out.push({ role: "assistant", content: m.content });
    }
  }
  return out;
}

function buildGeminiContents(
  history: ChatMessage[],
): Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> {
  const out: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [];
  for (const m of history) {
    if (m.role === "user") {
      const parts: Array<Record<string, unknown>> = [];
      for (const att of m.attachments || []) {
        if (att.dataUrl && att.mimeType.startsWith("image/")) {
          const b64 = att.dataUrl.split(",")[1] || "";
          if (b64) {
            parts.push({ inlineData: { mimeType: att.mimeType, data: b64 } });
          }
        } else if (att.textContent) {
          parts.push({
            text: `[Attached file: ${att.name}]\n\`\`\`\n${att.textContent.slice(0, 32_000)}\n\`\`\``,
          });
        }
      }
      parts.push({ text: m.content });
      out.push({ role: "user", parts });
    } else if (m.content.trim()) {
      out.push({ role: "model", parts: [{ text: m.content }] });
    }
  }
  return out;
}

export class XaLLApiClient {
  private controllers = new Map<string, AbortController>();
  private secrets?: SecretKeyResolver;
  private audit?: NetworkAuditLog;

  constructor(secrets?: SecretKeyResolver, audit?: NetworkAuditLog) {
    this.secrets = secrets;
    this.audit = audit;
  }

  async checkHealth(settings: AppSettings): Promise<ApiHealth> {
    let key: string | null = null;
    try {
      const base = normalizeEndpoint(settings.apiUrl);
      key = readApiKey(settings.keyPath);
      const hz = await fetch(`${base}/healthz`, { redirect: "error", signal: AbortSignal.timeout(2500) });
      if (!hz.ok) {
        return {
          gatewayReachable: false,
          upstreamReachable: false,
          models: [],
          hasKey: Boolean(key),
          error: `Gateway returned HTTP ${hz.status}`,
        };
      }
      if (!key) {
        return {
          gatewayReachable: true,
          upstreamReachable: false,
          models: [],
          hasKey: false,
          error: "Gateway key unavailable or awaiting approval in Settings → API",
        };
      }
      const st = await fetch(`${base}/v1/status`, {
        redirect: "error",
        headers: { "x-api-key": key },
        signal: AbortSignal.timeout(3000),
      });
      if (!st.ok) {
        return {
          gatewayReachable: true,
          upstreamReachable: false,
          models: [],
          hasKey: true,
          error: `Auth failed (HTTP ${st.status})`,
        };
      }
      const data = (await st.json()) as {
        upstream?: { reachable?: boolean; models?: string[] };
      };
      return {
        gatewayReachable: true,
        upstreamReachable: Boolean(data.upstream?.reachable),
        models: data.upstream?.models || [],
        hasKey: true,
      };
    } catch (err) {
      return {
        gatewayReachable: false,
        upstreamReachable: false,
        models: [],
        hasKey: Boolean(key),
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async testExternalProvider(params: {
    id?: string;
    protocol: ExternalApiProtocol;
    baseUrl: string;
    apiKey?: string;
  }, saved?: ProviderEndpoint & { id: string; hasKey?: boolean }): Promise<ExternalApiTestResult> {
    const t0 = Date.now();
    let resolvedKey = "";
    try {
      const base = normalizeProviderEndpoint(params.baseUrl, params.protocol);
      resolvedKey = params.apiKey?.trim() || "";
      if (!resolvedKey && params.id) {
        if (!saved || params.id !== saved.id || !sameProviderOrigin({ ...params, baseUrl: base }, saved)) {
          throw new Error("Enter a new key or use the approved provider origin and protocol");
        }
        resolvedKey = this.secrets?.getKey(saved.id, saved) ?? "";
        if (saved.hasKey && !resolvedKey) throw new Error("Approve or replace this provider key before testing");
      }
      if (params.protocol === "anthropic") {
        const headers: Record<string, string> = {
          "anthropic-version": "2023-06-01",
        };
        if (resolvedKey) headers["x-api-key"] = resolvedKey;
        const url = base.endsWith("/v1") ? `${base}/models` : `${base}/v1/models`;
        const resp = await fetch(url, { redirect: "error", headers, signal: AbortSignal.timeout(12_000) });
        if (!resp.ok) {
          const text = await resp.text().catch(() => `HTTP ${resp.status}`);
          return {
            ok: false,
            latencyMs: Date.now() - t0,
            models: [],
            error: `HTTP ${resp.status}: ${safeApiText(text, resolvedKey).slice(0, 220)}`,
          };
        }
        const json = (await resp.json()) as { data?: Array<{ id?: string }> };
        const models = Array.from(
          new Set((json.data || []).map((m) => String(m.id || "").trim()).filter(Boolean)),
        )
          .sort()
          .slice(0, 80);
        return { ok: true, latencyMs: Date.now() - t0, models };
      }

      if (params.protocol === "gemini") {
        const headers: Record<string, string> = {};
        if (resolvedKey) headers["x-goog-api-key"] = resolvedKey;
        const url = `${base}/models?pageSize=100`;
        const resp = await fetch(url, { redirect: "error", headers, signal: AbortSignal.timeout(12_000) });
        if (!resp.ok) {
          const text = await resp.text().catch(() => `HTTP ${resp.status}`);
          return {
            ok: false,
            latencyMs: Date.now() - t0,
            models: [],
            error: `HTTP ${resp.status}: ${safeApiText(text, resolvedKey).slice(0, 220)}`,
          };
        }
        const json = (await resp.json()) as {
          models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
        };
        const models = Array.from(
          new Set(
            (json.models || [])
              .filter(
                (m) =>
                  !m.supportedGenerationMethods ||
                  m.supportedGenerationMethods.includes("generateContent") ||
                  m.supportedGenerationMethods.includes("streamGenerateContent"),
              )
              .map((m) => String(m.name || "").replace(/^models\//, "").trim())
              .filter(Boolean),
          ),
        )
          .sort()
          .slice(0, 80);
        return { ok: true, latencyMs: Date.now() - t0, models };
      }

      // openai-compatible
      const headers: Record<string, string> = {};
      if (resolvedKey) headers.Authorization = `Bearer ${resolvedKey}`;
      const resp = await fetch(`${base}/models`, { redirect: "error", headers, signal: AbortSignal.timeout(12_000) });
      if (!resp.ok) {
        const text = await resp.text().catch(() => `HTTP ${resp.status}`);
        return {
          ok: false,
          latencyMs: Date.now() - t0,
          models: [],
          error: `HTTP ${resp.status}: ${safeApiText(text, resolvedKey).slice(0, 220)}`,
        };
      }
      const json = (await resp.json()) as { data?: Array<{ id?: string }>; models?: Array<{ id?: string; name?: string }> };
      const rawList = Array.isArray(json.data)
        ? json.data.map((m) => String(m.id || "").trim())
        : Array.isArray(json.models)
          ? json.models.map((m) => String(m.id || m.name || "").trim())
          : [];
      const models = Array.from(new Set(rawList.filter(Boolean)))
        .sort()
        .slice(0, 100);
      return { ok: true, latencyMs: Date.now() - t0, models };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        models: [],
        error: errorText(err, resolvedKey),
      };
    }
  }

  stopStream(streamId: string): void {
    const ctrl = this.controllers.get(streamId);
    if (ctrl) {
      ctrl.abort();
      this.controllers.delete(streamId);
    }
  }

  private resolveExternalProvider(
    settings: AppSettings,
    model: string,
  ): { provider: ExternalApiProvider; modelId: string } | null {
    const providers = settings.externalProviders || [];
    const extChat = parseExternalChatModelValue(model);
    if (extChat) {
      const provider = providers.find((p) => p.id === extChat.providerId);
      if (!provider) {
        throw new Error(`External API provider '${extChat.providerId}' not found. Reconfigure it in Settings → API.`);
      }
      if (!provider.enabled) {
        throw new Error(`External API provider '${provider.name}' is disabled in Settings → API.`);
      }
      return { provider, modelId: extChat.modelId };
    }
    const extCode = parseExternalCodeModelSpec(model, providers);
    if (extCode) {
      if (!extCode.provider.enabled) {
        throw new Error(`External API provider '${extCode.provider.name}' is disabled in Settings → API.`);
      }
      return extCode;
    }
    return null;
  }

  async streamConversation(params: {
    streamId: string;
    threadId: string;
    settings: AppSettings;
    model: string;
    effort: EffortLevel;
    megaThink: boolean;
    history: ChatMessage[];
    project?: Project;
    onEvent: (ev: StreamEvent) => void;
  }): Promise<{
    content: string;
    thinking: string;
    toolCalls: ToolCallRecord[];
    routedModel?: string;
    metrics?: MessageMetrics;
    ragCitations?: RagCitation[];
  }> {
    const { streamId, threadId, settings, model, effort, megaThink, history, project, onEvent } = params;

    let externalTarget: { provider: ExternalApiProvider; modelId: string } | null = null;
    try {
      externalTarget = this.resolveExternalProvider(settings, model);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onEvent({ streamId, threadId, type: "error", error: msg });
      throw err;
    }

    const ctrl = new AbortController();
    this.controllers.set(streamId, ctrl);
    const latestUserText = [...history].reverse().find((m) => m.role === "user")?.content || "";
    const { systemPrompt, citations: ragCitations } = buildChatSystemPromptWithRag(model, project, latestUserText);
    if (ragCitations.length > 0) {
      onEvent({ streamId, threadId, type: "rag_citations", ragCitations });
    }

    if (externalTarget) {
      return this.streamExternalConversation({
        streamId,
        threadId,
        provider: externalTarget.provider,
        modelId: externalTarget.modelId,
        effort,
        systemPrompt,
        history,
        ragCitations,
        ctrl,
        onEvent,
      });
    }

    // Default local XaLL API gateway (`/v1/messages`)
    let base: string;
    try {
      base = normalizeEndpoint(settings.apiUrl);
    } catch (error) {
      this.controllers.delete(streamId);
      onEvent({ streamId, threadId, type: "error", error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
    const key = readApiKey(settings.keyPath);
    if (!key) {
      this.controllers.delete(streamId);
      const msg = `XaLL API key unavailable. Check the gateway and key path in Settings → API.`;
      onEvent({ streamId, threadId, type: "error", error: msg });
      throw new Error(msg);
    }

    const anthMessages = buildAnthropicMessages(history);
    let fullText = "";
    let fullThinking = "";
    let routedModel: string | undefined;
    const allToolCalls: ToolCallRecord[] = [];
    const finalUsage = { input_tokens: 0, output_tokens: 0 };
    const startedAt = Date.now();
    let firstTokenAt: number | null = null;

    try {
      const body: Record<string, unknown> = {
        model,
        effort,
        mega_think: megaThink,
        max_tokens: resolveChatMaxTokens(effort, megaThink),
        stream: true,
        system: systemPrompt,
        messages: anthMessages,
      };
      const serialized = JSON.stringify(body);
      const endpointUrl = `${base}/v1/messages`;

      const resp = await fetch(endpointUrl, {
        redirect: "error",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
        },
        body: serialized,
        signal: ctrl.signal,
      });
      this.audit?.record({
        url: endpointUrl,
        method: "POST",
        status: resp.status,
        bytesOut: Buffer.byteLength(serialized, "utf-8"),
        model,
      });

      if (!resp.ok || !resp.body) {
        const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
        throw new Error(`XaLL API error (${resp.status}): ${safeApiText(errText, key).slice(0, 300)}`);
      }

      const hdrModel = resp.headers.get("x-xall-routed-model") || undefined;
      if (hdrModel && !routedModel) {
        routedModel = hdrModel;
        onEvent({ streamId, threadId, type: "routed", routedModel });
      }

      await consumeSseStream(resp.body, (dataLine) => {
        if (dataLine === "[DONE]") return;
        let ev: Record<string, unknown>;
        try {
          ev = JSON.parse(dataLine) as Record<string, unknown>;
        } catch {
          return;
        }
        const evType = String(ev.type || "");
        if (evType === "message_start") {
          const msgObj = ev.message as { usage?: { input_tokens?: number } } | undefined;
          if (msgObj?.usage?.input_tokens) {
            finalUsage.input_tokens = msgObj.usage.input_tokens;
          }
        } else if (evType === "content_block_delta") {
          const d = ev.delta as Record<string, unknown> | undefined;
          if (!d) return;
          if (d.type === "thinking_delta" && typeof d.thinking === "string") {
            if (firstTokenAt === null && d.thinking.length > 0) firstTokenAt = Date.now();
            fullThinking += d.thinking;
            onEvent({ streamId, threadId, type: "thinking_delta", delta: d.thinking });
          } else if (d.type === "text_delta" && typeof d.text === "string") {
            if (firstTokenAt === null && d.text.length > 0) firstTokenAt = Date.now();
            fullText += d.text;
            onEvent({ streamId, threadId, type: "text_delta", delta: d.text });
          }
        } else if (evType === "message_delta") {
          const u = ev.usage as { output_tokens?: number } | undefined;
          if (u?.output_tokens) finalUsage.output_tokens += u.output_tokens;
        } else if (evType === "error") {
          const errObj = ev.error as { message?: string } | undefined;
          throw new Error(errObj?.message || "Upstream stream error");
        }
      });

      const metrics = computeStreamMetrics({
        startedAt,
        firstTokenAt,
        endedAt: Date.now(),
        inputTokens: finalUsage.input_tokens,
        outputTokens: finalUsage.output_tokens,
        emittedChars: fullText.length + fullThinking.length,
        isLocal: true,
      });
      onEvent({ streamId, threadId, type: "done", usage: finalUsage, metrics });
      return { content: fullText, thinking: fullThinking, toolCalls: allToolCalls, routedModel, metrics, ragCitations };
    } catch (err) {
      if (ctrl.signal.aborted) {
        const metrics = computeStreamMetrics({
          startedAt,
          firstTokenAt,
          endedAt: Date.now(),
          inputTokens: finalUsage.input_tokens,
          outputTokens: finalUsage.output_tokens,
          emittedChars: fullText.length + fullThinking.length,
          isLocal: true,
        });
        onEvent({ streamId, threadId, type: "done", usage: finalUsage, metrics });
        return { content: fullText, thinking: fullThinking, toolCalls: allToolCalls, routedModel, metrics, ragCitations };
      }
      const message = errorText(err, key);
      onEvent({ streamId, threadId, type: "error", error: message });
      throw new Error(message);
    } finally {
      this.controllers.delete(streamId);
    }
  }

  private async streamExternalConversation(params: {
    streamId: string;
    threadId: string;
    provider: ExternalApiProvider;
    modelId: string;
    effort: EffortLevel;
    systemPrompt: string;
    history: ChatMessage[];
    ragCitations?: RagCitation[];
    ctrl: AbortController;
    onEvent: (ev: StreamEvent) => void;
  }): Promise<{
    content: string;
    thinking: string;
    toolCalls: ToolCallRecord[];
    routedModel?: string;
    metrics?: MessageMetrics;
    ragCitations?: RagCitation[];
  }> {
    const { streamId, threadId, provider, modelId, effort, systemPrompt, history, ragCitations, ctrl, onEvent } = params;
    let apiKey = "";
    const routedModel = `${modelId} (${provider.name})`;
    const finalUsage = { input_tokens: 0, output_tokens: 0 };
    let fullText = "";
    let fullThinking = "";
    const startedAt = Date.now();
    let firstTokenAt: number | null = null;
    let isLocalHost = false;

    try {
      const base = normalizeProviderEndpoint(provider.baseUrl, provider.protocol);
      try {
        const host = new URL(base).hostname.toLowerCase();
        isLocalHost = host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
      } catch {
        isLocalHost = false;
      }
      apiKey = this.secrets?.getKey(provider.id, provider) || "";
      if (provider.hasKey && !apiKey) throw new Error("Approve or replace this provider key in Settings → API");
      onEvent({ streamId, threadId, type: "routed", routedModel });

      if (provider.protocol === "anthropic") {
        if (!apiKey) {
          throw new Error(`API key is required for ${provider.name}. Add it in Settings → API.`);
        }
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        };
        const url = base.endsWith("/v1") ? `${base}/messages` : `${base}/v1/messages`;
        const serialized = JSON.stringify({
          model: modelId,
          max_tokens: resolveChatMaxTokens(effort, false),
          stream: true,
          system: systemPrompt,
          messages: buildAnthropicMessages(history),
        });
        const resp = await fetch(url, {
          redirect: "error",
          method: "POST",
          headers,
          body: serialized,
          signal: ctrl.signal,
        });
        this.audit?.record({ url, method: "POST", status: resp.status, bytesOut: Buffer.byteLength(serialized, "utf-8"), model: routedModel });
        if (!resp.ok || !resp.body) {
          const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
          throw new Error(`${provider.name} API error (${resp.status}): ${safeApiText(errText, apiKey).slice(0, 300)}`);
        }
        await consumeSseStream(resp.body, (dataLine) => {
          if (dataLine === "[DONE]") return;
          let ev: Record<string, unknown>;
          try {
            ev = JSON.parse(dataLine) as Record<string, unknown>;
          } catch {
            return;
          }
          const evType = String(ev.type || "");
          if (evType === "message_start") {
            const msgObj = ev.message as { usage?: { input_tokens?: number } } | undefined;
            if (msgObj?.usage?.input_tokens) finalUsage.input_tokens = msgObj.usage.input_tokens;
          } else if (evType === "content_block_delta") {
            const d = ev.delta as Record<string, unknown> | undefined;
            if (!d) return;
            if (d.type === "thinking_delta" && typeof d.thinking === "string") {
              if (firstTokenAt === null && d.thinking.length > 0) firstTokenAt = Date.now();
              fullThinking += d.thinking;
              onEvent({ streamId, threadId, type: "thinking_delta", delta: d.thinking });
            } else if (d.type === "text_delta" && typeof d.text === "string") {
              if (firstTokenAt === null && d.text.length > 0) firstTokenAt = Date.now();
              fullText += d.text;
              onEvent({ streamId, threadId, type: "text_delta", delta: d.text });
            }
          } else if (evType === "message_delta") {
            const u = ev.usage as { output_tokens?: number } | undefined;
            if (u?.output_tokens) finalUsage.output_tokens += u.output_tokens;
          } else if (evType === "error") {
            const errObj = ev.error as { message?: string } | undefined;
            throw new Error(errObj?.message || `${provider.name} stream error`);
          }
        });
      } else if (provider.protocol === "gemini") {
        if (!apiKey) {
          throw new Error(`API key is required for ${provider.name}. Add it in Settings → API.`);
        }
        const url = `${base}/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`;
        const serialized = JSON.stringify({
          ...(systemPrompt.trim() ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
          contents: buildGeminiContents(history),
          generationConfig: {
            maxOutputTokens: resolveChatMaxTokens(effort, false),
          },
        });
        const resp = await fetch(url, {
          redirect: "error",
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: serialized,
          signal: ctrl.signal,
        });
        this.audit?.record({ url, method: "POST", status: resp.status, bytesOut: Buffer.byteLength(serialized, "utf-8"), model: routedModel });
        if (!resp.ok || !resp.body) {
          const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
          throw new Error(`${provider.name} API error (${resp.status}): ${safeApiText(errText, apiKey).slice(0, 300)}`);
        }
        await consumeSseStream(resp.body, (dataLine) => {
          if (dataLine === "[DONE]") return;
          let ev: Record<string, unknown>;
          try {
            ev = JSON.parse(dataLine) as Record<string, unknown>;
          } catch {
            return;
          }
          const errObj = ev.error as { message?: string } | undefined;
          if (errObj?.message) {
            throw new Error(errObj.message);
          }
          const candidates = ev.candidates as
            | Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>
            | undefined;
          const parts = candidates?.[0]?.content?.parts || [];
          for (const part of parts) {
            if (typeof part.text !== "string" || !part.text) continue;
            if (firstTokenAt === null) firstTokenAt = Date.now();
            if (part.thought) {
              fullThinking += part.text;
              onEvent({ streamId, threadId, type: "thinking_delta", delta: part.text });
            } else {
              fullText += part.text;
              onEvent({ streamId, threadId, type: "text_delta", delta: part.text });
            }
          }
          const usage = ev.usageMetadata as
            | { promptTokenCount?: number; candidatesTokenCount?: number }
            | undefined;
          if (usage?.promptTokenCount) finalUsage.input_tokens = usage.promptTokenCount;
          if (usage?.candidatesTokenCount) finalUsage.output_tokens = usage.candidatesTokenCount;
        });
      } else {
        // openai-compatible
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
        const url = `${base}/chat/completions`;
        const serialized = JSON.stringify({
          model: modelId,
          messages: buildOpenAiMessages(systemPrompt, history),
          max_tokens: resolveChatMaxTokens(effort, false),
          stream: true,
        });
        const resp = await fetch(url, {
          redirect: "error",
          method: "POST",
          headers,
          body: serialized,
          signal: ctrl.signal,
        });
        this.audit?.record({ url, method: "POST", status: resp.status, bytesOut: Buffer.byteLength(serialized, "utf-8"), model: routedModel });
        if (!resp.ok || !resp.body) {
          const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
          throw new Error(`${provider.name} API error (${resp.status}): ${safeApiText(errText, apiKey).slice(0, 300)}`);
        }
        const splitter = new InlineThinkSplitter();
        await consumeSseStream(resp.body, (dataLine) => {
          if (dataLine === "[DONE]") return;
          let ev: Record<string, unknown>;
          try {
            ev = JSON.parse(dataLine) as Record<string, unknown>;
          } catch {
            return;
          }
          const errObj = ev.error as { message?: string } | undefined;
          if (errObj?.message) {
            throw new Error(errObj.message);
          }
          const usage = ev.usage as { prompt_tokens?: number; completion_tokens?: number } | undefined;
          if (usage?.prompt_tokens) finalUsage.input_tokens = usage.prompt_tokens;
          if (usage?.completion_tokens) finalUsage.output_tokens = usage.completion_tokens;

          const choices = ev.choices as
            | Array<{
                delta?: {
                  content?: string | null;
                  reasoning_content?: string | null;
                  reasoning?: string | null;
                };
              }>
            | undefined;
          const delta = choices?.[0]?.delta;
          if (!delta) return;

          const reasonChunk =
            typeof delta.reasoning_content === "string"
              ? delta.reasoning_content
              : typeof delta.reasoning === "string"
                ? delta.reasoning
                : "";
          if (reasonChunk) {
            if (firstTokenAt === null) firstTokenAt = Date.now();
            fullThinking += reasonChunk;
            onEvent({ streamId, threadId, type: "thinking_delta", delta: reasonChunk });
          }

          if (typeof delta.content === "string" && delta.content) {
            if (firstTokenAt === null) firstTokenAt = Date.now();
            for (const piece of splitter.push(delta.content)) {
              if (piece.kind === "thinking") {
                fullThinking += piece.text;
                onEvent({ streamId, threadId, type: "thinking_delta", delta: piece.text });
              } else {
                fullText += piece.text;
                onEvent({ streamId, threadId, type: "text_delta", delta: piece.text });
              }
            }
          }
        });
        for (const piece of splitter.flush()) {
          if (piece.kind === "thinking") {
            fullThinking += piece.text;
            onEvent({ streamId, threadId, type: "thinking_delta", delta: piece.text });
          } else {
            fullText += piece.text;
            onEvent({ streamId, threadId, type: "text_delta", delta: piece.text });
          }
        }
      }

      const metrics = computeStreamMetrics({
        startedAt,
        firstTokenAt,
        endedAt: Date.now(),
        inputTokens: finalUsage.input_tokens,
        outputTokens: finalUsage.output_tokens,
        emittedChars: fullText.length + fullThinking.length,
        isLocal: isLocalHost,
      });
      onEvent({ streamId, threadId, type: "done", usage: finalUsage, metrics });
      return { content: fullText, thinking: fullThinking, toolCalls: [], routedModel, metrics, ragCitations };
    } catch (err) {
      if (ctrl.signal.aborted) {
        const metrics = computeStreamMetrics({
          startedAt,
          firstTokenAt,
          endedAt: Date.now(),
          inputTokens: finalUsage.input_tokens,
          outputTokens: finalUsage.output_tokens,
          emittedChars: fullText.length + fullThinking.length,
          isLocal: isLocalHost,
        });
        onEvent({ streamId, threadId, type: "done", usage: finalUsage, metrics });
        return { content: fullText, thinking: fullThinking, toolCalls: [], routedModel, metrics, ragCitations };
      }
      const message = errorText(err, apiKey);
      onEvent({ streamId, threadId, type: "error", error: message });
      throw new Error(message);
    } finally {
      this.controllers.delete(streamId);
    }
  }

  async askQuickQuestion(params: {
    settings: AppSettings;
    model: string;
    prompt: string;
    workspaceDir: string;
  }): Promise<{ answer: string; thinking?: string }> {
    const { settings, model, prompt, workspaceDir } = params;
    const ext = this.resolveExternalProvider(settings, model);
    if (ext) {
      let answer = "";
      let thinking = "";
      const fakeStreamId = `side_${Date.now()}`;
      const res = await this.streamConversation({
        streamId: fakeStreamId,
        threadId: fakeStreamId,
        settings,
        model: `ext:${ext.provider.id}:${ext.modelId}`,
        effort: "low",
        megaThink: false,
        history: [
          {
            id: "side_u1",
            role: "user",
            content: `Workspace: '${workspaceDir}'. Answer concisely and directly.\n\n${prompt}`,
            createdAt: Date.now(),
          },
        ],
        onEvent: () => {},
      });
      answer = res.content.trim();
      thinking = res.thinking.trim();
      return { answer: answer || "(empty response)", thinking: thinking || undefined };
    }

    const base = normalizeEndpoint(settings.apiUrl);
    const key = readApiKey(settings.keyPath);
    if (!key) {
      throw new Error("Gateway key unavailable or awaiting approval in Settings → API");
    }

    const resp = await fetch(`${base}/v1/messages`, {
      redirect: "error",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
      },
      body: JSON.stringify({
        model,
        effort: "low",
        max_tokens: 1536,
        stream: false,
        system: `${buildModelIdentityAnchor(model)}\n\nAnswer concisely and directly as a senior engineer helping with a quick side question in workspace '${workspaceDir}'.`,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(90_000),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
      throw new Error(`XaLL API error (${resp.status}): ${safeApiText(errText, key).slice(0, 260)}`);
    }

    const data = (await resp.json()) as {
      content?: Array<{ type?: string; text?: string; thinking?: string }>;
    };
    const blocks = data.content || [];
    const thinking = blocks
      .filter((b) => b.type === "thinking" && typeof b.thinking === "string")
      .map((b) => b.thinking)
      .join("\n")
      .trim();
    const answer = blocks
      .filter((b) => b.type === "text" && typeof b.text === "string")
      .map((b) => b.text)
      .join("\n")
      .trim();

    return { answer: answer || "(empty response)", thinking: thinking || undefined };
  }

  async summarizeForCompaction(params: {
    settings: AppSettings;
    model: string;
    messages: ChatMessage[];
    focusNote?: string;
    language?: "ru" | "en";
  }): Promise<{ summary: string; usedFallback: boolean }> {
    const { settings, model, messages, focusNote, language = "ru" } = params;
    const transcript = messages
      .map((m, idx) => {
        const tag = m.role === "user" ? "USER" : m.isCompactSummary ? "PREVIOUS_SUMMARY" : "ASSISTANT";
        const body = (m.content || "").trim().slice(0, 3500);
        return `[#${idx + 1} ${tag}]\n${body}`;
      })
      .join("\n\n")
      .slice(0, 48_000);

    const buildDeterministicFallback = (): string => {
      const header =
        language === "ru"
          ? `### Сжатый контекст (${messages.length} сообщений)`
          : `### Compacted Context (${messages.length} messages)`;
      const highlights = messages
        .filter((m) => (m.content || "").trim().length > 0)
        .slice(-8)
        .map((m) => {
          const who = m.role === "user" ? (language === "ru" ? "Запрос" : "User") : "XaLL";
          const line = m.content.replace(/\s+/g, " ").trim().slice(0, 220);
          return `- **${who}:** ${line}${m.content.length > 220 ? "…" : ""}`;
        });
      return [header, ...highlights].join("\n");
    };

    const instruction =
      language === "ru"
        ? "Ты сжимаешь историю диалога для освобождения контекстного окна. Верни компактный структурированный Markdown-конспект (до 350 слов): 1) Главная цель и контекст; 2) Принятые решения, файлы и команды; 3) Текущий статус и открытые шаги. Без воды и вступлений."
        : "Compact this conversation history to free context window tokens. Return a tight structured Markdown summary (under 350 words): 1) Goal & context; 2) Key decisions, file paths, and commands; 3) Current state & open items. No filler.";

    const userPrompt = [
      focusNote ? `Priority focus: ${focusNote}` : "",
      "Conversation history to compact:",
      transcript,
    ]
      .filter(Boolean)
      .join("\n\n");

    try {
      const ext = this.resolveExternalProvider(settings, model);
      if (ext) {
        const fakeId = `cmp_${Date.now()}`;
        const res = await this.streamConversation({
          streamId: fakeId,
          threadId: fakeId,
          settings,
          model: `ext:${ext.provider.id}:${ext.modelId}`,
          effort: "low",
          megaThink: false,
          history: [
            {
              id: "cmp_u1",
              role: "user",
              content: `${instruction}\n\n${userPrompt}`,
              createdAt: Date.now(),
            },
          ],
          onEvent: () => {},
        });
        const clean = res.content.trim();
        if (clean) return { summary: clean, usedFallback: false };
        return { summary: buildDeterministicFallback(), usedFallback: true };
      }

      const base = normalizeEndpoint(settings.apiUrl);
      const key = readApiKey(settings.keyPath);
      if (!key) {
        return { summary: buildDeterministicFallback(), usedFallback: true };
      }

      const resp = await fetch(`${base}/v1/messages`, {
        redirect: "error",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
        },
        body: JSON.stringify({
          model,
          effort: "low",
          max_tokens: 1024,
          stream: false,
          system: instruction,
          messages: [{ role: "user", content: userPrompt }],
        }),
        signal: AbortSignal.timeout(45_000),
      });

      if (!resp.ok) {
        return { summary: buildDeterministicFallback(), usedFallback: true };
      }

      const data = (await resp.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = (data.content || [])
        .filter((b) => b.type === "text" && typeof b.text === "string")
        .map((b) => b.text)
        .join("\n")
        .trim();

      if (text) return { summary: text, usedFallback: false };
      return { summary: buildDeterministicFallback(), usedFallback: true };
    } catch {
      return { summary: buildDeterministicFallback(), usedFallback: true };
    }
  }
}
