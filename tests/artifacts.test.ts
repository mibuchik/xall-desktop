import { describe, expect, it } from "vitest";
import { buildSandboxDocument, extensionForArtifact, extractThreadArtifacts } from "../src/lib/artifacts";
import type { ChatMessage } from "../src/lib/types";

describe("artifact extraction and sandbox rendering", () => {
  it("extracts explicit xall-artifact tags and increments versions across turns", () => {
    const messages: ChatMessage[] = [
      {
        id: "m1",
        role: "assistant",
        content:
          'Here is v1:\n<xall-artifact identifier="clock" type="html" title="Clock Widget"><h1>12:00</h1></xall-artifact>',
        createdAt: 1,
      },
      {
        id: "m2",
        role: "assistant",
        content:
          'Updated v2:\n<xall-artifact identifier="clock" type="html" title="Clock Widget"><h1>12:01</h1></xall-artifact>',
        createdAt: 2,
      },
    ];

    const { allArtifacts, byMessage } = extractThreadArtifacts(messages);
    expect(allArtifacts).toHaveLength(2);
    expect(allArtifacts[0].version).toBe(1);
    expect(allArtifacts[1].version).toBe(2);
    expect(allArtifacts[1].kind).toBe("html");
    expect(byMessage.get("m1")?.cleanMarkdown).toBe("Here is v1:");
  });

  it("extracts fenced svg and mermaid blocks automatically", () => {
    const messages: ChatMessage[] = [
      {
        id: "m3",
        role: "assistant",
        content: "Diagram:\n```mermaid\nflowchart TD\nA[Desktop] --> B[XaLL API]\n```",
        createdAt: 3,
      },
    ];

    const { allArtifacts } = extractThreadArtifacts(messages);
    expect(allArtifacts).toHaveLength(1);
    expect(allArtifacts[0].kind).toBe("mermaid");
    expect(extensionForArtifact(allArtifacts[0])).toBe("mmd");

    const doc = buildSandboxDocument(allArtifacts[0]);
    expect(doc).toContain("Content-Security-Policy");
    expect(doc).toContain('name="color-scheme" content="dark"');
    expect(doc).toContain("<svg");
    expect(doc).toContain("XaLL API");
  });

  it("injects strict CSP and dark color-scheme into full HTML documents", () => {
    const doc = buildSandboxDocument({
      id: "a1",
      identifier: "demo",
      title: "Demo",
      kind: "html",
      language: "html",
      content: "<!doctype html><html><head><title>Test</title></head><body><p>Ok</p></body></html>",
      version: 1,
      messageId: "m1",
    });
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain('content="dark"');
  });
});
