import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { McpHost } from "../electron/mcpHost";

const tmpDirs: string[] = [];

afterEach(() => {
  while (tmpDirs.length > 0) {
    const d = tmpDirs.pop()!;
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe("McpHost stdio JSON-RPC lifecycle", () => {
  it("spawns a stdio MCP server, discovers tools, and invokes tools/call", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xall-mcp-test-"));
    tmpDirs.push(dir);

    const mockServerPath = path.join(dir, "mock-mcp.mjs");
    fs.writeFileSync(
      mockServerPath,
      `
import readline from "node:readline";
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const req = JSON.parse(line);
  if (req.method === "initialize") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: req.id, result: { protocolVersion: "2024-11-05", capabilities: {} } }) + "\\n");
  } else if (req.method === "tools/list") {
    process.stdout.write(JSON.stringify({
      jsonrpc: "2.0",
      id: req.id,
      result: {
        tools: [{
          name: "echo_upper",
          description: "Returns uppercase text",
          inputSchema: { type: "object", properties: { text: { type: "string" } } }
        }]
      }
    }) + "\\n");
  } else if (req.method === "tools/call") {
    const val = String(req.params?.arguments?.text || "").toUpperCase();
    process.stdout.write(JSON.stringify({
      jsonrpc: "2.0",
      id: req.id,
      result: { content: [{ type: "text", text: "ECHO:" + val }], isError: false }
    }) + "\\n");
  }
});
`,
      "utf-8",
    );

    const cfgPath = path.join(dir, "mcp.json");
    const host = new McpHost(cfgPath);
    try {
      const statuses = await host.upsertServer("demo", {
        command: process.execPath,
        args: [mockServerPath],
      }, async () => true);
      expect(statuses).toHaveLength(1);
      expect(statuses[0].connected).toBe(true);
      expect(statuses[0].tools).toHaveLength(1);
      expect(statuses[0].tools[0].fullName).toBe("mcp__demo__echo_upper");

      const callRes = await host.callToolByFullName("mcp__demo__echo_upper", { text: "xall desktop" });
      expect(callRes.isError).toBe(false);
      expect(callRes.text).toBe("ECHO:XALL DESKTOP");
    } finally {
      host.shutdown();
    }
  });
});

it("keeps persisted servers disconnected unless the launch policy approves them", async () => {
  const dir = fs.mkdtempSync(path.resolve(".mcp-security-test-"));
  const config = path.join(dir, "mcp.json");
  fs.writeFileSync(config, JSON.stringify({ mcpServers: { pending: { command: "nonexistent-test-command" } } }));
  const host = new McpHost(config);
  try {
    expect((await host.reloadAll())[0]).toMatchObject({ name: "pending", connected: false });
    expect((await host.reloadAll())[0].error).toBeUndefined();
  } finally {
    host.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
