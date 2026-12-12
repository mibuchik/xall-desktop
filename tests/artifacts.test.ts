import { describe, expect, it } from "vitest";
import {
  buildSandboxDocument,
  extensionForArtifact,
  extractThreadArtifacts,
  removeArtifactFromMessageContent,
} from "../src/lib/artifacts";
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

  it("removes explicit xall-artifact and fenced code artifacts cleanly from message markdown", () => {
    const rawExplicit =
      'Intro text.\n<xall-artifact identifier="a" type="html" title="One"><p>1</p></xall-artifact>\n' +
      '<xall-artifact identifier="b" type="svg" title="Two"><svg/></xall-artifact>';
    const afterFirst = removeArtifactFromMessageContent(rawExplicit, "m1", "m1:art:0");
    expect(afterFirst).not.toContain('identifier="a"');
    expect(afterFirst).toContain('identifier="b"');
    expect(afterFirst).toContain("Intro text.");

    const rawFence = "Before\n```mermaid\nflowchart TD\nA-->B\n```\nAfter";
    const afterFence = removeArtifactFromMessageContent(rawFence, "m2", "m2:fence:1");
    expect(afterFence).not.toContain("flowchart TD");
    expect(afterFence).toContain("Before");
    expect(afterFence).toContain("After");
  });
});

it("places the preview policy before any markup from a full or malformed HTML artifact", () => {
  const content = '<!-- marker resembling <head data-note="ignored"> -->\n<!doctype html><html><head><title>Sample</title></head><body><p>Привет</p></body></html>';
  const doc = buildSandboxDocument({
    id: "a", identifier: "demo", title: "Demo", kind: "html", language: "html", content, version: 1, messageId: "m",
  });
  expect(doc.indexOf('http-equiv="Content-Security-Policy"')).toBeLessThan(doc.indexOf("<!-- marker"));
  expect(doc).toContain("connect-src 'none'");
  expect(doc).toContain("base-uri 'none'");
  expect(doc).toContain("<p>Привет</p>");
});
