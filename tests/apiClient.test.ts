import { describe, expect, it } from "vitest";
import { buildChatSystemPrompt, buildModelIdentityAnchor } from "../electron/apiClient";

describe("apiClient chat system prompt and identity anchor", () => {
  it("returns XaLLmi LeM (9B) identity anchor for LeM models", () => {
    const prompt = buildModelIdentityAnchor("xallmi-lem");
    expect(prompt).toContain("XaLLmi LeM (9B)");
    expect(prompt).toContain("XaLL AI");
    expect(prompt).toContain("256K");
  });

  it("returns XaLLbi IoN (35B-A3B) identity anchor for IoN models", () => {
    const prompt = buildModelIdentityAnchor("xallbi-ion");
    expect(prompt).toContain("XaLLbi IoN (35B-A3B)");
    expect(prompt).toContain("XaLL AI");
    expect(prompt).toContain("256K");
  });

  it("keeps Chat system prompt completely free of agentic tools, subagents, and skill dumps", () => {
    const chatSys = buildChatSystemPrompt("xallmi-lem", {
      id: "p1",
      name: "Demo Project",
      description: "Desc",
      systemPrompt: "Always answer briefly.",
      files: [{ id: "f1", name: "spec.md", content: "Spec content", size: 12, addedAt: 0 }],
      createdAt: 0,
      updatedAt: 0,
    });
    expect(chatSys).toContain("XaLLmi LeM (9B)");
    expect(chatSys).toContain("xall-artifact");
    expect(chatSys).toContain("Always answer briefly.");
    expect(chatSys).toContain("Spec content");
    expect(chatSys).not.toContain("xall__spawn_subagent");
    expect(chatSys).not.toContain("xall__read_skill");
    expect(chatSys).not.toContain("Available installed skills");
  });
});
