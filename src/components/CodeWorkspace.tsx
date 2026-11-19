import {
  ArrowUp,
  AtSign,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Folder,
  FolderOpen,
  GitBranch,
  History,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { UiStrings } from "../lib/i18n";
import type {
  CodeFileDiff,
  CodeFileNode,
  CodeGitState,
  EffortLevel,
  XaLLDesktopBridge,
} from "../lib/types";
import { buildEffortSelectOptions } from "./Composer";
import { SelectMenu, type SelectOption } from "./SelectMenu";

interface CodeWorkspaceProps {
  t: UiStrings;
  bridge: XaLLDesktopBridge;
  initialDir: string;
  recentDirs: string[];
  onWorkspaceDirChanged: (dir: string) => void;
}

interface AgentRunRecord {
  id: string;
  prompt: string;
  modelSpec: string;
  effort: EffortLevel;
  megaThink: boolean;
  continueSession: boolean;
  worktree: boolean;
  files: string[];
  output: string;
  status: "running" | "done" | "error";
  exitCode?: number;
  startedAt: number;
  finishedAt?: number;
}

const CODE_MODELS: Array<SelectOption<string>> = [
  { value: "xall-turbo/xallmi-lem", label: "XaLLmi LeM (9B)", description: "xall-turbo · быстрый агент" },
  { value: "xall-turbo/xallbi-ion", label: "XaLLbi IoN (35B)", description: "xall-turbo · глубокий анализ" },
];

function shortDirName(p: string): string {
  const clean = p.replace(/\/+$/, "");
  const parts = clean.split("/");
  return parts[parts.length - 1] || clean || "~";
}

function filterTree(nodes: CodeFileNode[], query: string): CodeFileNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: CodeFileNode[] = [];
  for (const node of nodes) {
    if (node.isDir) {
      const children = filterTree(node.children || [], q);
      if (children.length > 0 || node.name.toLowerCase().includes(q)) {
        out.push({ ...node, children });
      }
    } else if (node.name.toLowerCase().includes(q) || node.relPath.toLowerCase().includes(q)) {
      out.push(node);
    }
  }
  return out;
}

function FileTreeItem({
  node,
  depth,
  selectedPath,
  modifiedSet,
  attachedSet,
  forceExpand,
  attachTitle,
  onOpenFile,
  onAttachFile,
}: {
  node: CodeFileNode;
  depth: number;
  selectedPath: string | null;
  modifiedSet: Set<string>;
  attachedSet: Set<string>;
  forceExpand: boolean;
  attachTitle: string;
  onOpenFile: (node: CodeFileNode) => void;
  onAttachFile: (relPath: string) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 1);
  const isOpen = forceExpand || expanded;

  if (node.isDir) {
    return (
      <div>
        <button
          type="button"
          className="tree-node"
          style={{ paddingLeft: 8 + depth * 13 }}
          onClick={() => setExpanded((v) => !v)}
        >
          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {isOpen ? <FolderOpen size={14} color="var(--accent)" /> : <Folder size={14} color="var(--accent)" />}
          <span className="tree-label">{node.name}</span>
        </button>
        {isOpen && node.children ? (
          <div>
            {node.children.map((child) => (
              <FileTreeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                modifiedSet={modifiedSet}
                attachedSet={attachedSet}
                forceExpand={forceExpand}
                attachTitle={attachTitle}
                onOpenFile={onOpenFile}
                onAttachFile={onAttachFile}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  const isModified = modifiedSet.has(node.relPath);
  const isAttached = attachedSet.has(node.relPath);

  return (
    <div className={`tree-file-row ${selectedPath === node.path ? "active" : ""}`}>
      <button
        type="button"
        className="tree-node"
        style={{ paddingLeft: 22 + depth * 13, flex: 1, minWidth: 0 }}
        onClick={() => onOpenFile(node)}
      >
        <FileCode2 size={13} />
        <span className="tree-label">{node.name}</span>
        {isModified ? <span className="tree-mod-dot" title="Modified" /> : null}
      </button>
      <button
        type="button"
        className={`tree-attach-btn ${isAttached ? "attached" : ""}`}
        title={attachTitle}
        aria-label={`${attachTitle}: ${node.relPath}`}
        onClick={() => onAttachFile(node.relPath)}
      >
        {isAttached ? <Check size={12} /> : <Plus size={12} />}
      </button>
    </div>
  );
}

function RunCard({
  t,
  run,
  onRerun,
}: {
  t: UiStrings;
  run: AgentRunRecord;
  onRerun: (run: AgentRunRecord) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);

  const durationSec =
    run.finishedAt && run.startedAt
      ? ((run.finishedAt - run.startedAt) / 1000).toFixed(1)
      : null;

  const statusLabel =
    run.status === "running"
      ? t.running
      : run.status === "done"
        ? `${t.codeDoneBadge}${durationSec ? ` · ${durationSec}с` : ""}`
        : `${t.codeFailedBadge}${typeof run.exitCode === "number" ? ` (${run.exitCode})` : ""}`;

  const statusColor =
    run.status === "running"
      ? "var(--accent)"
      : run.status === "done"
        ? "var(--ok)"
        : "var(--danger)";

  const copyOutput = async () => {
    try {
      await navigator.clipboard.writeText(run.output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore
    }
  };

  return (
    <article className="code-run-card">
      <div className="code-run-head">
        <div className="code-run-prompt">{run.prompt}</div>
        <div className="code-run-meta-row">
          <div className="code-run-badges">
            <span className={`code-status-pill ${run.status === "running" ? "is-running" : ""}`} style={{ color: statusColor }}>
              <span
                className={`health-dot ${run.status === "running" ? "warn pulse-dot" : run.status === "done" ? "ok" : "err"}`}
              />
              <span className={run.status === "running" ? "shimmer-text" : ""}>{statusLabel}</span>
            </span>
            <span className="chip">{run.modelSpec.includes("ion") ? "IoN" : "LeM"}</span>
            <span className="chip">{t.effortLabels[run.effort] || run.effort}</span>
            {run.megaThink ? <span className="chip accent">MegaThink</span> : null}
            {run.worktree ? <span className="chip accent">Worktree</span> : null}
            {run.continueSession ? <span className="chip">{t.codeContinueSession}</span> : null}
            {run.files.map((f) => (
              <span key={f} className="chip">
                @{f.split("/").pop()}
              </span>
            ))}
          </div>

          <div className="code-run-actions">
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: "4px 6px" }}
              onClick={() => void copyOutput()}
              title={t.copy}
              aria-label={t.copy}
            >
              {copied ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
            </button>
            {run.status !== "running" ? (
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: "4px 6px" }}
                onClick={() => onRerun(run)}
                title={t.codeRerun}
                aria-label={t.codeRerun}
              >
                <RotateCcw size={13} />
              </button>
            ) : null}
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: "4px 6px" }}
              onClick={() => setCollapsed((v) => !v)}
              aria-expanded={!collapsed}
              aria-label="Toggle output"
            >
              {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        </div>
      </div>

      {!collapsed ? (
        <pre className="code-run-output accordion-enter scroller">{run.output || "..."}</pre>
      ) : null}
    </article>
  );
}

export function CodeWorkspace({
  t,
  bridge,
  initialDir,
  recentDirs,
  onWorkspaceDirChanged,
}: CodeWorkspaceProps) {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);

  const [dir, setDir] = useState(initialDir);
  const [tree, setTree] = useState<CodeFileNode[]>([]);
  const [gitState, setGitState] = useState<CodeGitState | null>(null);

  const [inspectorOpen, setInspectorOpen] = useState(urlParams.get("codeInspector") !== "hidden");
  const [inspectorTab, setInspectorTab] = useState<"changes" | "files">(
    urlParams.get("codeTab") === "files" ? "files" : "changes",
  );
  const [selectedDiffFile, setSelectedDiffFile] = useState<string>("__all__");
  const [confirmDiscardPath, setConfirmDiscardPath] = useState<string | null>(null);

  const [fileFilter, setFileFilter] = useState("");
  const [selectedFile, setSelectedFile] = useState<{ path: string; relPath: string } | null>(null);
  const [fileContent, setFileContent] = useState<string>("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [prompt, setPrompt] = useState("");
  const [attachedFiles, setAttachedFiles] = useState<string[]>(() =>
    urlParams.get("codeRunDemo") === "1" ? ["electron/apiClient.ts"] : [],
  );
  const [modelSpec, setModelSpec] = useState(CODE_MODELS[0].value);
  const [effort, setEffort] = useState<EffortLevel>("high");
  const [megaThink, setMegaThink] = useState(false);
  const [continueSession, setContinueSession] = useState(false);
  const [worktree, setWorktree] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [runs, setRuns] = useState<AgentRunRecord[]>(() =>
    urlParams.get("codeRunDemo") === "1"
      ? [
          {
            id: "demo_run_1",
            prompt: "Проверь текущий git diff в electron/apiClient.ts и ArtifactPane.tsx на краевые случаи.",
            modelSpec: "xall-turbo/xallmi-lem",
            effort: "high",
            megaThink: false,
            continueSession: false,
            worktree: false,
            files: ["electron/apiClient.ts"],
            output:
              "[thinking] Inspecting streaming headers and UTF-8 blob charset in ArtifactPane.tsx...\n" +
              "✓ electron/apiClient.ts: mega_think and stream flags forwarded cleanly; AbortController cleans up on disconnect.\n" +
              "✓ src/components/ArtifactPane.tsx: Blob MIME type now includes charset=utf-8, preventing mojibake for Cyrillic and middot glyphs.\n" +
              "No regressions detected. All 6 unit tests pass.",
            status: "done",
            exitCode: 0,
            startedAt: Date.now() - 4200,
            finishedAt: Date.now() - 1000,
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

  const modifiedSet = useMemo(
    () => new Set((gitState?.files || []).map((f) => f.path)),
    [gitState],
  );
  const attachedSet = useMemo(() => new Set(attachedFiles), [attachedFiles]);
  const filteredTree = useMemo(() => filterTree(tree, fileFilter), [tree, fileFilter]);

  const loadWorkspace = async (targetDir: string) => {
    if (!targetDir) return;
    const [nextTree, nextGit] = await Promise.all([
      bridge.getWorkspaceTree(targetDir),
      bridge.getWorkspaceGit(targetDir),
    ]);
    setTree(nextTree);
    setGitState(nextGit);
    setConfirmDiscardPath(null);
    if (nextGit.files.length > 0 && selectedDiffFile !== "__all__") {
      if (!nextGit.files.some((f) => f.path === selectedDiffFile)) {
        setSelectedDiffFile("__all__");
      }
    }
  };

  useEffect(() => {
    void loadWorkspace(dir);
  }, [dir]);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [runs.length]);

  useEffect(() => {
    return bridge.onCodeRunEvent((ev) => {
      if (ev.type === "stdout" || ev.type === "stderr" || ev.type === "error") {
        setRuns((prev) =>
          prev.map((r) =>
            r.id === ev.runId
              ? {
                  ...r,
                  output: r.output + (ev.chunk || ""),
                  ...(ev.type === "error" ? { status: "error" as const, finishedAt: Date.now() } : {}),
                }
              : r,
          ),
        );
        if (ev.type === "error") {
          setActiveRunId((cur) => (cur === ev.runId ? null : cur));
        }
      } else if (ev.type === "exit") {
        const code = ev.exitCode ?? 0;
        setRuns((prev) =>
          prev.map((r) =>
            r.id === ev.runId
              ? {
                  ...r,
                  status: code === 0 ? "done" : "error",
                  exitCode: code,
                  finishedAt: Date.now(),
                }
              : r,
          ),
        );
        setActiveRunId((cur) => (cur === ev.runId ? null : cur));
        void loadWorkspace(dir);
      }
    });
  }, [bridge, dir]);

  const switchDir = (nextDir: string) => {
    setDir(nextDir);
    setSelectedFile(null);
    setFileContent("");
    setSelectedDiffFile("__all__");
    setAttachedFiles([]);
    onWorkspaceDirChanged(nextDir);
  };

  const handlePickFolder = async () => {
    const picked = await bridge.pickWorkspaceDir();
    if (picked) {
      switchDir(picked);
    }
  };

  const handleOpenFile = async (node: { path: string; relPath: string }) => {
    setSelectedFile(node);
    setInspectorOpen(true);
    setInspectorTab("files");
    try {
      const res = await bridge.readWorkspaceFile(node.path);
      setFileContent(res.content + (res.truncated ? "\n\n// [truncated at 256 KB]" : ""));
    } catch (err) {
      setFileContent(`${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const openRelPathInViewer = (relPath: string) => {
    const cleanRoot = dir.replace(/\/+$/, "");
    void handleOpenFile({ path: `${cleanRoot}/${relPath}`, relPath });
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
    const usedFiles = opts?.files ?? [...attachedFiles];

    const { runId } = await bridge.runCodeAgent({
      dir,
      prompt: clean,
      modelSpec: usedModel,
      effort: usedEffort,
      megaThink: usedMega,
      files: usedFiles,
      continueSession: usedContinue,
      worktree: usedWorktree,
    });

    const rec: AgentRunRecord = {
      id: runId,
      prompt: clean,
      modelSpec: usedModel,
      effort: usedEffort,
      megaThink: usedMega,
      continueSession: usedContinue,
      worktree: usedWorktree,
      files: usedFiles,
      output: "",
      status: "running",
      startedAt: Date.now(),
    };
    setRuns((prev) => [...prev, rec]);
    setActiveRunId(runId);
    setPrompt("");
  };

  const handleStopAgent = async () => {
    if (!activeRunId) return;
    const id = activeRunId;
    await bridge.stopCodeAgent(id);
    setRuns((prev) =>
      prev.map((r) =>
        r.id === id
          ? { ...r, output: r.output + t.stoppedByUser, status: "error", finishedAt: Date.now() }
          : r,
      ),
    );
    setActiveRunId(null);
  };

  const handleDiscardFile = async (relPath: string) => {
    const res = await bridge.discardWorkspaceFile(dir, relPath);
    setConfirmDiscardPath(null);
    if (res.ok) {
      await loadWorkspace(dir);
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void startTask(prompt);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1400);
    } catch {
      // ignore
    }
  };

  const activeFileDiffObj: CodeFileDiff | null =
    selectedDiffFile === "__all__"
      ? null
      : (gitState?.files || []).find((f) => f.path === selectedDiffFile) || null;

  const displayedDiffText =
    selectedDiffFile === "__all__"
      ? gitState?.diff || ""
      : activeFileDiffObj?.diff || "";

  const changedFilesCount = gitState?.files.length || 0;
  const fileLines = useMemo(() => (fileContent ? fileContent.split("\n") : []), [fileContent]);

  return (
    <section className="view-pane" aria-label={t.codeTitle}>
      {/* Compact Workspace Bar */}
      <header className="code-topbar">
        <div className="code-topbar-left">
          <div className="code-repo-picker">
            <FolderOpen size={15} color="var(--accent)" />
            <SelectMenu
              value={dir}
              options={repoOptions}
              onChange={switchDir}
              ariaLabel={t.codeRecentRepos}
              placement="down"
            />
          </div>

          <button type="button" className="btn-ghost" onClick={() => void handlePickFolder()}>
            {t.openFolder}
          </button>

          {gitState?.isGitRepo ? (
            <button
              type="button"
              className="code-git-pill"
              onClick={() => {
                setInspectorOpen(true);
                setInspectorTab("changes");
              }}
              title={t.gitStatusAndDiff}
            >
              <GitBranch size={12} color="var(--accent)" />
              <span>{gitState.branch}</span>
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
        {/* Left/Center Primary Stage: Agent Timeline + Comfortable Composer */}
        <div className="code-agent-stage">
          <div className="code-timeline scroller">
            <div className="code-timeline-inner">
              {runs.length === 0 ? (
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
                    onRerun={(r) =>
                      void startTask(r.prompt, {
                        modelSpec: r.modelSpec,
                        effort: r.effort,
                        megaThink: r.megaThink,
                        continueSession: r.continueSession,
                        worktree: r.worktree,
                        files: r.files,
                      })
                    }
                  />
                ))
              )}
              <div ref={timelineEndRef} />
            </div>
          </div>

          {/* Floating Claude/Codex-style Code Composer */}
          <div className="composer-wrap">
            <div className={`composer-box ${activeRunId ? "is-streaming" : ""}`}>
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
                className="composer-textarea scroller"
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder={t.codePromptPlaceholder}
                aria-label={t.codePromptPlaceholder}
              />

              <div className="composer-bar">
                <div className="composer-controls">
                  <SelectMenu
                    value={modelSpec}
                    options={CODE_MODELS}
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
                    onClick={() => void startTask(prompt)}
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

        {/* Right Collapsible Inspector: Per-file Changes & Searchable Files */}
        {inspectorOpen ? (
          <aside className="code-inspector" aria-label={t.codeToggleInspector}>
            <div className="code-inspector-head">
              <div className="segmented" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === "changes"}
                  className={inspectorTab === "changes" ? "active" : ""}
                  onClick={() => setInspectorTab("changes")}
                >
                  {t.codeChangesTab} {changedFilesCount > 0 ? `(${changedFilesCount})` : ""}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === "files"}
                  className={inspectorTab === "files" ? "active" : ""}
                  onClick={() => setInspectorTab("files")}
                >
                  {t.codeFilesTab}
                </button>
              </div>
              {inspectorTab === "changes" && displayedDiffText ? (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => void copyText("diff", displayedDiffText)}
                  title={t.codeCopyDiff}
                >
                  {copiedKey === "diff" ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
                  {copiedKey === "diff" ? t.copied : t.codeCopyDiff}
                </button>
              ) : null}
            </div>

            {inspectorTab === "changes" ? (
              <div key="changes" className="code-inspector-body tab-stage">
                {!gitState?.isGitRepo ? (
                  <div className="code-inspector-empty">{t.notGitRepo}</div>
                ) : changedFilesCount === 0 ? (
                  <div className="code-inspector-empty" style={{ color: "var(--ok)" }}>
                    {t.workingTreeClean(gitState.branch)}
                  </div>
                ) : (
                  <>
                    {/* Per-file selectable changes list */}
                    <div className="diff-file-list scroller">
                      <button
                        type="button"
                        className={`diff-file-row ${selectedDiffFile === "__all__" ? "active" : ""}`}
                        onClick={() => {
                          setSelectedDiffFile("__all__");
                          setConfirmDiscardPath(null);
                        }}
                      >
                        <span className="diff-file-name">{t.codeAllChanges}</span>
                        <span className="diff-file-stats">
                          <span className="diff-stat-add">+{gitState.totalAdded}</span>
                          <span className="diff-stat-del">-{gitState.totalRemoved}</span>
                        </span>
                      </button>

                      {gitState.files.map((f) => {
                        const isAttached = attachedSet.has(f.path);
                        return (
                          <div
                            key={f.path}
                            className={`diff-file-item ${selectedDiffFile === f.path ? "active" : ""}`}
                          >
                            <button
                              type="button"
                              className="diff-file-main"
                              onClick={() => {
                                setSelectedDiffFile(f.path);
                                setConfirmDiscardPath(null);
                              }}
                            >
                              <span className={`git-badge ${f.status === "A" || f.status === "??" ? "add" : f.status === "D" ? "del" : "mod"}`}>
                                {f.status}
                              </span>
                              <span className="diff-file-name" title={f.path}>
                                {f.path}
                              </span>
                              <span className="diff-file-stats">
                                {f.added > 0 ? <span className="diff-stat-add">+{f.added}</span> : null}
                                {f.removed > 0 ? <span className="diff-stat-del">-{f.removed}</span> : null}
                              </span>
                            </button>
                            <button
                              type="button"
                              className={`tree-attach-btn ${isAttached ? "attached" : ""}`}
                              onClick={() => toggleAttachFile(f.path)}
                              title={t.codeAttachContext}
                              aria-label={`${t.codeAttachContext}: ${f.path}`}
                            >
                              {isAttached ? <Check size={12} /> : <AtSign size={12} />}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Per-file action bar when a single file is focused */}
                    {activeFileDiffObj ? (
                      <div className="diff-action-bar">
                        <span className="diff-action-path" title={activeFileDiffObj.path}>
                          {activeFileDiffObj.path}
                        </span>
                        <div className="diff-action-btns">
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => openRelPathInViewer(activeFileDiffObj.path)}
                            title={t.codeOpenFile}
                          >
                            <FileCode2 size={13} />
                          </button>
                          {activeFileDiffObj.status !== "??" ? (
                            confirmDiscardPath === activeFileDiffObj.path ? (
                              <div className="diff-confirm-inline">
                                <button
                                  type="button"
                                  className="btn-ghost"
                                  style={{ color: "var(--danger)", fontWeight: 560 }}
                                  onClick={() => void handleDiscardFile(activeFileDiffObj.path)}
                                >
                                  {t.codeConfirmDiscard}
                                </button>
                                <button
                                  type="button"
                                  className="btn-ghost"
                                  onClick={() => setConfirmDiscardPath(null)}
                                >
                                  {t.codeCancel}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="btn-ghost"
                                onClick={() => setConfirmDiscardPath(activeFileDiffObj.path)}
                                title={t.codeDiscardFile}
                              >
                                <Undo2 size={13} />
                                {t.codeDiscardFile}
                              </button>
                            )
                          ) : null}
                        </div>
                      </div>
                    ) : null}

                    {/* Colorized Diff Viewer */}
                    <div className="diff-code-pane scroller">
                      {!displayedDiffText ? (
                        <div className="code-inspector-empty">{t.codeNoDiffForFile}</div>
                      ) : (
                        displayedDiffText.split("\n").map((line, idx) => {
                          const cls =
                            line.startsWith("+") && !line.startsWith("+++")
                              ? "add"
                              : line.startsWith("-") && !line.startsWith("---")
                                ? "del"
                                : line.startsWith("@@") || line.startsWith("diff --git")
                                  ? "hunk"
                                  : "";
                          return (
                            <span key={idx} className={`diff-line ${cls}`}>
                              {line || " "}
                            </span>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
              /* Files Tab: Searchable Tree + Line-Numbered Preview */
              <div key="files" className="code-files-split tab-stage">
                <div className="code-tree-pane">
                  <div className="code-file-search">
                    <Search size={13} />
                    <input
                      type="search"
                      value={fileFilter}
                      onChange={(e) => setFileFilter(e.target.value)}
                      placeholder={t.codeFilterFiles}
                      aria-label={t.codeFilterFiles}
                    />
                  </div>
                  <div className="code-tree-scroll scroller">
                    {filteredTree.length === 0 ? (
                      <div className="code-inspector-empty">{t.noFilesVisible}</div>
                    ) : (
                      filteredTree.map((node) => (
                        <FileTreeItem
                          key={node.path}
                          node={node}
                          depth={0}
                          selectedPath={selectedFile?.path || null}
                          modifiedSet={modifiedSet}
                          attachedSet={attachedSet}
                          forceExpand={Boolean(fileFilter.trim())}
                          attachTitle={t.codeAttachContext}
                          onOpenFile={(n) => void handleOpenFile({ path: n.path, relPath: n.relPath })}
                          onAttachFile={toggleAttachFile}
                        />
                      ))
                    )}
                  </div>
                </div>

                {selectedFile ? (
                  <div className="code-preview-pane">
                    <div className="diff-action-bar">
                      <span className="diff-action-path" title={selectedFile.relPath}>
                        {selectedFile.relPath}
                      </span>
                      <div className="diff-action-btns">
                        <button
                          type="button"
                          className={`btn-ghost ${attachedSet.has(selectedFile.relPath) ? "toggle-pill active" : ""}`}
                          onClick={() => toggleAttachFile(selectedFile.relPath)}
                          title={t.codeAttachContext}
                        >
                          <AtSign size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => void copyText("file", fileContent)}
                          title={t.copy}
                        >
                          {copiedKey === "file" ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
                        </button>
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => setSelectedFile(null)}
                          aria-label={t.closeBtn}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="code-numbered-view scroller">
                      {fileLines.map((line, i) => (
                        <div key={i} className="code-num-row">
                          <span className="code-num">{i + 1}</span>
                          <span className="code-line-text">{line || " "}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </aside>
        ) : null}
      </div>
    </section>
  );
}
