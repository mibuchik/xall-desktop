import {
  AlertCircle,
  ArrowUp,
  AtSign,
  BookOpen,
  BrainCircuit,
  Check,
  Copy,
  FileText,
  FolderOpen,
  Gauge,
  GitBranch,
  History,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  RotateCcw,
  Shield,
  Slash,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Undo2,
  Wrench,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { computeCodeSessionContextUsage } from "../lib/contextBudget";
import { buildReviewFixPrompt } from "../lib/diffReview";
import {
  makeExternalCodeModelSpec,
  parseExternalCodeModelSpec,
  protocolBadgeLabel,
} from "../lib/externalProviders";
import type { UiStrings } from "../lib/i18n";
import { renderMarkdownToRawHtml, safeSetHTML } from "../lib/sanitize";
import {
  buildSlashHelpMarkdown,
  buildWorkflowPrompt,
  getSlashSuggestions,
  parseSlashInput,
  type ParsedSlashCommand,
  type SlashSuggestionItem,
} from "../lib/slashCommands";
import type {
  AppLanguage,
  AppSettings,
  AutomationRule,
  AutomationRuleInput,
  CodeFileNode,
  CodeGitState,
  CodeRunRecord,
  CodeSession,
  DiffReviewComment,
  EffortLevel,
  ExternalApiProvider,
  McpServerStatus,
  PermissionMode,
  SideQuestionRecord,
  SkillEntry,
  WorkspaceArtifactEntry,
  WorkspaceInstructionsSnapshot,
  XaLLDesktopBridge,
} from "../lib/types";
import { AgentsMdModal } from "./AgentsMdModal";
import {
  CodeOverviewPanel,
  type OverviewPanelView,
  type ShellTaskRecord,
  type SubagentRunSummary,
} from "./CodeOverviewPanel";
import { buildEffortSelectOptions, EFFORT_KEYS } from "./Composer";
import { SelectMenu, type SelectOption } from "./SelectMenu";
import { SlashCommandMenu } from "./SlashCommandMenu";
import { XaLLMark } from "./XaLLMark";

interface CodeWorkspaceProps {
  t: UiStrings;
  language: AppLanguage;
  bridge: XaLLDesktopBridge;
  session: CodeSession;
  initialDir: string;
  workspaceError?: string;
  recentDirs: string[];
  mcpServers: McpServerStatus[];
  externalProviders?: ExternalApiProvider[];
  defaultModel: string;
  demoSlashOpen?: boolean;
  onMutateSession: (
    sessionId: string,
    updater: (prev: CodeSession) => CodeSession,
    persist?: boolean,
  ) => void;
  onRegisterRunOwner: (runId: string, sessionId: string) => void;
  onOpenSettings: () => void;
  onOpenMcpSettings: () => void;
  onOpenStore: () => void;
  onWorkspaceDirChanged: (settings: AppSettings) => void;
}

type AgentRunRecord = CodeRunRecord;

const CODE_MODELS: Array<SelectOption<string>> = [
  { value: "xall-turbo/xallbi-nam:latest", label: "XaLLbi NaM (73B MoA · 1M)", description: "1M · 384 эксперта · 70–80 tok/s" },
  { value: "xall-turbo/xallmi-lem:latest", label: "XaLLmi LeM (9B Full)", description: "512K · полная точность" },
  { value: "xall-turbo/xallmi-hom:latest", label: "XaLLmi HoM (9B Compact)", description: "256K · 4.4 ГБ" },
  { value: "xall-turbo/xallbi-ion:latest", label: "XaLLbi IoN (Full)", description: "1M · полные 4-бит" },
  { value: "xall-turbo/xallbi-com:latest", label: "XaLLbi CoM (Compact)", description: "512K · 18.5 ГБ" },
];

function shortDirName(p: string): string {
  const clean = p.replace(/\/+$/, "");
  const parts = clean.split("/");
  return parts[parts.length - 1] || clean || "~";
}

function SafeCodeMarkdown({ markdown }: { markdown: string }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rawHtml = renderMarkdownToRawHtml(markdown);
    void safeSetHTML(el, rawHtml);
  }, [markdown]);

  return <div ref={ref} className="prose" />;
}

function formatToolPreview(input?: Record<string, unknown>): string {
  if (!input) return "";
  for (const key of ["path", "filePath", "command", "pattern", "query", "url", "description"]) {
    const val = input[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim().slice(0, 72);
    }
  }
  return "";
}

function RunCard({
  t,
  run,
  externalProviders = [],
  isRollingBack = false,
  onRerun,
  onSaveArtifact,
  onRollback,
}: {
  t: UiStrings;
  run: AgentRunRecord;
  externalProviders?: ExternalApiProvider[];
  isRollingBack?: boolean;
  onRerun: (run: AgentRunRecord) => void;
  onSaveArtifact?: (run: AgentRunRecord) => Promise<void>;
  onRollback?: (run: AgentRunRecord) => Promise<void>;
}) {
  const [copied, setCopied] = useState(false);
  const [savedArt, setSavedArt] = useState(false);
  const [traceOpen, setTraceOpen] = useState(run.status === "running");
  const userToggledTraceRef = useRef(false);

  useEffect(() => {
    if (userToggledTraceRef.current) return;
    if (run.status === "done" && run.answer.trim()) {
      setTraceOpen(false);
    } else if (
      run.status === "running" &&
      (run.thinking.length > 0 || run.tools.length > 0 || Boolean(run.output.trim()))
    ) {
      setTraceOpen(true);
    }
  }, [run.status, run.answer, run.thinking.length, run.tools.length, run.output]);

  const durationSec =
    run.finishedAt && run.startedAt
      ? ((run.finishedAt - run.startedAt) / 1000).toFixed(1)
      : null;

  const statusLabel =
    run.status === "running"
      ? t.running
      : run.status === "done"
        ? `${t.codeDoneBadge}${durationSec ? ` · ${durationSec}с` : ""}`
        : `${t.codeFailedBadge}${typeof run.exitCode === "number" && run.exitCode !== 0 ? ` (${run.exitCode})` : ""}`;

  const statusColor =
    run.status === "running"
      ? "var(--accent)"
      : run.status === "done"
        ? "var(--ok)"
        : "var(--danger)";

  const cleanAnswer =
    run.answer.trim() ||
    (run.status === "done" && run.tools.length === 0 && run.thinking.length > 0
      ? run.thinking[run.thinking.length - 1].trim()
      : "");
  const cleanRawLog = run.output.trim();
  const hasTrace =
    run.thinking.length > 0 ||
    run.tools.length > 0 ||
    Boolean(cleanRawLog && (run.status === "running" || cleanAnswer || run.errorText));

  const traceSummaryParts: string[] = [];
  if (run.thinking.length > 0) {
    traceSummaryParts.push(
      run.thinkingMs > 0
        ? t.thoughtFor((run.thinkingMs / 1000).toFixed(1))
        : t.codeThinkingLabel,
    );
  }
  if (run.tools.length > 0) {
    traceSummaryParts.push(t.codeToolsCount(run.tools.length));
  }
  if (traceSummaryParts.length === 0 && cleanRawLog) {
    traceSummaryParts.push(t.codeRawLogLabel);
  }
  const traceTitle = traceSummaryParts.length > 0 ? traceSummaryParts.join(" · ") : t.codeWorkTrace;

  const copyPayload = cleanAnswer || run.errorText || cleanRawLog;
  const copyOutput = async () => {
    if (!copyPayload) return;
    try {
      await navigator.clipboard.writeText(copyPayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore
    }
  };

  const extSpec = parseExternalCodeModelSpec(run.modelSpec, externalProviders);
  const lowSpec = run.modelSpec.toLowerCase();
  const modelLabel = extSpec
    ? `${extSpec.modelId} (${extSpec.provider.name})`
    : run.modelSpec.startsWith("ext_") && run.modelSpec.includes("/")
      ? run.modelSpec.slice(run.modelSpec.indexOf("/") + 1)
      : lowSpec.includes("nam")
        ? "XaLLbi NaM"
        : lowSpec.includes("com")
          ? "XaLLbi CoM"
          : lowSpec.includes("ion")
            ? "XaLLbi IoN"
            : lowSpec.includes("hom")
              ? "XaLLmi HoM"
              : "XaLLmi LeM";

  return (
    <article className="code-turn">
      {/* User request bubble (right-aligned, matching ChatView) */}
      <div className="code-user-row">
        <div className="msg-user-bubble code-user-bubble">
          {run.files.length > 0 ? (
            <div className="msg-attachments">
              {run.files.map((f) => (
                <span key={f} className="chip">
                  @{f.split("/").pop()}
                </span>
              ))}
            </div>
          ) : null}
          {run.prompt}
        </div>
      </div>

      {/* Assistant execution trace + dedicated final answer bubble */}
      <div className="code-assistant-col">
        <div className="code-assistant-head">
          <div className="code-assistant-identity">
            <span className="msg-assistant-avatar">
              <XaLLMark size={13} />
            </span>
            <strong className="code-assistant-name">{modelLabel}</strong>
            <span className="chip">{t.effortLabels[run.effort] || run.effort}</span>
            {run.megaThink ? <span className="chip accent">MegaThink</span> : null}
            {run.worktree ? <span className="chip accent">Worktree</span> : null}
            {run.permissionMode && run.permissionMode !== "workspace-write" ? (
              <span className={`chip ${run.permissionMode === "full-auto" ? "accent" : ""}`}>
                {t.permissionLabels[run.permissionMode]}
              </span>
            ) : null}
            {run.rolledBackAt ? <span className="chip">{t.undoRolledBackBadge}</span> : null}
            {run.continueSession ? <span className="chip">{t.codeContinueSession}</span> : null}
          </div>

          <span
            className={`code-status-pill ${run.status === "running" ? "is-running" : ""}`}
            style={{ color: statusColor }}
          >
            <span
              className={`health-dot ${run.status === "running" ? "warn pulse-dot" : run.status === "done" ? "ok" : "err"}`}
            />
            <span className={run.status === "running" ? "shimmer-text" : ""}>{statusLabel}</span>
          </span>
        </div>

        {/* Collapsible process trace (Thinking + Tools + raw log) */}
        {hasTrace ? (
          <details
            className={`code-trace-details ${run.status === "running" ? "is-live" : ""}`}
            open={traceOpen}
            onToggle={(e) => {
              const nextOpen = e.currentTarget.open;
              if (nextOpen !== traceOpen) {
                userToggledTraceRef.current = true;
                setTraceOpen(nextOpen);
              }
            }}
          >
            <summary className="code-trace-summary">
              <span className="code-trace-summary-text">
                {run.status === "running" ? (
                  <span className="shimmer-text">{traceTitle}</span>
                ) : (
                  traceTitle
                )}
              </span>
            </summary>

            <div className="code-trace-body">
              {run.thinking.map((chunk, idx) => (
                <div key={`think_${idx}`} className="code-trace-think">
                  <div className="code-trace-subhead">
                    <BrainCircuit size={13} />
                    <span>{t.codeThinkingLabel}</span>
                  </div>
                  <div className="code-trace-think-text scroller">{chunk}</div>
                </div>
              ))}

              {run.tools.map((step) => {
                const preview = formatToolPreview(step.input);
                const stepColor =
                  step.status === "error"
                    ? "var(--danger)"
                    : step.status === "running"
                      ? "var(--warn)"
                      : "var(--ok)";
                return (
                  <details key={step.id} className="code-trace-tool">
                    <summary className="code-trace-tool-summary">
                      <Wrench size={12} color="var(--accent)" aria-hidden="true" />
                      <strong>{step.tool}</strong>
                      {preview ? <span className="code-trace-tool-arg">{preview}</span> : null}
                      <span className="code-trace-tool-status" style={{ color: stepColor }}>
                        {step.durationMs ? `${(step.durationMs / 1000).toFixed(1)}с` : step.status}
                      </span>
                    </summary>
                    <div className="code-trace-tool-body">
                      {step.input ? (
                        <pre className="scroller">{JSON.stringify(step.input, null, 2)}</pre>
                      ) : null}
                      {step.output ? <pre className="scroller">{step.output}</pre> : null}
                    </div>
                  </details>
                );
              })}

              {cleanRawLog ? <pre className="code-trace-raw scroller">{cleanRawLog}</pre> : null}
            </div>
          </details>
        ) : null}

        {/* Dedicated Final Answer Bubble */}
        {cleanAnswer ? (
          <div className="code-answer-bubble">
            <SafeCodeMarkdown markdown={cleanAnswer} />
          </div>
        ) : run.status === "running" ? (
          <div className="code-answer-bubble is-pending">
            <span className="shimmer-text">{t.codeWorkingStatus}</span>
          </div>
        ) : run.status === "error" ? (
          <div className="code-answer-bubble is-error">
            <div className="code-answer-error-head">
              <AlertCircle size={15} />
              <span>{t.codeFailedBadge}</span>
            </div>
            <pre className="code-answer-error-text scroller">
              {run.errorText || cleanRawLog || statusLabel}
            </pre>
          </div>
        ) : cleanRawLog ? (
          <div className="code-answer-bubble">
            <SafeCodeMarkdown markdown={cleanRawLog} />
          </div>
        ) : null}

        {/* Clean action row below the final answer bubble */}
        {run.status !== "running" ? (
          <div className="code-answer-actions">
            {copyPayload ? (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => void copyOutput()}
                title={t.copy}
                aria-label={t.copy}
              >
                {copied ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
                <span>{copied ? t.copied : t.copy}</span>
              </button>
            ) : null}
            {copyPayload && onSaveArtifact ? (
              <button
                type="button"
                className="btn-ghost"
                onClick={async () => {
                  await onSaveArtifact(run);
                  setSavedArt(true);
                  setTimeout(() => setSavedArt(false), 1600);
                }}
                title={savedArt ? t.codeSavedArtifact : t.codeSaveArtifact}
                aria-label={t.codeSaveArtifact}
              >
                {savedArt ? <Check size={13} color="var(--ok)" /> : <FileText size={13} />}
                <span>{savedArt ? t.codeSavedArtifact : t.codeSaveArtifact}</span>
              </button>
            ) : null}
            {run.checkpointId && onRollback ? (
              <button
                type="button"
                className="btn-ghost"
                disabled={isRollingBack}
                onClick={() => void onRollback(run)}
                title={t.undoCheckpointBtn}
                aria-label={t.undoCheckpointBtn}
              >
                <Undo2 size={13} />
                <span>{isRollingBack ? t.undoRunningLabel : t.undoCheckpointBtn}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onRerun(run)}
              title={t.codeRerun}
              aria-label={t.codeRerun}
            >
              <RotateCcw size={13} />
              <span>{t.codeRerun}</span>
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}

export function CodeWorkspace({
  t,
  language,
  bridge,
  session,
  initialDir,
  workspaceError,
  recentDirs,
  mcpServers,
  externalProviders = [],
  defaultModel,
  demoSlashOpen,
  onMutateSession,
  onRegisterRunOwner,
  onOpenSettings,
  onOpenMcpSettings,
  onOpenStore,
  onWorkspaceDirChanged,
}: CodeWorkspaceProps) {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);

  const codeModelOptions = useMemo<Array<SelectOption<string>>>(() => {
    const opts: Array<SelectOption<string>> = [...CODE_MODELS];
    for (const prov of externalProviders) {
      if (!prov.enabled) continue;
      const proto = protocolBadgeLabel(prov.protocol);
      for (const modelId of prov.models) {
        opts.push({
          value: makeExternalCodeModelSpec(prov.id, modelId),
          label: modelId,
          description: `${prov.name} · ${proto}`,
        });
      }
    }
    return opts;
  }, [externalProviders]);

  const [dir, setDir] = useState(session.workspaceDir || initialDir);
  const [tree, setTree] = useState<CodeFileNode[]>([]);
  const [gitState, setGitState] = useState<CodeGitState | null>(null);
  const [diffBaseBranch, setDiffBaseBranch] = useState("");
  const [sideQuestions, setSideQuestions] = useState<SideQuestionRecord[]>([]);
  const [artifacts, setArtifacts] = useState<WorkspaceArtifactEntry[]>([]);
  const [skills, setSkills] = useState<SkillEntry[]>([]);
  const [instructions, setInstructions] = useState<WorkspaceInstructionsSnapshot | null>(null);
  const [agentsModalOpen, setAgentsModalOpen] = useState(false);
  const [automations, setAutomations] = useState<AutomationRule[]>([]);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  const [inspectorOpen, setInspectorOpen] = useState(urlParams.get("codeInspector") !== "hidden");
  const [panelView, setPanelView] = useState<OverviewPanelView>(() => {
    const q = urlParams.get("codePanel");
    if (
      q === "review" ||
      q === "files" ||
      q === "terminal" ||
      q === "extensions" ||
      q === "automations" ||
      q === "subagents" ||
      q === "side-questions" ||
      q === "background-tasks" ||
      q === "artifacts"
    ) {
      return q;
    }
    return "overview";
  });

  const [prompt, setPrompt] = useState(() => (demoSlashOpen ? "/" : ""));
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashActiveIdx, setSlashActiveIdx] = useState(0);
  const codeTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<string[]>(() =>
    urlParams.get("codeRunDemo") === "1" ? ["electron/apiClient.ts"] : [],
  );
  const [continueSession, setContinueSession] = useState(false);
  const [actionError, setActionError] = useState("");
  const reportError = (error: unknown) => setActionError(error instanceof Error ? error.message : String(error));

  const runs = session.runs;
  const modelSpec = session.modelSpec;
  const effort = session.effort;
  const megaThink = session.megaThink;
  const worktree = session.worktree;
  const permissionMode: PermissionMode = session.permissionMode || "workspace-write";
  const activeRunId = useMemo(
    () => runs.find((r) => r.status === "running")?.id ?? null,
    [runs],
  );
  const codeContextBudget = useMemo(
    () => computeCodeSessionContextUsage(runs, modelSpec),
    [runs, modelSpec],
  );
  const permissionOptions = useMemo<Array<SelectOption<PermissionMode>>>(
    () => [
      {
        value: "read-only",
        label: t.permissionLabels["read-only"],
        description: t.permissionDescriptions["read-only"],
      },
      {
        value: "workspace-write",
        label: t.permissionLabels["workspace-write"],
        description: t.permissionDescriptions["workspace-write"],
      },
      {
        value: "full-auto",
        label: t.permissionLabels["full-auto"],
        description: t.permissionDescriptions["full-auto"],
      },
    ],
    [t.permissionLabels, t.permissionDescriptions],
  );

  const setPermissionMode = useCallback(
    (next: PermissionMode) => {
      onMutateSession(
        session.id,
        (prev) => ({
          ...prev,
          permissionMode: next,
        }),
        true,
      );
    },
    [onMutateSession, session.id],
  );

  useEffect(() => {
    setDir(initialDir);
    setAttachedFiles(urlParams.get("codeRunDemo") === "1" ? ["electron/apiClient.ts"] : []);
  }, [session.id, initialDir, urlParams]);

  const setModelSpec = useCallback(
    (next: string | ((cur: string) => string)) => {
      onMutateSession(
        session.id,
        (prev) => ({
          ...prev,
          modelSpec: typeof next === "function" ? next(prev.modelSpec) : next,
        }),
        true,
      );
    },
    [onMutateSession, session.id],
  );

  const setEffort = useCallback(
    (next: EffortLevel) => {
      onMutateSession(session.id, (prev) => ({ ...prev, effort: next }), true);
    },
    [onMutateSession, session.id],
  );

  const setMegaThink = useCallback(
    (next: boolean | ((cur: boolean) => boolean)) => {
      onMutateSession(
        session.id,
        (prev) => ({
          ...prev,
          megaThink: typeof next === "function" ? next(prev.megaThink) : next,
        }),
        true,
      );
    },
    [onMutateSession, session.id],
  );

  const setWorktree = useCallback(
    (next: boolean | ((cur: boolean) => boolean)) => {
      onMutateSession(
        session.id,
        (prev) => ({
          ...prev,
          worktree: typeof next === "function" ? next(prev.worktree) : next,
        }),
        true,
      );
    },
    [onMutateSession, session.id],
  );

  const setRuns = useCallback(
    (next: AgentRunRecord[] | ((cur: AgentRunRecord[]) => AgentRunRecord[])) => {
      onMutateSession(
        session.id,
        (prev) => {
          const nextRuns = typeof next === "function" ? next(prev.runs) : next;
          return {
            ...prev,
            runs: nextRuns,
            xallSessionId: nextRuns.length === 0 ? undefined : prev.xallSessionId,
            updatedAt: Date.now(),
          };
        },
        true,
      );
    },
    [onMutateSession, session.id],
  );

  const [subagents, setSubagents] = useState<SubagentRunSummary[]>(() =>
    urlParams.get("codeRunDemo") === "1"
      ? [
          {
            id: "sub_demo_1",
            prompt: "Audit IPC preload types & path traversal guards",
            output: "Checked resolveSafeRepoPath across all file operations — 0 issues.",
            status: "done",
            exitCode: 0,
            worktree: true,
            startedAt: Date.now() - 240_000,
          },
          {
            id: "sub_demo_2",
            prompt: "Verify Vite bundle lazy splitting for DOMPurify",
            output: "dist/assets/purify.es.js properly split into separate async chunk.",
            status: "done",
            exitCode: 0,
            worktree: true,
            startedAt: Date.now() - 600_000,
          },
        ]
      : [],
  );

  const [shellTasks, setShellTasks] = useState<ShellTaskRecord[]>(() =>
    urlParams.get("codeRunDemo") === "1"
      ? [
          {
            id: "sh_demo_1",
            command: "bun run typecheck && bun run test",
            output: "$ bun run typecheck && bun run test\nTest Files  4 passed (4)\nTests       10 passed (10)\n",
            status: "done",
            exitCode: 0,
            startedAt: Date.now() - 180_000,
            finishedAt: Date.now() - 178_000,
          },
        ]
      : [],
  );

  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const effortOptions = buildEffortSelectOptions(t);

  const repoOptions = useMemo<Array<SelectOption<string>>>(() => {
    const all = Array.from(new Set([dir, ...recentDirs].filter(Boolean)));
    return all.map((p) => ({
      value: p,
      label: shortDirName(p),
      description: p,
    }));
  }, [dir, recentDirs]);

  const attachedSet = useMemo(() => new Set(attachedFiles), [attachedFiles]);

  const loadWorkspace = async (targetDir: string, baseBranch = diffBaseBranch) => {
    if (!targetDir) {
      setTree([]);
      setGitState(null);
      setSideQuestions([]);
      setArtifacts(await bridge.listWorkspaceArtifacts(""));
      const [nextSkills, nextInst, nextAutos] = await Promise.all([
        bridge.listSkills(undefined),
        bridge.getWorkspaceInstructions(""),
        bridge.listAutomations(undefined),
      ]);
      setSkills(nextSkills);
      setInstructions(nextInst);
      setAutomations(nextAutos);
      return;
    }
    const [nextTree, nextGit, nextSide, nextArts, nextSkills, nextInst, nextAutos] = await Promise.all([
      bridge.getWorkspaceTree(targetDir),
      bridge.getWorkspaceGit(targetDir, baseBranch || undefined),
      bridge.listSideQuestions(targetDir),
      bridge.listWorkspaceArtifacts(targetDir),
      bridge.listSkills(targetDir),
      bridge.getWorkspaceInstructions(targetDir),
      bridge.listAutomations(targetDir),
    ]);
    setTree(nextTree);
    setGitState(nextGit);
    setSideQuestions(nextSide);
    setArtifacts(nextArts);
    setSkills(nextSkills);
    setInstructions(nextInst);
    setAutomations(nextAutos);
  };

  const handleReadSkill = useCallback(
    (skillId: string) => bridge.readSkill(skillId, dir),
    [bridge, dir],
  );

  const slashSuggestions = useMemo(
    () =>
      slashDismissed
        ? []
        : getSlashSuggestions({
            input: prompt,
            scope: "code",
            language,
            skills,
          }),
    [prompt, slashDismissed, language, skills],
  );
  const slashOpen = slashSuggestions.length > 0;

  useEffect(() => {
    setSlashActiveIdx(0);
  }, [prompt]);

  useEffect(() => {
    setDiffBaseBranch("");
    void loadWorkspace(dir, "").catch(reportError);
  }, [dir]);

  useEffect(() => {
    return bridge.onAutomationsChanged((allRules) => {
      setAutomations(dir ? allRules.filter((r) => r.workspaceDir === dir) : allRules);
    });
  }, [bridge, dir]);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [runs.length]);

  // Listen to XaLL Code events for subagents and workspace diff refresh (main session runs are owned by App.tsx)
  useEffect(() => {
    return bridge.onCodeRunEvent((ev) => {
      setSubagents((prev) =>
        prev.map((s) => {
          if (s.id !== ev.runId) return s;
          if (ev.type === "answer" && ev.chunk) {
            return { ...s, output: s.output + (s.output ? "\n" : "") + ev.chunk + "\n" };
          }
          if (ev.type === "tool" && ev.chunk) {
            return { ...s, output: s.output + ev.chunk };
          }
          if (ev.type === "stdout" || ev.type === "stderr") {
            return { ...s, output: s.output + (ev.chunk || "") };
          }
          if (ev.type === "error") {
            return { ...s, output: s.output + (ev.chunk || "") + "\n", status: "error" };
          }
          if (ev.type === "exit") {
            const code = ev.exitCode ?? 0;
            return {
              ...s,
              status: s.status === "error" || code !== 0 ? "error" : "done",
              exitCode: code,
            };
          }
          return s;
        }),
      );

      if (ev.type === "exit" || ev.type === "error") {
        void loadWorkspace(dir).catch(reportError);
      }
    });
  }, [bridge, dir]);

  // Listen to live Shell Terminal events
  useEffect(() => {
    return bridge.onShellEvent((ev) => {
      setShellTasks((prev) =>
        prev.map((task) => {
          if (task.id !== ev.taskId) return task;
          if (ev.type === "stdout" || ev.type === "stderr") {
            return { ...task, output: task.output + (ev.chunk || "") };
          }
          if (ev.type === "error") {
            return {
              ...task,
              output: task.output + (ev.chunk || ""),
              status: "error",
              finishedAt: Date.now(),
            };
          }
          const code = ev.exitCode ?? 0;
          return {
            ...task,
            status: code === 0 ? "done" : "error",
            exitCode: code,
            finishedAt: Date.now(),
          };
        }),
      );
      if (ev.type === "exit") {
        void loadWorkspace(dir).catch(reportError);
      }
    });
  }, [bridge, dir]);

  const switchDir = async (nextDir: string) => {
    try {
      const next = await bridge.activateWorkspaceDir(nextDir);
      setActionError("");
      setDir(next.workspaceDir);
      setAttachedFiles([]);
      onWorkspaceDirChanged(next);
    } catch (error) {
      reportError(error);
    }
  };

  const handlePickFolder = async () => {
    try {
      const picked = await bridge.pickWorkspaceDir();
      if (picked) await switchDir(picked);
    } catch (error) {
      reportError(error);
    }
  };

  const toggleAttachFile = (relPath: string) => {
    setAttachedFiles((prev) =>
      prev.includes(relPath) ? prev.filter((item) => item !== relPath) : [...prev, relPath],
    );
  };

  const startTask = async (
    taskPrompt: string,
    opts?: {
      modelSpec?: string;
      effort?: EffortLevel;
      megaThink?: boolean;
      continueSession?: boolean;
      worktree?: boolean;
      permissionMode?: PermissionMode;
      files?: string[];
    },
  ) => {
    const clean = taskPrompt.trim();
    if (!clean || activeRunId) return;

    const usedModel = opts?.modelSpec ?? modelSpec;
    const usedEffort = opts?.effort ?? effort;
    const usedMega = opts?.megaThink ?? megaThink;
    const usedContinue = opts?.continueSession ?? continueSession;
    const usedWorktree = opts?.worktree ?? worktree;
    const usedPermission = opts?.permissionMode ?? permissionMode;
    const usedFiles = opts?.files ?? [...attachedFiles];
    const targetSessionId = session.id;
    const resumeXallSessionId = session.xallSessionId;

    setActionError("");
    const started = await bridge.runCodeAgent({
      dir,
      prompt: clean,
      modelSpec: usedModel,
      effort: usedEffort,
      megaThink: usedMega,
      files: usedFiles,
      sessionId: resumeXallSessionId,
      continueSession: !resumeXallSessionId && usedContinue,
      worktree: usedWorktree,
      permissionMode: usedPermission,
    }).catch((error: unknown) => { reportError(error); return null; });
    if (!started) return;
    const { runId, checkpointId, effectiveWorktree, permissionMode: resolvedPerm } = started;

    onRegisterRunOwner(runId, targetSessionId);

    const rec: AgentRunRecord = {
      id: runId,
      prompt: clean,
      modelSpec: usedModel,
      effort: usedEffort,
      megaThink: usedMega,
      continueSession: Boolean(resumeXallSessionId) || usedContinue,
      worktree: effectiveWorktree ?? usedWorktree,
      permissionMode: resolvedPerm ?? usedPermission,
      checkpointId,
      files: usedFiles,
      answer: "",
      thinking: [],
      thinkingMs: 0,
      tools: [],
      output: "",
      status: "running",
      startedAt: Date.now(),
    };
    onMutateSession(
      targetSessionId,
      (prev) => ({
        ...prev,
        title:
          prev.title === "New code chat"
            ? clean.replace(/\s+/g, " ").slice(0, 56)
            : prev.title,
        workspaceDir: dir || prev.workspaceDir,
        modelSpec: usedModel,
        effort: usedEffort,
        megaThink: usedMega,
        worktree: usedWorktree,
        permissionMode: resolvedPerm ?? usedPermission,
        runs: [...prev.runs, rec],
        updatedAt: Date.now(),
      }),
      true,
    );
    setPrompt("");
  };

  const handleStopAgent = async () => {
    if (!activeRunId) return;
    const id = activeRunId;
    await bridge.stopCodeAgent(id);
    setRuns((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              errorText: r.errorText || t.stoppedByUser.trim(),
              output: r.output + t.stoppedByUser,
              status: "error",
              finishedAt: Date.now(),
            }
          : r,
      ),
    );
  };

  const handleLaunchSubagent = async (subPrompt: string) => {
    setActionError("");
    const started = await bridge.runCodeAgent({
      dir,
      prompt: subPrompt,
      modelSpec,
      effort,
      megaThink: false,
      worktree: true,
    }).catch((error: unknown) => { reportError(error); return null; });
    if (!started) return;
    const { runId } = started;
    setSubagents((prev) => [
      {
        id: runId,
        prompt: subPrompt,
        output: "",
        status: "running",
        worktree: true,
        startedAt: Date.now(),
      },
      ...prev,
    ]);
  };

  const handleStopSubagent = async (runId: string) => {
    await bridge.stopCodeAgent(runId);
    setSubagents((prev) =>
      prev.map((s) =>
        s.id === runId ? { ...s, output: s.output + t.stoppedByUser, status: "error" } : s,
      ),
    );
  };

  const handleRunShell = async (command: string) => {
    setActionError("");
    const started = await bridge
      .runShellCommand({ dir, command, permissionMode })
      .catch((error: unknown) => { reportError(error); return null; });
    const taskId = started?.taskId;
    if (!taskId) return;
    setShellTasks((prev) => [
      {
        id: taskId,
        command,
        output: `$ ${command}\n`,
        status: "running",
        startedAt: Date.now(),
      },
      ...prev,
    ]);
  };

  const handleStopShell = async (taskId: string) => {
    await bridge.stopShellCommand(taskId);
    setShellTasks((prev) =>
      prev.map((item) =>
        item.id === taskId
          ? { ...item, output: item.output + t.stoppedByUser, status: "error", finishedAt: Date.now() }
          : item,
      ),
    );
  };

  const handleAskSideQuestion = async (qPrompt: string): Promise<SideQuestionRecord> => {
    const rec = await bridge.askSideQuestion({ dir, prompt: qPrompt, model: defaultModel });
    setSideQuestions((prev) => [rec, ...prev.filter((item) => item.id !== rec.id)]);
    return rec;
  };

  const handleDeleteSideQuestion = async (id: string) => {
    await bridge.deleteSideQuestion(id);
    setSideQuestions((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveNote = async (title: string, content: string): Promise<WorkspaceArtifactEntry> => {
    const created = await bridge.saveWorkspaceNote(dir || "__global__", title, content);
    setArtifacts((prev) => [created, ...prev]);
    return created;
  };

  const handleDeleteNote = async (id: string) => {
    await bridge.deleteWorkspaceNote(id, dir || "__global__");
    setArtifacts((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveRunAsArtifact = async (run: AgentRunRecord) => {
    const cleanTitle = run.prompt.replace(/\s+/g, " ").trim().slice(0, 56) || "Plan Artifact";
    const body = (run.answer || run.output).trim();
    await handleSaveNote(cleanTitle, `# ${cleanTitle}\n\n${body}`);
  };

  const handleDiscardFile = async (relPath: string) => {
    const res = await bridge.discardWorkspaceFile(dir, relPath);
    if (res.ok) {
      await loadWorkspace(dir);
    }
  };

  const handleResetBaseline = async () => {
    const next = await bridge.resetWorkspaceBaseline(dir);
    setGitState(next);
  };

  const handleInitGit = async () => {
    const res = await bridge.initWorkspaceGit(dir);
    if (res.ok) {
      await loadWorkspace(dir);
    }
  };

  const handleChangeDiffBaseBranch = (nextBase: string) => {
    setDiffBaseBranch(nextBase);
    if (dir) {
      void bridge
        .getWorkspaceGit(dir, nextBase || undefined)
        .then(setGitState)
        .catch(reportError);
    }
  };

  const handleRollbackCheckpoint = async (run: AgentRunRecord) => {
    if (!dir || !run.checkpointId || rollingBackId) return;
    setActionError("");
    setRollingBackId(run.id);
    try {
      const res = await bridge.rollbackCheckpoint(dir, run.checkpointId);
      if (!res.ok) {
        if (res.error && !res.error.includes("cancelled")) {
          setActionError(res.error);
        }
        return;
      }
      const nowTs = Date.now();
      setRuns((prev) =>
        prev.map((item) => (item.id === run.id ? { ...item, rolledBackAt: nowTs } : item)),
      );
      await loadWorkspace(dir);
      const summary =
        language === "ru"
          ? `Откат к чекпоинту перед задачей **«${run.prompt.slice(0, 72)}»** выполнен.\n- Восстановлено файлов: **${res.restoredFiles.length}**${res.restoredFiles.length > 0 ? ` (\`${res.restoredFiles.slice(0, 8).join("`, `")}\`)` : ""}\n- Удалено новых файлов: **${res.deletedFiles.length}**`
          : `Rolled back workspace to checkpoint before **"${run.prompt.slice(0, 72)}"**.\n- Restored files: **${res.restoredFiles.length}**${res.restoredFiles.length > 0 ? ` (\`${res.restoredFiles.slice(0, 8).join("`, `")}\`)` : ""}\n- Removed created files: **${res.deletedFiles.length}**`;
      pushSystemNoticeCard("/undo", summary);
    } catch (error) {
      reportError(error);
    } finally {
      setRollingBackId(null);
    }
  };

  const handleSendDiffComments = (comments: DiffReviewComment[]) => {
    if (comments.length === 0) return;
    const { prompt: reviewPrompt, files } = buildReviewFixPrompt(comments, language);
    void startTask(reviewPrompt, { files });
  };

  const handleSaveAutomation = async (input: AutomationRuleInput): Promise<AutomationRule> => {
    const saved = await bridge.saveAutomation(input);
    setAutomations((prev) => {
      const exists = prev.some((r) => r.id === saved.id);
      return exists ? prev.map((r) => (r.id === saved.id ? saved : r)) : [saved, ...prev];
    });
    return saved;
  };

  const handleDeleteAutomation = async (id: string) => {
    await bridge.deleteAutomation(id);
    setAutomations((prev) => prev.filter((r) => r.id !== id));
  };

  const handleRunAutomationNow = async (id: string) => {
    const updated = await bridge.runAutomationNow(id);
    if (updated) {
      setAutomations((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    }
    if (dir) void loadWorkspace(dir).catch(reportError);
  };

  const pushSystemNoticeCard = (title: string, body: string) => {
    const now = Date.now();
    setRuns((prev) => [
      ...prev,
      {
        id: `sys_${now}_${Math.random().toString(36).slice(2, 6)}`,
        prompt: title,
        modelSpec,
        effort,
        megaThink,
        continueSession: false,
        worktree: false,
        files: [],
        answer: body,
        thinking: [],
        thinkingMs: 0,
        tools: [],
        output: "",
        status: "done",
        exitCode: 0,
        startedAt: now,
        finishedAt: now,
      },
    ]);
  };

  const executeCodeSlash = async (cmd: ParsedSlashCommand): Promise<boolean> => {
    const { command, args } = cmd;

    // Panel navigation commands
    if (command === "overview") {
      setInspectorOpen(true);
      setPanelView("overview");
      return true;
    }
    if (command === "review") {
      setInspectorOpen(true);
      setPanelView("review");
      if (args) {
        const expanded = buildWorkflowPrompt("review", args, language);
        if (expanded) void startTask(expanded);
      }
      return true;
    }
    if (command === "files") {
      setInspectorOpen(true);
      setPanelView("files");
      return true;
    }
    if (command === "terminal") {
      setInspectorOpen(true);
      setPanelView("terminal");
      if (args) {
        void handleRunShell(args);
      }
      return true;
    }
    if (command === "extensions" || command === "skills") {
      setInspectorOpen(true);
      setPanelView("extensions");
      return true;
    }
    if (command === "tasks") {
      setInspectorOpen(true);
      setPanelView("background-tasks");
      return true;
    }
    if (command === "artifacts") {
      setInspectorOpen(true);
      setPanelView("artifacts");
      return true;
    }
    if (command === "automations") {
      setInspectorOpen(true);
      setPanelView("automations");
      return true;
    }
    if (command === "init") {
      if (!dir) {
        pushSystemNoticeCard(
          "/init",
          language === "ru"
            ? "Сначала откройте папку проекта, чтобы сгенерировать `AGENTS.md`."
            : "Open a project folder first to generate `AGENTS.md`.",
        );
        return true;
      }
      const autoSave = args.toLowerCase() === "save" || args.toLowerCase() === "--save";
      const res = await bridge.initWorkspaceInstructions(dir, autoSave);
      setInstructions({
        ...res.snapshot,
        repoContent: autoSave ? res.snapshot.repoContent : res.draft,
      });
      if (autoSave) {
        pushSystemNoticeCard(
          "/init",
          language === "ru"
            ? `Создан и сохранён \`${res.snapshot.repoPath}\` (${res.draft.length} символов).`
            : `Generated and saved \`${res.snapshot.repoPath}\` (${res.draft.length} chars).`,
        );
      } else {
        setAgentsModalOpen(true);
      }
      return true;
    }
    if (command === "permissions") {
      const low = args.toLowerCase().trim();
      const modes: PermissionMode[] = ["read-only", "workspace-write", "full-auto"];
      let nextMode: PermissionMode;
      if (low === "read-only" || low === "readonly" || low === "ro") {
        nextMode = "read-only";
      } else if (low === "workspace-write" || low === "write" || low === "default") {
        nextMode = "workspace-write";
      } else if (low === "full-auto" || low === "auto" || low === "full") {
        nextMode = "full-auto";
      } else {
        const idx = modes.indexOf(permissionMode);
        nextMode = modes[(idx + 1) % modes.length];
      }
      setPermissionMode(nextMode);
      pushSystemNoticeCard(
        `/permissions ${nextMode}`,
        `**${t.permissionLabels[nextMode]}** — ${t.permissionDescriptions[nextMode]}`,
      );
      return true;
    }
    if (command === "undo") {
      const latestCheckpointRun = [...runs]
        .reverse()
        .find((r) => Boolean(r.checkpointId) && !r.rolledBackAt);
      if (!latestCheckpointRun) {
        pushSystemNoticeCard(
          "/undo",
          language === "ru"
            ? "Нет активного чекпоинта для отката в этой сессии."
            : "No active checkpoint available to roll back in this session.",
        );
        return true;
      }
      await handleRollbackCheckpoint(latestCheckpointRun);
      return true;
    }
    if (command === "status") {
      const ckptCount = runs.filter((r) => Boolean(r.checkpointId)).length;
      const enabledAutos = automations.filter((a) => a.enabled).length;
      const agentsLine = instructions?.repoExists
        ? `\`${instructions.repoPath}\` (${instructions.repoContent.length} chars)`
        : instructions?.globalExists
          ? `Global \`${instructions.globalPath}\``
          : language === "ru"
            ? "не настроен (`/init`)"
            : "not configured (`/init`)";
      const md =
        language === "ru"
          ? [
              "### Статус сессии XaLL Code",
              `- **Модель:** \`${modelSpec}\` (Effort: \`${effort}\`${megaThink ? ", MegaThink" : ""})`,
              `- **Контекст:** \`${codeContextBudget.formattedUsed} / ${codeContextBudget.formattedLimit}\` (**${codeContextBudget.pct}%**) · запусков: **${runs.length}**`,
              `- **Режим доступа:** **${t.permissionLabels[permissionMode]}** (\`${permissionMode}\`)`,
              `- **Память AGENTS.md:** ${agentsLine}`,
              `- **Чекпоинты (/undo):** ${ckptCount} · **Автоматизации:** ${enabledAutos}/${automations.length}`,
            ].join("\n")
          : [
              "### XaLL Code Session Status",
              `- **Model:** \`${modelSpec}\` (Effort: \`${effort}\`${megaThink ? ", MegaThink" : ""})`,
              `- **Context Window:** \`${codeContextBudget.formattedUsed} / ${codeContextBudget.formattedLimit}\` (**${codeContextBudget.pct}%**) · runs: **${runs.length}**`,
              `- **Permissions:** **${t.permissionLabels[permissionMode]}** (\`${permissionMode}\`)`,
              `- **AGENTS.md Memory:** ${agentsLine}`,
              `- **Checkpoints (/undo):** ${ckptCount} · **Automations:** ${enabledAutos}/${automations.length}`,
            ].join("\n");
      pushSystemNoticeCard("/status", md);
      return true;
    }
    if (command === "compact") {
      if (runs.length <= 2) {
        pushSystemNoticeCard("/compact", t.compactNothingToDo);
        return true;
      }
      const kept = runs.slice(-2);
      const older = runs.slice(0, -2);
      const bullets = older
        .map((r, i) => {
          const outcome = (r.answer || r.output || r.errorText || "").replace(/\s+/g, " ").trim().slice(0, 180);
          return `${i + 1}. **${r.prompt.replace(/\s+/g, " ").slice(0, 90)}** → ${outcome || r.status}`;
        })
        .join("\n");
      const nowTs = Date.now();
      const summaryRun: AgentRunRecord = {
        id: `cmp_code_${nowTs}`,
        prompt: `/compact${args ? ` ${args}` : ""}`,
        modelSpec,
        effort,
        megaThink: false,
        continueSession: false,
        worktree: false,
        files: [],
        answer:
          language === "ru"
            ? `### Сжатая история XaLL Code (${older.length} запусков)\n\n${bullets}\n\n> Сессия CLI сброшена — следующий запуск стартует с чистым окном контекста.`
            : `### Compacted XaLL Code History (${older.length} runs)\n\n${bullets}\n\n> CLI session reset — next run starts with a clean context window.`,
        thinking: [],
        thinkingMs: 0,
        tools: [],
        output: "",
        status: "done",
        exitCode: 0,
        startedAt: nowTs,
        finishedAt: nowTs,
      };
      onMutateSession(
        session.id,
        (prev) => ({
          ...prev,
          xallSessionId: undefined,
          runs: [summaryRun, ...kept],
          updatedAt: nowTs,
        }),
        true,
      );
      return true;
    }

    // Delegation & Side Q&A
    if (command === "subagent") {
      setInspectorOpen(true);
      setPanelView("subagents");
      if (args) {
        void handleLaunchSubagent(args);
      }
      return true;
    }
    if (command === "side") {
      setInspectorOpen(true);
      setPanelView("side-questions");
      if (args) {
        void handleAskSideQuestion(args);
      }
      return true;
    }
    if (command === "skill") {
      const m = args.match(/^([^\s]+)(?:\s+([\s\S]*))?$/);
      if (!m) {
        setInspectorOpen(true);
        setPanelView("extensions");
        return true;
      }
      const skillId = m[1];
      const taskBody = (m[2] || "").trim();
      const loaded = await bridge.readSkill(skillId, dir);
      if (!loaded) {
        pushSystemNoticeCard(
          `/skill ${skillId}`,
          language === "ru"
            ? `Скилл «${skillId}» не найден. Доступные: ${skills.map((s) => s.id).join(", ") || "нет"}`
            : `Skill '${skillId}' not found. Available: ${skills.map((s) => s.id).join(", ") || "none"}`,
        );
        return true;
      }
      const combinedPrompt = [
        `[Skill loaded: ${loaded.skill.name} (${loaded.skill.id})]`,
        loaded.content.slice(0, 12_000),
        "",
        taskBody ||
          (language === "ru"
            ? "Примени правила этого скилла к текущему репозиторию."
            : "Apply this skill's rules to the current repository."),
      ].join("\n");
      void startTask(combinedPrompt);
      return true;
    }

    // Session & toggle commands
    if (command === "clear") {
      setRuns([]);
      return true;
    }
    if (command === "worktree") {
      setWorktree((v) => !v);
      return true;
    }
    if (command === "continue") {
      setContinueSession((v) => !v);
      return true;
    }
    if (command === "megathink") {
      setMegaThink((v) => !v);
      return true;
    }
    if (command === "model") {
      const low = args.toLowerCase();
      if (low.includes("com")) {
        setModelSpec("xall-turbo/xallbi-com:latest");
      } else if (low.includes("ion") || low.includes("35")) {
        setModelSpec("xall-turbo/xallbi-ion:latest");
      } else if (low.includes("hom")) {
        setModelSpec("xall-turbo/xallmi-hom:latest");
      } else if (low.includes("lem") || low.includes("9")) {
        setModelSpec("xall-turbo/xallmi-lem:latest");
      } else {
        setModelSpec((cur) => {
          const idx = CODE_MODELS.findIndex((m) => m.value === cur);
          return CODE_MODELS[(idx + 1) % CODE_MODELS.length].value;
        });
      }
      return true;
    }
    if (command === "effort") {
      const normalized = args.toLowerCase() as EffortLevel;
      if (EFFORT_KEYS.includes(normalized)) {
        setEffort(normalized);
      } else {
        pushSystemNoticeCard(`/effort`, `Доступные уровни: ${EFFORT_KEYS.join(", ")}`);
      }
      return true;
    }
    if (command === "settings") {
      onOpenSettings();
      return true;
    }
    if (command === "mcp") {
      onOpenMcpSettings();
      return true;
    }
    if (command === "store") {
      onOpenStore();
      return true;
    }
    if (command === "help") {
      pushSystemNoticeCard("/help", buildSlashHelpMarkdown("code", language));
      return true;
    }

    // AI Workflow commands (/plan, /grill, /fix, /test, /explain, /refactor, /compact)
    const workflow = buildWorkflowPrompt(command, args, language);
    if (workflow) {
      void startTask(workflow);
      return true;
    }

    return false;
  };

  const submitPromptInput = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const parsed = parseSlashInput(clean);
    if (parsed) {
      const handled = await executeCodeSlash(parsed);
      if (handled) {
        setPrompt("");
        setSlashDismissed(false);
        return;
      }
    }
    await startTask(clean);
  };

  const selectSlashItem = (item: SlashSuggestionItem, fromTab = false) => {
    if (!fromTab && item.executeOnEnter) {
      void submitPromptInput(item.insertText);
      return;
    }
    setPrompt(item.insertText);
    setSlashDismissed(false);
    requestAnimationFrame(() => codeTextareaRef.current?.focus());
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashActiveIdx((prev) => (prev + 1) % slashSuggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashActiveIdx((prev) => (prev - 1 + slashSuggestions.length) % slashSuggestions.length);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const item = slashSuggestions[slashActiveIdx];
        if (item) selectSlashItem(item, true);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        const item = slashSuggestions[slashActiveIdx];
        if (item) selectSlashItem(item, false);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitPromptInput(prompt);
    }
  };

  const changedFilesCount = gitState?.files.length || 0;

  return (
    <section className="view-pane" aria-label={t.codeTitle}>
      {/* Compact Workspace Bar */}
      <header className="code-topbar">
        {workspaceError || actionError ? <p role="alert" style={{ color: "var(--danger)", margin: "8px 16px" }}>{workspaceError || actionError}</p> : null}
      <div className="code-topbar-left">
          {dir ? (
            <div className="code-repo-picker">
              <FolderOpen size={15} color="var(--accent)" />
              <SelectMenu
                value={dir}
                options={repoOptions}
                onChange={(next) => void switchDir(next)}
                ariaLabel={t.codeRecentRepos}
                placement="down"
              />
            </div>
          ) : null}

          <button type="button" className="btn-ghost" onClick={() => void handlePickFolder()}>
            {!dir ? <FolderOpen size={14} color="var(--accent)" /> : null}
            {t.openFolder}
          </button>

          {gitState ? (
            <button
              type="button"
              className="code-git-pill"
              onClick={() => {
                setInspectorOpen(true);
                setPanelView("review");
              }}
              title={t.gitStatusAndDiff}
            >
              {gitState.isGitRepo ? (
                <>
                  <GitBranch size={12} color="var(--accent)" />
                  <span>{gitState.branch}</span>
                </>
              ) : (
                <>
                  <History size={12} color="var(--accent)" />
                  <span>{t.snapshotModeBadge}</span>
                </>
              )}
              {changedFilesCount > 0 ? (
                <>
                  <span className="code-sep">·</span>
                  <span>{t.filesCount(changedFilesCount)}</span>
                  <span className="diff-stat-add">+{gitState.totalAdded}</span>
                  <span className="diff-stat-del">-{gitState.totalRemoved}</span>
                </>
              ) : null}
            </button>
          ) : null}

          <button
            type="button"
            className={`code-git-pill ${instructions?.repoExists ? "agents-active" : ""}`}
            onClick={() => setAgentsModalOpen(true)}
            title={instructions?.repoExists ? t.agentsMdLoaded : t.agentsMdMissing}
          >
            <BookOpen size={12} color={instructions?.repoExists ? "var(--ok)" : "var(--text-muted)"} />
            <span>{t.agentsMdLabel}</span>
            {instructions?.repoExists ? <span className="health-dot ok" /> : null}
          </button>

          <div className={`code-perm-picker perm-${permissionMode}`}>
            <Shield
              size={12}
              color={
                permissionMode === "read-only"
                  ? "var(--text-muted)"
                  : permissionMode === "full-auto"
                    ? "var(--warn)"
                    : "var(--accent)"
              }
            />
            <SelectMenu
              value={permissionMode}
              options={permissionOptions}
              onChange={setPermissionMode}
              ariaLabel={t.permissionModeLabel}
              placement="down"
            />
          </div>
        </div>

        <div className="code-topbar-right">
          {runs.length > 0 && !activeRunId ? (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setRuns([])}
              title={t.codeClearHistory}
            >
              <Trash2 size={13} />
              {t.codeClearHistory}
            </button>
          ) : null}
          <button
            type="button"
            className="btn-ghost"
            onClick={() => void loadWorkspace(dir)}
            title={t.refresh}
            aria-label={t.refresh}
          >
            <RefreshCw size={14} />
          </button>
          <button
            type="button"
            className={`btn-ghost ${inspectorOpen ? "toggle-pill active" : ""}`}
            onClick={() => setInspectorOpen((v) => !v)}
            title={t.codeToggleInspector}
            aria-label={t.codeToggleInspector}
            aria-pressed={inspectorOpen}
          >
            {inspectorOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
          </button>
        </div>
      </header>

      {/* Main Agent-First Split Body */}
      <div className="code-split">
        <div className="code-agent-stage">
          <div className="code-timeline scroller">
            <div className="code-timeline-inner">
              {!dir && runs.length === 0 ? (
                <div className="code-empty">
                  <div className="hero-emblem">
                    <FolderOpen size={24} color="var(--accent)" />
                  </div>
                  <h2>{t.codeNoFolderTitle}</h2>
                  <p>{t.codeNoFolderDesc}</p>
                  <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => void handlePickFolder()}
                    >
                      <FolderOpen size={14} />
                      {t.openFolder}
                    </button>
                    {recentDirs.slice(0, 3).map((rd) => (
                      <button
                        key={rd}
                        type="button"
                        className="btn-secondary"
                        onClick={() => void switchDir(rd)}
                        title={rd}
                      >
                        {shortDirName(rd)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : runs.length === 0 ? (
                <div className="code-empty">
                  <div className="hero-emblem">
                    <Terminal size={24} color="var(--accent)" />
                  </div>
                  <h2>{shortDirName(dir)}</h2>
                  <p>{t.codeHeroSubtitle}</p>
                  <div className="starter-grid">
                    {t.codeStarters.map((st) => (
                      <button
                        key={st.title}
                        type="button"
                        className="starter-card"
                        onClick={() => void startTask(st.prompt)}
                      >
                        <span className="starter-card-title">
                          <Sparkles size={14} color="var(--accent)" />
                          {st.title}
                        </span>
                        <span className="starter-card-desc">{st.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                runs.map((run) => (
                  <RunCard
                    key={run.id}
                    t={t}
                    run={run}
                    externalProviders={externalProviders}
                    isRollingBack={rollingBackId === run.id}
                    onSaveArtifact={handleSaveRunAsArtifact}
                    onRollback={handleRollbackCheckpoint}
                    onRerun={(r) =>
                      void startTask(r.prompt, {
                        modelSpec: r.modelSpec,
                        effort: r.effort,
                        megaThink: r.megaThink,
                        continueSession: r.continueSession,
                        worktree: r.worktree,
                        permissionMode: r.permissionMode,
                        files: r.files,
                      })
                    }
                  />
                ))
              )}
              <div ref={timelineEndRef} />
            </div>
          </div>

          {/* Floating Code Composer */}
          <div className="composer-wrap">
            <div className={`composer-box ${activeRunId ? "is-streaming" : ""}`}>
              {slashOpen ? (
                <SlashCommandMenu
                  t={t}
                  listboxId="code-slash-listbox"
                  items={slashSuggestions}
                  activeIndex={slashActiveIdx}
                  onHoverIndex={setSlashActiveIdx}
                  onSelect={(item) => selectSlashItem(item, false)}
                />
              ) : null}

              {attachedFiles.length > 0 ? (
                <div className="msg-attachments" style={{ marginBottom: 2 }}>
                  {attachedFiles.map((relPath) => (
                    <span key={relPath} className="chip accent chip-pop">
                      <AtSign size={11} />
                      {relPath}
                      <button
                        type="button"
                        style={{ border: 0, background: "transparent", padding: 0, display: "inline-flex" }}
                        onClick={() => toggleAttachFile(relPath)}
                        aria-label={t.removeItem(relPath)}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}

              <textarea
                ref={codeTextareaRef}
                className="composer-textarea scroller"
                role="combobox"
                aria-expanded={slashOpen}
                aria-autocomplete="list"
                aria-haspopup="listbox"
                aria-controls={slashOpen ? "code-slash-listbox" : undefined}
                aria-activedescendant={slashOpen ? `code-slash-listbox-opt-${slashActiveIdx}` : undefined}
                rows={2}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setSlashDismissed(false);
                }}
                onKeyDown={handleComposerKeyDown}
                placeholder={t.codePromptPlaceholder}
                aria-label={t.codePromptPlaceholder}
              />

              <div className="composer-bar">
                <div className="composer-controls">
                  <button
                    type="button"
                    className={`btn-ghost ${slashOpen ? "active" : ""}`}
                    onClick={() => {
                      setSlashDismissed(false);
                      setPrompt((prev) => (prev.startsWith("/") ? "" : "/"));
                      requestAnimationFrame(() => codeTextareaRef.current?.focus());
                    }}
                    title={t.slashTriggerTitle}
                    aria-label={t.slashTriggerTitle}
                  >
                    <Slash size={13} />
                  </button>
                  <SelectMenu
                    value={modelSpec}
                    options={codeModelOptions}
                    onChange={setModelSpec}
                    ariaLabel={t.modelLabel}
                    placement="up"
                  />
                  <SelectMenu
                    value={effort}
                    options={effortOptions}
                    onChange={setEffort}
                    ariaLabel={t.effortLabel}
                    prefix={t.effortPrefix}
                    placement="up"
                  />
                  <button
                    type="button"
                    className={`toggle-pill ${megaThink ? "active" : ""}`}
                    onClick={() => setMegaThink((v) => !v)}
                    aria-pressed={megaThink}
                    title={t.megaThinkTitle}
                  >
                    <BrainCircuit size={13} />
                    MegaThink
                  </button>
                  <button
                    type="button"
                    className={`toggle-pill ${continueSession ? "active" : ""}`}
                    onClick={() => setContinueSession((v) => !v)}
                    aria-pressed={continueSession}
                    title={t.codeContinueHint}
                  >
                    <History size={13} />
                    {t.codeContinueSession}
                  </button>
                  <button
                    type="button"
                    className={`toggle-pill ${worktree ? "active" : ""}`}
                    onClick={() => setWorktree((v) => !v)}
                    aria-pressed={worktree}
                    title={t.codeWorktreeHint}
                  >
                    <GitBranch size={13} />
                    {t.codeWorktree}
                  </button>
                </div>

                <div className="composer-right-group">
                  <button
                    type="button"
                    className={`ctx-meter-pill ${codeContextBudget.level === "high" ? "is-high" : codeContextBudget.level === "warn" ? "is-warn" : ""}`}
                    onClick={() => void executeCodeSlash({ command: "status", args: "", raw: "/status" })}
                    title={t.contextUsageTitle(
                      codeContextBudget.formattedUsed,
                      codeContextBudget.formattedLimit,
                      codeContextBudget.pct,
                    )}
                  >
                    <Gauge size={12} />
                    <span>
                      {codeContextBudget.formattedUsed} / {codeContextBudget.formattedLimit} · {codeContextBudget.pct}%
                    </span>
                  </button>

                  {activeRunId ? (
                    <button
                      type="button"
                      className="send-btn stop"
                      onClick={() => void handleStopAgent()}
                      aria-label={t.stopAgent}
                      title={t.stopAgent}
                    >
                      <Square size={14} fill="currentColor" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="send-btn"
                      disabled={!prompt.trim()}
                      onClick={() => void submitPromptInput(prompt)}
                      aria-label={t.runCodeAgent}
                      title={t.runCodeAgent}
                    >
                      <ArrowUp size={16} strokeWidth={2.4} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Overview & Drill-Down Inspector Panel */}
        {inspectorOpen ? (
          <CodeOverviewPanel
            t={t}
            view={panelView}
            onChangeView={setPanelView}
            gitState={gitState}
            tree={tree}
            attachedSet={attachedSet}
            mcpServers={mcpServers}
            skills={skills}
            subagents={subagents}
            sideQuestions={sideQuestions}
            shellTasks={shellTasks}
            artifacts={artifacts}
            automations={automations}
            diffBaseBranch={diffBaseBranch}
            onChangeDiffBaseBranch={handleChangeDiffBaseBranch}
            onSendDiffComments={handleSendDiffComments}
            onSaveAutomation={handleSaveAutomation}
            onDeleteAutomation={handleDeleteAutomation}
            onRunAutomationNow={handleRunAutomationNow}
            activeModelSpec={modelSpec}
            activePermissionMode={permissionMode}
            onRefreshWorkspace={() => void loadWorkspace(dir)}
            onCollapseInspector={() => setInspectorOpen(false)}
            onOpenMcpSettings={onOpenMcpSettings}
            onOpenStore={onOpenStore}
            onReadSkill={handleReadSkill}
            onInsertSkillCommand={(skillId) => {
              setSlashDismissed(true);
              setPrompt(`/skill ${skillId} `);
              requestAnimationFrame(() => codeTextareaRef.current?.focus());
            }}
            onToggleAttachFile={toggleAttachFile}
            onReadFile={(fp) => bridge.readWorkspaceFile(fp)}
            onDiscardFile={handleDiscardFile}
            onResetBaseline={handleResetBaseline}
            onInitGit={handleInitGit}
            onPickProjectFolder={() => void handlePickFolder()}
            onRunShellCommand={handleRunShell}
            onStopShellCommand={handleStopShell}
            onLaunchSubagent={handleLaunchSubagent}
            onStopSubagent={handleStopSubagent}
            onAskSideQuestion={handleAskSideQuestion}
            onDeleteSideQuestion={handleDeleteSideQuestion}
            onSaveNote={handleSaveNote}
            onDeleteNote={handleDeleteNote}
            workspaceDir={dir}
          />
        ) : null}
      </div>

      <AgentsMdModal
        t={t}
        open={agentsModalOpen}
        snapshot={instructions}
        workspaceDir={dir}
        onClose={() => setAgentsModalOpen(false)}
        onSave={async (content, scope) => {
          const updated = await bridge.saveWorkspaceInstructions({ dir, content, scope });
          setInstructions(updated);
          return updated;
        }}
        onGenerateInit={async () => {
          const res = await bridge.initWorkspaceInstructions(dir, false);
          return res;
        }}
      />
    </section>
  );
}
