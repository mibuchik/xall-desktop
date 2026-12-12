import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { codeAgentEnvironment } from "./codeRunner";
import type { McpServerConfig, McpServerStatus, McpToolDef } from "../src/lib/types";
import { defaultConfigDir } from "./store";

interface McpConfigFile {
  mcpServers: Record<string, McpServerConfig>;
}

type ApproveLaunch = (name: string, config: McpServerConfig) => Promise<boolean>;

function validatedConfig(value: McpServerConfig): McpServerConfig {
  const { command, args, env, disabled } = value;
  if (typeof command !== "string" || !command.trim() || command.length > 4096 || /[\x00-\x1f\x7f]/.test(command) ||
      (args !== undefined && (!Array.isArray(args) || args.length > 128 || args.some((arg) =>
        typeof arg !== "string" || arg.length > 4096 || /[\x00-\x1f\x7f]/.test(arg)))) ||
      (env !== undefined && (!env || typeof env !== "object" || Array.isArray(env) || Object.entries(env).length > 128 ||
        Object.entries(env).some(([name, entry]) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || typeof entry !== "string" || entry.length > 8192 || entry.includes("\0")))) ||
      (disabled !== undefined && typeof disabled !== "boolean")) {
    throw new Error("Invalid MCP server configuration");
  }
  return { command, args: args ? [...args] : undefined, env: env ? { ...env } : undefined, disabled };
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
        env: codeAgentEnvironment(process.cwd(), this.config.env),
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
      const message = err instanceof Error ? err.message : String(err);
      this.error = Object.values(this.config.env || {}).filter(Boolean).reduce(
        (text, value) => text.replaceAll(value, "[redacted]"), message,
      );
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
  private configs = new Map<string, McpServerConfig>();
  private generation = 0;
  private conns = new Map<string, StdioMcpConnection>();

  constructor(configPath?: string) {
    this.configPath = configPath || path.join(defaultConfigDir(), "mcp.json");
    this.loadConfig();
  }

  private loadConfig(): void {
    this.configs.clear();
    try {
      if (!fs.lstatSync(this.configPath, { throwIfNoEntry: false })?.isFile()) return;
      const parsed = JSON.parse(fs.readFileSync(this.configPath, "utf-8")) as Partial<McpConfigFile>;
      for (const [name, value] of Object.entries(parsed.mcpServers || {})) {
        if (!name.trim() || name.length > 128 || /[\x00-\x1f\x7f]/.test(name)) continue;
        try { this.configs.set(name, validatedConfig(value)); } catch { /* Ignore malformed records. */ }
      }
    } catch { /* Unreadable MCP configuration. */ }
  }

  private saveConfig(): void {
    const dir = path.dirname(this.configPath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${this.configPath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ mcpServers: Object.fromEntries(this.configs) }, null, 2) + "\n",
      { encoding: "utf-8", mode: 0o600, flag: "wx" },
    );
    fs.renameSync(tmp, this.configPath);
  }

  async reloadAll(approve?: ApproveLaunch): Promise<McpServerStatus[]> {
    this.shutdown();
    const generation = this.generation;
    this.loadConfig();
    for (const [name, cfg] of this.configs) {
      if (!cfg.disabled && approve && await approve(name, cfg)) {
        if (generation !== this.generation || this.configs.get(name) !== cfg) break;
        await this.connect(name, cfg);
      }
      if (generation !== this.generation) break;
    }
    return this.listStatus();
  }

  private async connect(name: string, cfg: McpServerConfig): Promise<void> {
    const conn = new StdioMcpConnection(name, cfg);
    this.conns.set(name, conn);
    await conn.connect();
  }

  listStatus(): McpServerStatus[] {
    return [...this.configs].map(([name, cfg]) => {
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

  async upsertServer(name: string, cfg: McpServerConfig, approve?: ApproveLaunch): Promise<McpServerStatus[]> {
    const clean = name.trim();
    if (!clean || clean.length > 128 || /[\x00-\x1f\x7f]/.test(clean)) throw new Error("Invalid MCP server name");
    const checked = validatedConfig(cfg);
    const generation = this.generation;
    if (!checked.disabled && (!approve || !await approve(clean, checked))) return this.listStatus();
    if (generation !== this.generation) return this.listStatus();
    this.generation++;
    this.conns.get(clean)?.close();
    this.conns.delete(clean);
    this.configs.set(clean, checked);
    this.saveConfig();
    if (!checked.disabled) await this.connect(clean, checked);
    return this.listStatus();
  }

  async removeServer(name: string): Promise<McpServerStatus[]> {
    this.generation++;
    this.conns.get(name)?.close();
    this.conns.delete(name);
    this.configs.delete(name);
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
    this.generation++;
    for (const conn of this.conns.values()) {
      conn.close();
    }
    this.conns.clear();
  }
}
