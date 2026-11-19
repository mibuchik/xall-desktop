import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { McpServerConfig, McpServerStatus, McpToolDef } from "../src/lib/types";
import { defaultConfigDir } from "./store";

interface McpConfigFile {
  mcpServers: Record<string, McpServerConfig>;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

class StdioMcpConnection {
  readonly name: string;
  readonly config: McpServerConfig;
  private proc: ChildProcessWithoutNullStreams | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingRpc>();
  private buffer = "";
  connected = false;
  error?: string;
  tools: McpToolDef[] = [];

  constructor(name: string, config: McpServerConfig) {
    this.name = name;
    this.config = config;
  }

  async connect(timeoutMs = 12_000): Promise<void> {
    if (this.config.disabled) {
      this.connected = false;
      this.tools = [];
      return;
    }
    try {
      this.proc = spawn(this.config.command, this.config.args || [], {
        env: { ...process.env, ...(this.config.env || {}) },
        stdio: ["pipe", "pipe", "pipe"],
      });

      this.proc.stdout.setEncoding("utf-8");
      this.proc.stdout.on("data", (chunk: string) => this.handleStdout(chunk));
      this.proc.stderr.on("data", () => {
        // stderr kept silent unless process crashes
      });
      this.proc.on("error", (err) => {
        this.connected = false;
        this.error = err.message;
        this.rejectAll(err);
      });
      this.proc.on("exit", (code) => {
        this.connected = false;
        if (code !== 0 && code !== null) {
          this.error = `Server exited with code ${code}`;
        }
        this.rejectAll(new Error(`MCP server '${this.name}' exited (${code})`));
      });

      await this.request(
        "initialize",
        {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "xall-desktop", version: "0.1.0" },
        },
        timeoutMs,
      );
      this.notify("notifications/initialized", {});
      const listRes = (await this.request("tools/list", {}, timeoutMs)) as {
        tools?: Array<{ name: string; description?: string; inputSchema?: Record<string, unknown> }>;
      };
      this.tools = (listRes?.tools || []).map((t) => ({
        serverName: this.name,
        name: t.name,
        fullName: `mcp__${this.name}__${t.name}`.replace(/[^a-zA-Z0-9_-]/g, "_"),
        description: t.description || "",
        inputSchema: t.inputSchema || { type: "object", properties: {} },
      }));
      this.connected = true;
      this.error = undefined;
    } catch (err) {
      this.connected = false;
      this.error = err instanceof Error ? err.message : String(err);
      this.close();
    }
  }

  private handleStdout(chunk: string): void {
    this.buffer += chunk;
    let idx: number;
    while ((idx = this.buffer.indexOf("\n")) !== -1) {
      const line = this.buffer.slice(0, idx).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line) as {
          id?: number;
          result?: unknown;
          error?: { message?: string };
        };
        if (typeof msg.id === "number" && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          clearTimeout(p.timer);
          if (msg.error) {
            p.reject(new Error(msg.error.message || "MCP RPC error"));
          } else {
            p.resolve(msg.result);
          }
        }
      } catch {
        // Ignore non-JSON stdout banner lines
      }
    }
  }

  private rejectAll(err: Error): void {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
  }

  private notify(method: string, params: Record<string, unknown>): void {
    if (!this.proc?.stdin.writable) return;
    this.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
  }

  request(method: string, params: Record<string, unknown>, timeoutMs = 25_000): Promise<unknown> {
    if (!this.proc?.stdin.writable) {
      return Promise.reject(new Error(`MCP server '${this.name}' is not running`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP call '${method}' timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.proc!.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }

  async callTool(toolName: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
    const res = (await this.request("tools/call", { name: toolName, arguments: args }, 30_000)) as {
      content?: Array<{ type?: string; text?: string }>;
      isError?: boolean;
    };
    const parts = (res?.content || []).map((c) => (typeof c.text === "string" ? c.text : JSON.stringify(c)));
    return {
      text: parts.join("\n") || "(empty tool output)",
      isError: Boolean(res?.isError),
    };
  }

  close(): void {
    this.rejectAll(new Error("MCP connection closed"));
    if (this.proc) {
      try {
        this.proc.kill("SIGTERM");
      } catch {
        // ignore
      }
      this.proc = null;
    }
    this.connected = false;
  }

  status(): McpServerStatus {
    return {
      name: this.name,
      command: this.config.command,
      args: this.config.args || [],
      disabled: Boolean(this.config.disabled),
      connected: this.connected,
      error: this.error,
      tools: this.tools,
    };
  }
}

export class McpHost {
  readonly configPath: string;
  private configs: Record<string, McpServerConfig> = {};
  private conns = new Map<string, StdioMcpConnection>();

  constructor(configPath?: string) {
    this.configPath = configPath || path.join(defaultConfigDir(), "mcp.json");
    this.loadConfig();
  }

  private loadConfig(): void {
    if (!fs.existsSync(this.configPath)) {
      this.configs = {};
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.configPath, "utf-8")) as Partial<McpConfigFile>;
      this.configs = parsed.mcpServers && typeof parsed.mcpServers === "object" ? parsed.mcpServers : {};
    } catch {
      this.configs = {};
    }
  }

  private saveConfig(): void {
    const dir = path.dirname(this.configPath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(
      this.configPath,
      JSON.stringify({ mcpServers: this.configs }, null, 2) + "\n",
      { encoding: "utf-8", mode: 0o600 },
    );
  }

  async reloadAll(): Promise<McpServerStatus[]> {
    this.shutdown();
    this.loadConfig();
    await Promise.all(
      Object.entries(this.configs).map(async ([name, cfg]) => {
        const conn = new StdioMcpConnection(name, cfg);
        this.conns.set(name, conn);
        await conn.connect();
      }),
    );
    return this.listStatus();
  }

  listStatus(): McpServerStatus[] {
    return Object.entries(this.configs).map(([name, cfg]) => {
      const conn = this.conns.get(name);
      if (conn) return conn.status();
      return {
        name,
        command: cfg.command,
        args: cfg.args || [],
        disabled: Boolean(cfg.disabled),
        connected: false,
        tools: [],
      };
    });
  }

  async upsertServer(name: string, cfg: McpServerConfig): Promise<McpServerStatus[]> {
    const clean = name.trim();
    if (!clean) throw new Error("Server name is required");
    this.conns.get(clean)?.close();
    this.configs[clean] = cfg;
    this.saveConfig();
    const conn = new StdioMcpConnection(clean, cfg);
    this.conns.set(clean, conn);
    await conn.connect();
    return this.listStatus();
  }

  async removeServer(name: string): Promise<McpServerStatus[]> {
    this.conns.get(name)?.close();
    this.conns.delete(name);
    delete this.configs[name];
    this.saveConfig();
    return this.listStatus();
  }

  getActiveTools(): McpToolDef[] {
    const out: McpToolDef[] = [];
    for (const conn of this.conns.values()) {
      if (conn.connected) {
        out.push(...conn.tools);
      }
    }
    return out;
  }

  async callToolByFullName(
    fullName: string,
    args: Record<string, unknown>,
  ): Promise<{ serverName: string; toolName: string; text: string; isError: boolean }> {
    for (const conn of this.conns.values()) {
      if (!conn.connected) continue;
      const match = conn.tools.find((t) => t.fullName === fullName);
      if (match) {
        const res = await conn.callTool(match.name, args);
        return { serverName: conn.name, toolName: match.name, ...res };
      }
    }
    return {
      serverName: "unknown",
      toolName: fullName,
      text: `Tool '${fullName}' is not available or its MCP server is disconnected.`,
      isError: true,
    };
  }

  shutdown(): void {
    for (const conn of this.conns.values()) {
      conn.close();
    }
    this.conns.clear();
  }
}
