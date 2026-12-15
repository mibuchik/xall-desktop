import { describe, expect, it } from "vitest";
import { buildChatSystemPrompt, buildModelIdentityAnchor } from "../electron/apiClient";

describe("apiClient chat system prompt and identity anchor", () => {
  it("returns XaLLmi LeM (9B) identity anchor for LeM models", () => {
    const prompt = buildModelIdentityAnchor("xallmi-lem");
    expect(prompt).toContain("XaLLmi LeM (9B)");
    expect(prompt).toContain("XaLL AI");
    expect(prompt).toContain("локально в XaLL Desktop");
  });

  it("identifies IoN as a XaLL profile without claiming authorship or unsupported features", () => {
    const prompt = buildModelIdentityAnchor("xallbi-ion");
    expect(prompt).toContain("XaLLbi IoN");
    expect(prompt).toContain("XaLL AI");
    expect(prompt).toContain("NOTICE.md");
    expect(prompt).not.toMatch(/512K|35B-A3B|MTP|мультимодальное зрение/);
  });

  it("returns dedicated XaLLbi NaM (73B) MoA flagship identity anchor for NaM models (never LeM)", () => {
    for (const id of ["xallbi-nam", "xallbi-nam:latest", "xall-turbo/xallbi-nam:latest"]) {
      const prompt = buildModelIdentityAnchor(id);
      expect(prompt).toContain("XaLLbi NaM (73B)");
      expect(prompt).toContain("Mixture of Architectures");
      expect(prompt).not.toContain("XaLLmi LeM");
    }
  });

  it("returns dedicated identity anchors for XaLLmi HoM and XaLLbi CoM (never LeM)", () => {
    const hom = buildModelIdentityAnchor("xallmi-hom");
    expect(hom).toContain("XaLLmi HoM (9B Compact)");
    expect(hom).toContain("XaLL AI");
    expect(hom).not.toContain("XaLLmi LeM");
    const com = buildModelIdentityAnchor("xallbi-com");
    expect(com).toContain("XaLLbi CoM");
    expect(com).toContain("NOTICE.md");
    expect(com).not.toContain("XaLLmi LeM");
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
