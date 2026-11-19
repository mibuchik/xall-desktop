import fs from "node:fs";
import type {
  ApiHealth,
  AppSettings,
  ChatMessage,
  EffortLevel,
  Project,
  StreamEvent,
  ToolCallRecord,
} from "../src/lib/types";
import { listInstalledSkills, readSkillContent, runSubagentOnce } from "./codeRunner";
import type { McpHost } from "./mcpHost";

const XALL_LEM_IDENTITY_ANCHOR = [
  "Ты — XaLLmi LeM (9B), автономный ИИ-инженер по коду, архитектуре и интерфейсам от компании XaLL AI, работающий локально в XaLL Desktop (контекстное окно 64K с TurboQuant).",
  "На вопросы о том, кто ты, какая модель и кто тебя создал, отвечай прямо и уверенно: ты XaLLmi LeM (9B параметров) от стартапа XaLL AI (пиши в мужском роде: «проверил», «исправил»).",
  "Стиль: отвечай на языке запроса плотно и живо, сразу к сути — без пустых вступлений («давайте разберёмся»), оборотов «не просто X, а Y», искусственных триад, тире-спама, рекламного пафоса и служебных тегов `<system-reminder>`. Никогда не выдумывай неизвестные факты и содержимое файлов — проверяй инструментами.",
].join("\n");

const XALL_ION_IDENTITY_ANCHOR = [
  "Ты — XaLLbi IoN (35B-A3B), флагманский ИИ-инженер и системный архитектор от компании XaLL AI, работающий локально в XaLL Desktop (контекстное окно 64K с TurboQuant).",
  "На вопросы о том, кто ты, какая модель и кто тебя создал, отвечай прямо и уверенно: ты XaLLbi IoN (35B-A3B параметров) от стартапа XaLL AI (пиши в мужском роде: «проверил», «исправил»).",
  "Стиль: отвечай на языке запроса плотно и живо, сразу к сути — без пустых вступлений («давайте разберёмся»), оборотов «не просто X, а Y», искусственных триад, тире-спама, рекламного пафоса и служебных тегов `<system-reminder>`. Никогда не выдумывай неизвестные факты и содержимое файлов — проверяй инструментами.",
].join("\n");

export function buildModelIdentityAnchor(model: string): string {
  if (model.toLowerCase().includes("ion")) {
    return XALL_ION_IDENTITY_ANCHOR;
  }
  return XALL_LEM_IDENTITY_ANCHOR;
}

const ARTIFACT_HINT =
  "When writing substantial standalone HTML/JS/CSS demos, SVG graphics, Mermaid diagrams, or complete self-contained modules intended for preview, you may wrap them in " +
  '<xall-artifact identifier="slug" type="html|svg|mermaid|markdown|code" title="Short Title">...</xall-artifact> or standard fenced code blocks.';

const SUBAGENT_AND_SKILLS_GUIDE = [
  "## Subagents & Skills Guide",
  "- You have built-in tools `xall__spawn_subagent` and `xall__read_skill` in addition to any connected MCP tools.",
  "- Use `xall__spawn_subagent` when a task benefits from delegating an isolated codebase investigation, verification pass, or independent coding sub-task to a background XaLL Code worker.",
  "  * Each subagent starts with fresh context: provide a clear, self-contained `prompt` including goal, target paths, constraints, and expected output format.",
  "  * Set `worktree: true` whenever the subagent will edit files so parallel work never collides with the main working tree.",
  "  * Do NOT duplicate the subagent's work or spawn unnecessary subagents for trivial single-step questions; synthesize the returned result clearly for the user.",
  "- Use `xall__read_skill` whenever the user's request matches an installed skill (or explicitly mentions `/skill <id>`) to load its `SKILL.md` instructions before proceeding.",
].join("\n");

const BUILTIN_TOOLS = [
  {
    name: "xall__spawn_subagent",
    description:
      "Delegate an independent coding, research, audit, or test task to an isolated XaLL Code subagent worker in the active workspace.",
    input_schema: {
      type: "object",
      properties: {
        description: {
          type: "string",
          description: "Short 3-6 word label summarizing the subagent's task.",
        },
        prompt: {
          type: "string",
          description: "Complete, self-contained actionable instructions for the subagent.",
        },
        worktree: {
          type: "boolean",
          description: "Run inside an isolated git worktree (recommended true when editing files).",
        },
        effort: {
          type: "string",
          enum: ["low", "advanced", "high", "mega"],
          description: "Reasoning effort level for the subagent (defaults to high).",
        },
      },
      required: ["description", "prompt"],
    },
  },
  {
    name: "xall__read_skill",
    description: "Read the SKILL.md instructions of an installed skill by its ID before performing a specialized task.",
    input_schema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Exact skill ID from the installed skills list (e.g., 'clean-code-engineer', 'diagnosing-bugs').",
        },
      },
      required: ["id"],
    },
  },
];

function mapChatModelToCodeSpec(model: string): string {
  if (model === "xallbi-ion") return "xall-turbo/xallbi-ion:latest";
  return "xall-turbo/xallmi-lem:latest";
}

function readApiKey(keyPath: string): string | null {
  try {
    if (!keyPath || !fs.existsSync(keyPath)) return null;
    const raw = fs.readFileSync(keyPath, "utf-8").trim();
    return raw || null;
  } catch {
    return null;
  }
}

export class XaLLApiClient {
  private controllers = new Map<string, AbortController>();

  async checkHealth(settings: AppSettings): Promise<ApiHealth> {
    const base = settings.apiUrl.replace(/\/+$/, "");
    const key = readApiKey(settings.keyPath);
    try {
      const hz = await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(2500) });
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
          error: `API key not found at ${settings.keyPath}`,
        };
      }
      const st = await fetch(`${base}/v1/status`, {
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

  stopStream(streamId: string): void {
    const ctrl = this.controllers.get(streamId);
    if (ctrl) {
      ctrl.abort();
      this.controllers.delete(streamId);
    }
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
    mcpHost: McpHost;
    onEvent: (ev: StreamEvent) => void;
  }): Promise<{ content: string; thinking: string; toolCalls: ToolCallRecord[]; routedModel?: string }> {
    const { streamId, threadId, settings, model, effort, megaThink, history, project, mcpHost, onEvent } =
      params;
    const base = settings.apiUrl.replace(/\/+$/, "");
    const key = readApiKey(settings.keyPath);
    if (!key) {
      const msg = `XaLL API key missing at ${settings.keyPath}. Run 'xall-api init' or update key path in Settings.`;
      onEvent({ streamId, threadId, type: "error", error: msg });
      throw new Error(msg);
    }

    const ctrl = new AbortController();
    this.controllers.set(streamId, ctrl);

    const installedSkills = listInstalledSkills(settings.workspaceDir || undefined);
    const systemParts: string[] = [
      buildModelIdentityAnchor(model),
      ARTIFACT_HINT,
      SUBAGENT_AND_SKILLS_GUIDE,
    ];
    if (installedSkills.length > 0) {
      const skillLines = installedSkills
        .slice(0, 40)
        .map((s) => `- \`${s.id}\`${s.description ? `: ${s.description.slice(0, 140)}` : ""}`)
        .join("\n");
      systemParts.push(`Available installed skills (load via \`xall__read_skill\`):\n${skillLines}`);
    }
    if (project) {
      if (project.systemPrompt) {
        systemParts.push(`Project instructions (${project.name}):\n${project.systemPrompt}`);
      }
      if (project.files.length > 0) {
        const filesBlock = project.files
          .map((f) => `--- File: ${f.name} ---\n${f.content.slice(0, 24_000)}`)
          .join("\n\n");
        systemParts.push(`Project knowledge files:\n${filesBlock}`);
      }
    }

    const anthMessages: Array<{ role: "user" | "assistant"; content: unknown }> = [];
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
        anthMessages.push({ role: "user", content: blocks.length === 1 ? m.content : blocks });
      } else if (m.content.trim()) {
        anthMessages.push({ role: "assistant", content: m.content });
      }
    }

    const mcpTools = mcpHost.getActiveTools();
    const anthTools = [
      ...BUILTIN_TOOLS,
      ...mcpTools.map((t) => ({
        name: t.fullName,
        description: `[MCP:${t.serverName}] ${t.description}`,
        input_schema: t.inputSchema,
      })),
    ];

    let fullText = "";
    let fullThinking = "";
    let routedModel: string | undefined;
    const allToolCalls: ToolCallRecord[] = [];
    let finalUsage = { input_tokens: 0, output_tokens: 0 };

    try {
      const maxTurns = anthTools.length > 0 ? 5 : 1;
      for (let turn = 0; turn < maxTurns; turn++) {
        const body: Record<string, unknown> = {
          model,
          effort,
          mega_think: megaThink,
          max_tokens: effort === "ultra_low" ? 2048 : 6144,
          stream: true,
          system: systemParts.join("\n\n"),
          messages: anthMessages,
        };
        if (anthTools.length > 0) {
          body.tools = anthTools;
        }

        const resp = await fetch(`${base}/v1/messages`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": key,
          },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });

        if (!resp.ok || !resp.body) {
          const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
          throw new Error(`XaLL API error (${resp.status}): ${errText.slice(0, 300)}`);
        }

        const hdrModel = resp.headers.get("x-xall-routed-model") || undefined;
        if (hdrModel && !routedModel) {
          routedModel = hdrModel;
          onEvent({ streamId, threadId, type: "routed", routedModel });
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let stopReason = "end_turn";
        let turnText = "";
        const pendingTools = new Map<number, { id: string; name: string; jsonBuf: string }>();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let sepIdx: number;
          while ((sepIdx = buf.indexOf("\n\n")) !== -1) {
            const rawBlock = buf.slice(0, sepIdx);
            buf = buf.slice(sepIdx + 2);
            let dataLine = "";
            for (const line of rawBlock.split("\n")) {
              if (line.startsWith("data:")) {
                dataLine += line.slice(5).trim();
              }
            }
            if (!dataLine) continue;
            let ev: Record<string, unknown>;
            try {
              ev = JSON.parse(dataLine) as Record<string, unknown>;
            } catch {
              continue;
            }
            const evType = String(ev.type || "");
            if (evType === "message_start") {
              const msgObj = ev.message as { usage?: { input_tokens?: number } } | undefined;
              if (msgObj?.usage?.input_tokens) {
                finalUsage.input_tokens = msgObj.usage.input_tokens;
              }
            } else if (evType === "content_block_start") {
              const idx = Number(ev.index ?? 0);
              const cb = ev.content_block as { type?: string; id?: string; name?: string } | undefined;
              if (cb?.type === "tool_use") {
                pendingTools.set(idx, {
                  id: cb.id || `toolu_${Date.now()}_${idx}`,
                  name: cb.name || "",
                  jsonBuf: "",
                });
              }
            } else if (evType === "content_block_delta") {
              const idx = Number(ev.index ?? 0);
              const d = ev.delta as Record<string, unknown> | undefined;
              if (!d) continue;
              if (d.type === "thinking_delta" && typeof d.thinking === "string") {
                fullThinking += d.thinking;
                onEvent({ streamId, threadId, type: "thinking_delta", delta: d.thinking });
              } else if (d.type === "text_delta" && typeof d.text === "string") {
                fullText += d.text;
                turnText += d.text;
                onEvent({ streamId, threadId, type: "text_delta", delta: d.text });
              } else if (d.type === "input_json_delta" && typeof d.partial_json === "string") {
                const pt = pendingTools.get(idx);
                if (pt) pt.jsonBuf += d.partial_json;
              }
            } else if (evType === "message_delta") {
              const d = ev.delta as { stop_reason?: string } | undefined;
              if (d?.stop_reason) stopReason = d.stop_reason;
              const u = ev.usage as { output_tokens?: number } | undefined;
              if (u?.output_tokens) finalUsage.output_tokens += u.output_tokens;
            } else if (evType === "error") {
              const errObj = ev.error as { message?: string } | undefined;
              throw new Error(errObj?.message || "Upstream stream error");
            }
          }
        }

        if (stopReason !== "tool_use" || pendingTools.size === 0) {
          break;
        }

        // Execute local MCP tools and continue the multi-turn loop
        const assistantBlocks: Array<Record<string, unknown>> = [];
        if (turnText) assistantBlocks.push({ type: "text", text: turnText });
        const toolResults: Array<Record<string, unknown>> = [];

        for (const [, pt] of pendingTools) {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = pt.jsonBuf ? (JSON.parse(pt.jsonBuf) as Record<string, unknown>) : {};
          } catch {
            parsedArgs = {};
          }
          assistantBlocks.push({ type: "tool_use", id: pt.id, name: pt.name, input: parsedArgs });
          const rec: ToolCallRecord = {
            id: pt.id,
            serverName: pt.name.startsWith("xall__") ? "xall-core" : "mcp",
            toolName: pt.name,
            input: parsedArgs,
            status: "running",
          };
          allToolCalls.push(rec);
          onEvent({ streamId, threadId, type: "tool_start", toolCall: { ...rec } });

          let res: { serverName: string; toolName: string; text: string; isError: boolean };
          if (pt.name === "xall__read_skill") {
            const skillId = typeof parsedArgs.id === "string" ? parsedArgs.id.trim() : "";
            const loaded = skillId ? readSkillContent(skillId, settings.workspaceDir || undefined) : null;
            res = loaded
              ? {
                  serverName: "xall-core",
                  toolName: "read_skill",
                  text: `# Skill: ${loaded.skill.name} (${loaded.skill.id})\nSource: ${loaded.skill.source}\n\n${loaded.content}`,
                  isError: false,
                }
              : {
                  serverName: "xall-core",
                  toolName: "read_skill",
                  text: `Skill '${skillId}' not found. Available IDs: ${installedSkills.map((s) => s.id).join(", ") || "none"}`,
                  isError: true,
                };
          } else if (pt.name === "xall__spawn_subagent") {
            const subPrompt = typeof parsedArgs.prompt === "string" ? parsedArgs.prompt.trim() : "";
            if (!subPrompt) {
              res = {
                serverName: "xall-core",
                toolName: "spawn_subagent",
                text: "Missing required parameter: prompt",
                isError: true,
              };
            } else {
              const subEffort =
                parsedArgs.effort === "low" ||
                parsedArgs.effort === "advanced" ||
                parsedArgs.effort === "high" ||
                parsedArgs.effort === "mega"
                  ? parsedArgs.effort
                  : "high";
              const subRes = await runSubagentOnce({
                dir: settings.workspaceDir || process.cwd(),
                prompt: subPrompt,
                modelSpec: mapChatModelToCodeSpec(model),
                effort: subEffort,
                worktree: Boolean(parsedArgs.worktree),
                signal: ctrl.signal,
              });
              res = {
                serverName: "xall-core",
                toolName: "spawn_subagent",
                text: `[exit ${subRes.exitCode}]\n${subRes.output}`,
                isError: !subRes.ok,
              };
            }
          } else {
            res = await mcpHost.callToolByFullName(pt.name, parsedArgs);
          }

          rec.serverName = res.serverName;
          rec.toolName = res.toolName;
          rec.output = res.text;
          rec.isError = res.isError;
          rec.status = res.isError ? "error" : "done";
          onEvent({ streamId, threadId, type: "tool_result", toolCall: { ...rec } });
          toolResults.push({
            type: "tool_result",
            tool_use_id: pt.id,
            content: res.text.slice(0, 16_000),
            is_error: res.isError,
          });
        }

        anthMessages.push({ role: "assistant", content: assistantBlocks });
        anthMessages.push({ role: "user", content: toolResults });
      }

      onEvent({ streamId, threadId, type: "done", usage: finalUsage });
      return { content: fullText, thinking: fullThinking, toolCalls: allToolCalls, routedModel };
    } catch (err) {
      if (ctrl.signal.aborted) {
        onEvent({ streamId, threadId, type: "done", usage: finalUsage });
        return { content: fullText, thinking: fullThinking, toolCalls: allToolCalls, routedModel };
      }
      const message = err instanceof Error ? err.message : String(err);
      onEvent({ streamId, threadId, type: "error", error: message });
      throw err;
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
    const base = settings.apiUrl.replace(/\/+$/, "");
    const key = readApiKey(settings.keyPath);
    if (!key) {
      throw new Error(`XaLL API key missing at ${settings.keyPath}`);
    }

    const resp = await fetch(`${base}/v1/messages`, {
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
      throw new Error(`XaLL API error (${resp.status}): ${errText.slice(0, 260)}`);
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
}
