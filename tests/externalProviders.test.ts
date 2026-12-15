import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildChatSystemPrompt, InlineThinkSplitter, XaLLApiClient } from "../electron/apiClient";
import { ProviderSecretsStore, syncExternalProvidersToXallConfig } from "../electron/providerSecrets";
import {
  formatShortModelBadge,
  makeExternalChatModelValue,
  maskApiKey,
  normalizeBaseUrl,
  parseExternalChatModelValue,
  providerEnvVarName,
  slugifyProviderId,
} from "../src/lib/externalProviders";
import type { AppSettings, ExternalApiProvider, StreamEvent } from "../src/lib/types";

const tmpDirs: string[] = [];

function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-ext-api-"));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("externalProviders pure helpers", () => {
  it("round-trips external chat model values even when model IDs contain slashes and colons", () => {
    const v1 = makeExternalChatModelValue("ext_openrouter", "google/gemini-2.5-pro:free");
    expect(parseExternalChatModelValue(v1)).toEqual({
      providerId: "ext_openrouter",
      modelId: "google/gemini-2.5-pro:free",
    });
    expect(parseExternalChatModelValue("xallmi-lem")).toBeNull();
  });

  it("normalizes base URLs and strips accidental endpoint suffixes", () => {
    expect(normalizeBaseUrl("https://api.openai.com/v1/chat/completions/", "openai-compatible")).toBe(
      "https://api.openai.com/v1",
    );
    expect(normalizeBaseUrl("https://api.anthropic.com/v1/messages", "anthropic")).toBe(
      "https://api.anthropic.com",
    );
    expect(normalizeBaseUrl("https://generativelanguage.googleapis.com/v1beta/models/", "gemini")).toBe(
      "https://generativelanguage.googleapis.com/v1beta",
    );
  });

  it("masks API keys and generates collision-free provider IDs and env var names", () => {
    expect(maskApiKey("sk-proj-1234567890abcd")).toBe("sk-p…abcd");
    expect(maskApiKey("short")).toBe("••••••••");
    const existing = new Set(["ext_openai"]);
    expect(slugifyProviderId("OpenAI", existing)).toBe("ext_openai_2");
    expect(providerEnvVarName("ext_open_router")).toBe("XALL_EXT_KEY_OPEN_ROUTER");
    expect(formatShortModelBadge("ext:ext_openrouter:deepseek/deepseek-r1")).toBe("deepseek-r1");
    expect(formatShortModelBadge("xallbi-nam:latest")).toBe("NaM");
    expect(formatShortModelBadge("xall-turbo/xallbi-nam:latest")).toBe("NaM");
    expect(formatShortModelBadge("xallbi-com:latest")).toBe("CoM");
    expect(formatShortModelBadge("xallbi-ion:latest")).toBe("IoN");
    expect(formatShortModelBadge("xallmi-hom:latest")).toBe("HoM");
    expect(formatShortModelBadge("xallmi-lem:latest")).toBe("LeM");
    expect(formatShortModelBadge("xall-auto")).toBe("Auto");
  });

  it("omits XaLLmi LeM identity anchor for external models in Chat system prompt", () => {
    const sys = buildChatSystemPrompt("ext:ext_openai:gpt-4.1");
    expect(sys).not.toContain("XaLLmi LeM");
    expect(sys).not.toContain("XaLLbi IoN");
    expect(sys).toContain("xall-artifact");
  });

  it("splits inline <think> tags cleanly across chunk boundaries", () => {
    const sp = new InlineThinkSplitter();
    const parts = [
      ...sp.push("<thi"),
      ...sp.push("nk>step 1"),
      ...sp.push("</thi"),
      ...sp.push("nk>Final answer"),
      ...sp.flush(),
    ];
    const think = parts.filter((p) => p.kind === "thinking").map((p) => p.text).join("");
    const text = parts.filter((p) => p.kind === "text").map((p) => p.text).join("");
    expect(think).toBe("step 1");
    expect(text).toBe("Final answer");
  });
});

describe("ProviderSecretsStore & xall.json sync", () => {
  it("stores keys with mode 0600 and never writes raw keys into xall.json", () => {
    const dir = makeTmpDir();
    const secretsPath = path.join(dir, "provider-secrets.json");
    const xallCfgPath = path.join(dir, "xall.json");
    fs.writeFileSync(
      xallCfgPath,
      JSON.stringify({
        model: "xall-turbo/xallmi-lem:latest#ultra_low",
        providers: {
          "xall-turbo": { name: "XaLL TurboQuant", models: {} },
          ext_stale: { name: "Old", models: {} },
        },
      }),
      "utf-8",
    );

    const secrets = new ProviderSecretsStore(secretsPath, null);
    const endpoint = { protocol: "openai-compatible", baseUrl: "https://api.openai.com/v1" } as const;
    secrets.setKey("ext_openai", "sk-super-secret-value-9999", endpoint);
    expect(secrets.getKey("ext_openai", endpoint)).toBe("sk-super-secret-value-9999");
    const mode = fs.statSync(secretsPath).mode & 0o777;
    expect(mode).toBe(0o600);

    const providers: ExternalApiProvider[] = [
      {
        id: "ext_openai",
        name: "OpenAI",
        protocol: "openai-compatible",
        baseUrl: "https://api.openai.com/v1",
        models: ["gpt-4.1"],
        enabled: true,
        hasKey: true,
        keyHint: "sk-s…9999",
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: "ext_disabled",
        name: "Disabled",
        protocol: "anthropic",
        baseUrl: "https://api.anthropic.com",
        models: ["claude-sonnet-4-20250514"],
        enabled: false,
        hasKey: true,
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    syncExternalProvidersToXallConfig(providers, xallCfgPath);
    const rawCfg = fs.readFileSync(xallCfgPath, "utf-8");
    expect(rawCfg).not.toContain("sk-super-secret-value-9999");

    const parsed = JSON.parse(rawCfg) as { providers: Record<string, Record<string, unknown>> };
    expect(parsed.providers["xall-turbo"]).toBeDefined();
    expect(parsed.providers.ext_stale).toBeUndefined();
    expect(parsed.providers.ext_disabled).toBeUndefined();
    expect(parsed.providers.ext_openai).toMatchObject({
      name: "OpenAI",
      package: "@xall-ai/ai/providers/openai-compatible",
      env: ["XALL_EXT_KEY_OPENAI"],
      settings: {
        baseURL: "https://api.openai.com/v1",
        apiKey: "{env:XALL_EXT_KEY_OPENAI}",
      },
    });

    const env = secrets.buildCodeEnvOverrides(providers, "ext_openai/gpt-4.1");
    expect(env).toEqual({ XALL_EXT_KEY_OPENAI: "sk-super-secret-value-9999" });
  });
});

describe("XaLLApiClient multi-protocol external streaming & /models discovery", () => {
  async function withMockServer(
    handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
    fn: (baseUrl: string) => Promise<void>,
  ): Promise<void> {
    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    try {
      await fn(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  function baseSettings(providers: ExternalApiProvider[]): AppSettings {
    return {
      apiUrl: "http://127.0.0.1:8787",
      keyPath: "",
      defaultModel: "xallmi-lem",
      defaultEffort: "high",
      megaThink: false,
      workspaceDir: "",
      recentWorkspaces: [],
      theme: "warm-charcoal",
      language: "ru",
      externalProviders: providers,
    };
  }

  it("streams OpenAI-compatible reasoning + content and discovers /models", async () => {
    let seenAuth = "";
    await withMockServer(
      (req, res) => {
        seenAuth = String(req.headers.authorization || "");
        if (req.url === "/v1/models") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ data: [{ id: "gpt-4.1" }, { id: "o4-mini" }] }));
          return;
        }
        if (req.url === "/v1/chat/completions") {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: "Check. " } }] })}\n\n`);
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Hello OpenAI!" } }] })}\n\n`);
          res.write("data: [DONE]\n\n");
          res.end();
          return;
        }
        res.writeHead(404).end();
      },
      async (url) => {
        const secrets = { getKey: (id: string) => (id === "ext_oa" ? "sk-test-oa" : null) };
        const client = new XaLLApiClient(secrets);
        const testRes = await client.testExternalProvider({
          protocol: "openai-compatible",
          baseUrl: `${url}/v1`,
          apiKey: "sk-test-oa",
        });
        expect(testRes.ok).toBe(true);
        expect(testRes.models).toEqual(["gpt-4.1", "o4-mini"]);
        expect(seenAuth).toBe("Bearer sk-test-oa");

        const events: StreamEvent[] = [];
        const res = await client.streamConversation({
          streamId: "s1",
          threadId: "t1",
          settings: baseSettings([
            {
              id: "ext_oa",
              name: "OpenAI",
              protocol: "openai-compatible",
              baseUrl: `${url}/v1`,
              models: ["gpt-4.1"],
              enabled: true,
              hasKey: true,
              createdAt: 1,
              updatedAt: 1,
            },
          ]),
          model: "ext:ext_oa:gpt-4.1",
          effort: "high",
          megaThink: false,
          history: [{ id: "u1", role: "user", content: "Hi", createdAt: 1 }],
          onEvent: (ev) => events.push(ev),
        });
        expect(res.thinking).toBe("Check. ");
        expect(res.content).toBe("Hello OpenAI!");
        expect(events.some((e) => e.type === "done")).toBe(true);
      },
    );
  });

  it("streams Anthropic SSE and discovers /v1/models", async () => {
    let seenKey = "";
    await withMockServer(
      (req, res) => {
        seenKey = String(req.headers["x-api-key"] || "");
        if (req.url === "/v1/models") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ data: [{ id: "claude-sonnet-4-20250514" }] }));
          return;
        }
        if (req.url === "/v1/messages") {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(
            `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", delta: { type: "thinking_delta", thinking: "Plan." } })}\n\n`,
          );
          res.write(
            `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: "Hello Anthropic!" } })}\n\n`,
          );
          res.end();
          return;
        }
        res.writeHead(404).end();
      },
      async (url) => {
        const secrets = { getKey: (id: string) => (id === "ext_ant" ? "sk-ant-key" : null) };
        const client = new XaLLApiClient(secrets);
        const testRes = await client.testExternalProvider({
          protocol: "anthropic",
          baseUrl: url,
          apiKey: "sk-ant-key",
        });
        expect(testRes.ok).toBe(true);
        expect(testRes.models).toEqual(["claude-sonnet-4-20250514"]);
        expect(seenKey).toBe("sk-ant-key");

        const res = await client.streamConversation({
          streamId: "s2",
          threadId: "t2",
          settings: baseSettings([
            {
              id: "ext_ant",
              name: "Anthropic",
              protocol: "anthropic",
              baseUrl: url,
              models: ["claude-sonnet-4-20250514"],
              enabled: true,
              hasKey: true,
              createdAt: 1,
              updatedAt: 1,
            },
          ]),
          model: "ext:ext_ant:claude-sonnet-4-20250514",
          effort: "high",
          megaThink: false,
          history: [{ id: "u1", role: "user", content: "Hi", createdAt: 1 }],
          onEvent: () => {},
        });
        expect(res.thinking).toBe("Plan.");
        expect(res.content).toBe("Hello Anthropic!");
      },
    );
  });

  it("streams Gemini SSE (including thought parts) and discovers /models", async () => {
    let seenGoogKey = "";
    await withMockServer(
      (req, res) => {
        seenGoogKey = String(req.headers["x-goog-api-key"] || "");
        if (req.url?.startsWith("/v1beta/models?pageSize=")) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              models: [
                { name: "models/gemini-2.5-pro", supportedGenerationMethods: ["generateContent"] },
                { name: "models/embedding-001", supportedGenerationMethods: ["embedContent"] },
              ],
            }),
          );
          return;
        }
        if (req.url?.includes("/v1beta/models/gemini-2.5-pro:streamGenerateContent")) {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(
            `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "Reasoning...", thought: true }] } }] })}\n\n`,
          );
          res.write(
            `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "Hello Gemini!" }] } }] })}\n\n`,
          );
          res.end();
          return;
        }
        res.writeHead(404).end();
      },
      async (url) => {
        const secrets = { getKey: (id: string) => (id === "ext_gem" ? "AIza-test-key" : null) };
        const client = new XaLLApiClient(secrets);
        const testRes = await client.testExternalProvider({
          protocol: "gemini",
          baseUrl: `${url}/v1beta`,
          apiKey: "AIza-test-key",
        });
        expect(testRes.ok).toBe(true);
        expect(testRes.models).toEqual(["gemini-2.5-pro"]);
        expect(seenGoogKey).toBe("AIza-test-key");

        const res = await client.streamConversation({
          streamId: "s3",
          threadId: "t3",
          settings: baseSettings([
            {
              id: "ext_gem",
              name: "Google Gemini",
              protocol: "gemini",
              baseUrl: `${url}/v1beta`,
              models: ["gemini-2.5-pro"],
              enabled: true,
              hasKey: true,
              createdAt: 1,
              updatedAt: 1,
            },
          ]),
          model: "ext:ext_gem:gemini-2.5-pro",
          effort: "high",
          megaThink: false,
          history: [{ id: "u1", role: "user", content: "Hi", createdAt: 1 }],
          onEvent: () => {},
        });
        expect(res.thinking).toBe("Reasoning...");
        expect(res.content).toBe("Hello Gemini!");
      },
    );
  });
});
