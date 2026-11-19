import { describe, expect, it } from "vitest";
import {
  buildSlashHelpMarkdown,
  buildWorkflowPrompt,
  getSlashSuggestions,
  parseSlashInput,
} from "../src/lib/slashCommands";
import type { SkillEntry } from "../src/lib/types";

const SAMPLE_SKILLS: SkillEntry[] = [
  {
    id: "clean-code-engineer",
    name: "clean-code-engineer",
    description: "Clean production engineering standards",
    source: "global",
    filePath: "/tmp/clean-code-engineer/SKILL.md",
  },
  {
    id: "diagnosing-bugs",
    name: "diagnosing-bugs",
    description: "Root-cause diagnosis loop",
    source: "repo",
    filePath: "/tmp/diagnosing-bugs/SKILL.md",
  },
];

describe("slashCommands", () => {
  it("parses slash commands with and without arguments", () => {
    expect(parseSlashInput("/review")).toEqual({
      command: "review",
      args: "",
      raw: "/review",
    });
    expect(parseSlashInput("/Subagent   audit preload IPC\nline2")).toEqual({
      command: "subagent",
      args: "audit preload IPC\nline2",
      raw: "/Subagent   audit preload IPC\nline2",
    });
    expect(parseSlashInput("normal text")).toBeNull();
  });

  it("filters commands by scope and closes after normal command space", () => {
    const codeAll = getSlashSuggestions({ input: "/", scope: "code", language: "ru", skills: SAMPLE_SKILLS });
    const chatAll = getSlashSuggestions({ input: "/", scope: "chat", language: "ru", skills: SAMPLE_SKILLS });

    expect(codeAll.some((c) => c.displayCommand === "/terminal")).toBe(true);
    expect(codeAll.some((c) => c.displayCommand === "/subagent")).toBe(true);
    expect(codeAll.some((c) => c.displayCommand === "/skill")).toBe(true);
    expect(codeAll.some((c) => c.displayCommand === "/new")).toBe(false);
    expect(chatAll.some((c) => c.displayCommand === "/new")).toBe(true);
    expect(chatAll.some((c) => c.displayCommand === "/terminal")).toBe(false);
    expect(chatAll.some((c) => c.displayCommand === "/subagent")).toBe(false);
    expect(chatAll.some((c) => c.displayCommand === "/skill")).toBe(false);

    const revMatches = getSlashSuggestions({ input: "/rev", scope: "code", language: "en", skills: SAMPLE_SKILLS });
    expect(revMatches[0]?.displayCommand).toBe("/review");

    // Once user types a space after a non-skill command, popup closes cleanly
    expect(
      getSlashSuggestions({ input: "/plan add auth", scope: "code", language: "en", skills: SAMPLE_SKILLS }),
    ).toEqual([]);
  });

  it("dynamically suggests installed skills after `/skill ` in code scope only", () => {
    const allSkills = getSlashSuggestions({
      input: "/skill ",
      scope: "code",
      language: "ru",
      skills: SAMPLE_SKILLS,
    });
    expect(allSkills.map((s) => s.displayCommand)).toEqual([
      "/skill clean-code-engineer",
      "/skill diagnosing-bugs",
    ]);

    const filteredCode = getSlashSuggestions({
      input: "/skill diag",
      scope: "code",
      language: "en",
      skills: SAMPLE_SKILLS,
    });
    expect(filteredCode).toHaveLength(1);
    expect(filteredCode[0].insertText).toBe("/skill diagnosing-bugs ");
    expect(filteredCode[0].badge).toBe("repo");

    // Chat scope keeps tools/skills out of pure chat
    expect(
      getSlashSuggestions({
        input: "/skill diag",
        scope: "chat",
        language: "en",
        skills: SAMPLE_SKILLS,
      }),
    ).toEqual([]);
  });

  it("builds workflow prompts and localized help text", () => {
    const planRu = buildWorkflowPrompt("plan", "Сделать кэш", "ru");
    expect(planRu).toContain("пошаговый план");
    expect(planRu).toContain("Сделать кэш");

    const helpEn = buildSlashHelpMarkdown("code", "en");
    expect(helpEn).toContain("/subagent");
    expect(helpEn).toContain("/skill");
    expect(helpEn).toContain("/terminal");
  });
});
