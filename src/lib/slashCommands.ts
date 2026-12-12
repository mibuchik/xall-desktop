import type { AppLanguage } from "./types";
import type { SkillEntry } from "./types";

export type SlashScope = "chat" | "code";
export type SlashCategory = "panel" | "agent" | "workflow" | "session";

export interface SlashCommandDef {
  id: string;
  command: string; // without leading slash, e.g. "review"
  scopes: SlashScope[];
  category: SlashCategory;
  takesArg?: boolean;
  argHint?: { ru: string; en: string };
  description: { ru: string; en: string };
}

export interface SlashSuggestionItem {
  id: string;
  insertText: string; // e.g. "/review" or "/skill clean-code-engineer "
  displayCommand: string;
  argHint?: string;
  description: string;
  category: SlashCategory;
  executeOnEnter: boolean; // true if command takes no required arg (runs directly on Enter)
  badge?: string;
}

export interface ParsedSlashCommand {
  command: string; // lowercase without "/"
  args: string;
  raw: string;
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  // Panel navigation (Code workspace)
  {
    id: "overview",
    command: "overview",
    scopes: ["code"],
    category: "panel",
    description: {
      ru: "Открыть корень панели «Обзор»",
      en: "Return to the root Overview panel",
    },
  },
  {
    id: "review",
    command: "review",
    scopes: ["code", "chat"],
    category: "panel",
    takesArg: true,
    argHint: { ru: "[цель]", en: "[target]" },
    description: {
      ru: "Открыть Git Diff (в Коде) или запросить код-ревью",
      en: "Open Git Diff review (Code) or run a code review",
    },
  },
  {
    id: "files",
    command: "files",
    scopes: ["code"],
    category: "panel",
    description: {
      ru: "Открыть дерево файлов репозитория",
      en: "Open repository file tree & viewer",
    },
  },
  {
    id: "terminal",
    command: "terminal",
    scopes: ["code"],
    category: "panel",
    takesArg: true,
    argHint: { ru: "[команда]", en: "[cmd]" },
    description: {
      ru: "Открыть встроенный терминал или сразу выполнить bash-команду",
      en: "Open built-in terminal or execute a bash command immediately",
    },
  },
  {
    id: "extensions",
    command: "extensions",
    scopes: ["code"],
    category: "panel",
    description: {
      ru: "Открыть «Расширения» (Скиллы + MCP-серверы)",
      en: "Open Extensions (Skills + MCP servers)",
    },
  },
  {
    id: "skills",
    command: "skills",
    scopes: ["code"],
    category: "panel",
    description: {
      ru: "Показать установленные скиллы в «Расширениях»",
      en: "View installed skills inside Extensions",
    },
  },
  {
    id: "tasks",
    command: "tasks",
    scopes: ["code"],
    category: "panel",
    description: {
      ru: "Открыть список фоновых задач и их логов",
      en: "Open background tasks and logs",
    },
  },
  {
    id: "artifacts",
    command: "artifacts",
    scopes: ["code"],
    category: "panel",
    description: {
      ru: "Открыть артефакты (Markdown-документы и заметки)",
      en: "Open workspace Markdown artifacts and notes",
    },
  },
  {
    id: "automations",
    command: "automations",
    scopes: ["code"],
    category: "panel",
    description: {
      ru: "Открыть панель локальных автоматизаций по расписанию",
      en: "Open scheduled local Automations panel",
    },
  },
  {
    id: "init",
    command: "init",
    scopes: ["code"],
    category: "agent",
    description: {
      ru: "Просканировать проект и создать/открыть AGENTS.md",
      en: "Scan repository manifests and generate/open AGENTS.md",
    },
  },
  {
    id: "permissions",
    command: "permissions",
    scopes: ["code"],
    category: "session",
    takesArg: true,
    argHint: { ru: "[read-only|workspace-write|full-auto]", en: "[read-only|workspace-write|full-auto]" },
    description: {
      ru: "Переключить режим доступа агента (read-only / workspace-write / full-auto)",
      en: "Switch agent execution permission mode (read-only / workspace-write / full-auto)",
    },
  },
  {
    id: "undo",
    command: "undo",
    scopes: ["code"],
    category: "session",
    description: {
      ru: "Откатить файлы проекта к последнему чекпоинту перед запуском агента",
      en: "Roll back workspace files to the latest pre-run checkpoint",
    },
  },
  {
    id: "status",
    command: "status",
    scopes: ["code", "chat"],
    category: "session",
    description: {
      ru: "Показать занятость контекстного окна, модель, режим доступа и GPU",
      en: "Show context window usage, active model, permissions, and hardware",
    },
  },

  // Agents, delegation & skills (Code tab only)
  {
    id: "subagent",
    command: "subagent",
    scopes: ["code"],
    category: "agent",
    takesArg: true,
    argHint: { ru: "<задача>", en: "<task>" },
    description: {
      ru: "Запустить параллельного субагента в изолированном worktree",
      en: "Launch a parallel subagent in an isolated git worktree",
    },
  },
  {
    id: "side",
    command: "side",
    scopes: ["code"],
    category: "agent",
    takesArg: true,
    argHint: { ru: "<вопрос>", en: "<question>" },
    description: {
      ru: "Задать быстрый боковой вопрос, не сбивая основную задачу",
      en: "Ask a quick side question without interrupting the main task",
    },
  },
  {
    id: "skill",
    command: "skill",
    scopes: ["code"],
    category: "agent",
    takesArg: true,
    argHint: { ru: "<имя> [задача]", en: "<name> [task]" },
    description: {
      ru: "Подключить установленный скилл (SKILL.md) к запросу",
      en: "Attach an installed skill (SKILL.md) to the prompt",
    },
  },

  // AI Workflows
  {
    id: "plan",
    command: "plan",
    scopes: ["code", "chat"],
    category: "workflow",
    takesArg: true,
    argHint: { ru: "<задача>", en: "<task>" },
    description: {
      ru: "Составить пошаговый план реализации и риски до правок",
      en: "Draft a step-by-step implementation plan before editing",
    },
  },
  {
    id: "grill",
    command: "grill",
    scopes: ["code", "chat"],
    category: "workflow",
    takesArg: true,
    argHint: { ru: "<идея/план>", en: "<idea/plan>" },
    description: {
      ru: "Стресс-тест плана: разобрать ключевые развилки по одному вопросу",
      en: "Stress-test a plan by grilling key design decisions one by one",
    },
  },
  {
    id: "fix",
    command: "fix",
    scopes: ["code", "chat"],
    category: "workflow",
    takesArg: true,
    argHint: { ru: "<ошибка>", en: "<bug>" },
    description: {
      ru: "Найти первопричину бага, внести минимальный фикс и проверить",
      en: "Diagnose root cause, apply minimal fix, and verify",
    },
  },
  {
    id: "test",
    command: "test",
    scopes: ["code", "chat"],
    category: "workflow",
    takesArg: true,
    argHint: { ru: "[цель]", en: "[target]" },
    description: {
      ru: "Запустить тесты или написать покрытие на краевые случаи",
      en: "Run tests or add unit test coverage for edge cases",
    },
  },
  {
    id: "explain",
    command: "explain",
    scopes: ["code", "chat"],
    category: "workflow",
    takesArg: true,
    argHint: { ru: "<модуль/код>", en: "<module/code>" },
    description: {
      ru: "Подробно разобрать архитектуру и поток данных",
      en: "Explain architecture, control flow, and edge cases",
    },
  },
  {
    id: "refactor",
    command: "refactor",
    scopes: ["code", "chat"],
    category: "workflow",
    takesArg: true,
    argHint: { ru: "<что упростить>", en: "<target>" },
    description: {
      ru: "Безопасный рефакторинг с сохранением поведения и тестами",
      en: "Safe refactor preserving behavior and green tests",
    },
  },
  {
    id: "compact",
    command: "compact",
    scopes: ["code", "chat"],
    category: "workflow",
    takesArg: true,
    argHint: { ru: "[фокус]", en: "[focus]" },
    description: {
      ru: "Реально сжать старую историю диалога в компактное резюме и освободить токены",
      en: "Compact older conversation turns into a dense summary to free context tokens",
    },
  },

  // Session & Modes
  {
    id: "new",
    command: "new",
    scopes: ["chat"],
    category: "session",
    description: {
      ru: "Создать новый пустой чат",
      en: "Start a fresh empty chat thread",
    },
  },
  {
    id: "clear",
    command: "clear",
    scopes: ["code", "chat"],
    category: "session",
    description: {
      ru: "Очистить ленту запусков (Код) или начать новый чат (Чат)",
      en: "Clear run feed (Code) or start a clean chat (Chat)",
    },
  },
  {
    id: "worktree",
    command: "worktree",
    scopes: ["code"],
    category: "session",
    description: {
      ru: "Переключить флаг --worktree для изолированных веток",
      en: "Toggle --worktree isolation mode",
    },
  },
  {
    id: "continue",
    command: "continue",
    scopes: ["code"],
    category: "session",
    description: {
      ru: "Переключить флаг --continue для продолжения прошлой сессии",
      en: "Toggle --continue session continuation",
    },
  },
  {
    id: "megathink",
    command: "megathink",
    scopes: ["code", "chat"],
    category: "session",
    description: {
      ru: "Переключить режим MegaThink",
      en: "Toggle MegaThink deep reasoning mode",
    },
  },
  {
    id: "model",
    command: "model",
    scopes: ["code", "chat"],
    category: "session",
    takesArg: true,
    argHint: { ru: "<lem|ion|auto>", en: "<lem|ion|auto>" },
    description: {
      ru: "Переключить модель (lem, ion или auto)",
      en: "Switch active model (lem, ion, or auto)",
    },
  },
  {
    id: "effort",
    command: "effort",
    scopes: ["code", "chat"],
    category: "session",
    takesArg: true,
    argHint: { ru: "<low|high|mega|ultra>", en: "<low|high|mega|ultra>" },
    description: {
      ru: "Задать уровень размышлений (Effort)",
      en: "Set reasoning Effort level",
    },
  },
  {
    id: "settings",
    command: "settings",
    scopes: ["code", "chat"],
    category: "session",
    description: {
      ru: "Открыть окно настроек XaLL Desktop",
      en: "Open XaLL Desktop Settings",
    },
  },
  {
    id: "mcp",
    command: "mcp",
    scopes: ["code", "chat"],
    category: "session",
    description: {
      ru: "Открыть настройки локальных MCP-серверов",
      en: "Open local MCP server settings",
    },
  },
  {
    id: "code",
    command: "code",
    scopes: ["chat"],
    category: "session",
    description: {
      ru: "Переключиться во вкладку «Код»",
      en: "Switch to the Code workspace tab",
    },
  },
  {
    id: "projects",
    command: "projects",
    scopes: ["chat"],
    category: "session",
    description: {
      ru: "Переключиться во вкладку «Проекты»",
      en: "Switch to the Projects tab",
    },
  },
  {
    id: "store",
    command: "store",
    scopes: ["code", "chat"],
    category: "session",
    description: {
      ru: "Открыть «Магазин скиллов» (100 скиллов с GitHub)",
      en: "Open the Skills Store (100 skills from GitHub)",
    },
  },
  {
    id: "help",
    command: "help",
    scopes: ["code", "chat"],
    category: "session",
    description: {
      ru: "Показать шпаргалку по всем доступным `/` командам",
      en: "Show reference list of all available `/` commands",
    },
  },
];

export function parseSlashInput(raw: string): ParsedSlashCommand | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return null;
  const match = trimmed.match(/^\/([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  return {
    command: match[1].toLowerCase(),
    args: (match[2] || "").trim(),
    raw: trimmed,
  };
}

/**
 * Compute autocomplete suggestions while the user is typing a `/` command in a composer.
 * - Typing `/` or `/rev` filters all commands for the active scope.
 * - Typing `/skill ` or `/skill cle` dynamically suggests installed skills!
 * - Once a space follows any other command (e.g. `/plan add auth`), the popup closes cleanly.
 */
export function getSlashSuggestions(params: {
  input: string;
  scope: SlashScope;
  language: AppLanguage;
  skills: SkillEntry[];
}): SlashSuggestionItem[] {
  const { input, scope, language, skills } = params;
  if (!input.startsWith("/")) return [];
  if (input.includes("\n")) return [];

  // Dynamic `/skill <query>` autocomplete when typing skill name in Code tab
  const skillMatch = scope === "code" ? input.match(/^\/skill\s+([^\s]*)$/i) : null;
  if (skillMatch) {
    const q = skillMatch[1].toLowerCase();
    return skills
      .filter((s) => !q || s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
      .slice(0, 14)
      .map((s) => ({
        id: `skill:${s.id}`,
        insertText: `/skill ${s.id} `,
        displayCommand: `/skill ${s.id}`,
        description:
          s.description ||
          (language === "ru" ? "Подключить инструкции этого скилла" : "Load this skill's instructions"),
        category: "agent" as const,
        executeOnEnter: false,
        badge: s.source,
      }));
  }

  // Only show command list while typing the command token itself (no whitespace yet)
  if (/\s/.test(input)) return [];

  const q = input.slice(1).toLowerCase();
  const scoped = SLASH_COMMANDS.filter((c) => c.scopes.includes(scope));
  const filtered = scoped.filter((c) => {
    if (!q) return true;
    return (
      c.command.includes(q) ||
      c.description[language].toLowerCase().includes(q) ||
      c.description.en.toLowerCase().includes(q)
    );
  });

  // Sort prefix matches before substring matches
  filtered.sort((a, b) => {
    const aStarts = a.command.startsWith(q) ? 0 : 1;
    const bStarts = b.command.startsWith(q) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return 0;
  });

  return filtered.map((c) => {
    const requiresArgForExecute = Boolean(
      c.takesArg && !["review", "terminal", "test", "compact", "permissions"].includes(c.command),
    );
    return {
      id: `cmd:${c.id}`,
      insertText: c.takesArg ? `/${c.command} ` : `/${c.command}`,
      displayCommand: `/${c.command}`,
      argHint: c.argHint ? c.argHint[language] : undefined,
      description: c.description[language],
      category: c.category,
      executeOnEnter: !requiresArgForExecute,
    };
  });
}

export function buildWorkflowPrompt(
  command: string,
  args: string,
  language: AppLanguage,
): string | null {
  const isRu = language === "ru";
  switch (command) {
    case "plan":
      return isRu
        ? `Сформируй чёткий пошаговый план реализации (архитектура, затронутые файлы, риски и шаги верификации) ДО внесения правок.${args ? `\n\nЗадача: ${args}` : ""}`
        : `Draft a clear step-by-step implementation plan (architecture, affected files, risks, and verification steps) BEFORE editing code.${args ? `\n\nTask: ${args}` : ""}`;
    case "grill":
      return isRu
        ? `Проведи жёсткий стресс-тест идеи/плана: разбери дерево решений и задавай вопросы по ключевым развилкам по одному за раз с рекомендованным вариантом.${args ? `\n\nТема: ${args}` : ""}`
        : `Stress-test this idea/plan by mapping the decision tree and asking key architectural questions one at a time with a recommended option.${args ? `\n\nTopic: ${args}` : ""}`;
    case "fix":
      return isRu
        ? `Проведи диагностику первопричины проблемы, внеси минимальный безопасный фикс без костылей и подтверди исправление проверками.${args ? `\n\nПроблема: ${args}` : ""}`
        : `Diagnose the root cause, apply a minimal clean fix, and verify the resolution with checks/tests.${args ? `\n\nIssue: ${args}` : ""}`;
    case "test":
      return isRu
        ? `Определи тестовый раннер, запусти существующие тесты и при необходимости добавь покрытие краевых случаев.${args ? `\n\nФокус: ${args}` : ""}`
        : `Detect the test runner, execute existing tests, and add edge-case coverage where missing.${args ? `\n\nFocus: ${args}` : ""}`;
    case "explain":
      return isRu
        ? `Подробно и структурированно разбери архитектуру, поток данных и потенциальные подводные камни.${args ? `\n\nОбъект разбора: ${args}` : ""}`
        : `Provide a clear, structured walkthrough of the architecture, data flow, and potential pitfalls.${args ? `\n\nSubject: ${args}` : ""}`;
    case "refactor":
      return isRu
        ? `Выполни безопасный рефакторинг с сохранением внешнего поведения, чистотой интерфейсов и проверкой сборки/тестов.${args ? `\n\nЦель: ${args}` : ""}`
        : `Perform a safe refactor preserving external behavior, clean interfaces, and verifying build/tests stay green.${args ? `\n\nTarget: ${args}` : ""}`;
    case "compact":
      return isRu
        ? "Подведи предельно компактное структурированное резюме текущего состояния задачи: что сделано, принятые решения и ближайшие шаги."
        : "Produce an ultra-compact structured summary of current state: completed work, key decisions, and immediate next steps.";
    case "review":
      return isRu
        ? `Проведи строгое код-ревью (баги, регрессии, безопасность, краевые случаи, читаемость).${args ? `\n\nКонтекст: ${args}` : ""}`
        : `Perform a thorough code review focusing on bugs, regressions, security, edge cases, and maintainability.${args ? `\n\nContext: ${args}` : ""}`;
    default:
      return null;
  }
}

export function buildSlashHelpMarkdown(scope: SlashScope, language: AppLanguage): string {
  const isRu = language === "ru";
  const header = isRu
    ? `### Доступные \`/\` команды (${scope === "code" ? "Код" : "Чат"})\n`
    : `### Available \`/\` Commands (${scope === "code" ? "Code" : "Chat"})\n`;
  const lines = SLASH_COMMANDS.filter((c) => c.scopes.includes(scope)).map((c) => {
    const arg = c.argHint ? ` ${c.argHint[language]}` : "";
    return `- \`/${c.command}${arg}\` — ${c.description[language]}`;
  });
  return `${header}\n${lines.join("\n")}`;
}
