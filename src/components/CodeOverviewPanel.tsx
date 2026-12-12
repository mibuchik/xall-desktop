import {
  ArrowLeft,
  AtSign,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  File,
  FileCode2,
  FileDiff,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  History,
  MessageSquarePlus,
  MoreVertical,
  Play,
  Plug,
  Plus,
  Power,
  Puzzle,
  RefreshCw,
  Search,
  Send,
  Square,
  SquareTerminal,
  Store,
  Terminal,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { parseUnifiedDiffLines, type ParsedDiffLine } from "../lib/diffReview";
import type { UiStrings } from "../lib/i18n";
import { renderMarkdownToRawHtml, safeSetHTML } from "../lib/sanitize";
import type {
  AutomationKind,
  AutomationRule,
  AutomationRuleInput,
  CodeFileDiff,
  CodeFileNode,
  CodeGitState,
  DiffReviewComment,
  McpServerStatus,
  PermissionMode,
  SideQuestionRecord,
  SkillEntry,
  WorkspaceArtifactEntry,
} from "../lib/types";
import { SelectMenu, type SelectOption } from "./SelectMenu";

export type OverviewPanelView =
  | "overview"
  | "review"
  | "files"
  | "terminal"
  | "extensions"
  | "automations"
  | "subagents"
  | "side-questions"
  | "background-tasks"
  | "artifacts";

export interface ShellTaskRecord {
  id: string;
  command: string;
  output: string;
  status: "running" | "done" | "error";
  exitCode?: number;
  startedAt: number;
  finishedAt?: number;
}

export interface SubagentRunSummary {
  id: string;
  prompt: string;
  output: string;
  status: "running" | "done" | "error";
  exitCode?: number;
  worktree: boolean;
  startedAt: number;
}

interface CodeOverviewPanelProps {
  t: UiStrings;
  view: OverviewPanelView;
  onChangeView: (view: OverviewPanelView) => void;
  gitState: CodeGitState | null;
  tree: CodeFileNode[];
  attachedSet: Set<string>;
  mcpServers: McpServerStatus[];
  skills: SkillEntry[];
  subagents: SubagentRunSummary[];
  sideQuestions: SideQuestionRecord[];
  shellTasks: ShellTaskRecord[];
  artifacts: WorkspaceArtifactEntry[];
  automations: AutomationRule[];
  diffBaseBranch: string;
  onChangeDiffBaseBranch: (baseBranch: string) => void;
  onSendDiffComments: (comments: DiffReviewComment[]) => void;
  onSaveAutomation: (input: AutomationRuleInput) => Promise<AutomationRule>;
  onDeleteAutomation: (id: string) => Promise<void>;
  onRunAutomationNow: (id: string) => Promise<void>;
  activeModelSpec: string;
  activePermissionMode: PermissionMode;
  onRefreshWorkspace: () => void;
  onCollapseInspector: () => void;
  onOpenMcpSettings: () => void;
  onOpenStore: () => void;
  onReadSkill: (skillId: string) => Promise<{ content: string; skill: SkillEntry } | null>;
  onInsertSkillCommand: (skillId: string) => void;
  onToggleAttachFile: (relPath: string) => void;
  onReadFile: (fullPath: string) => Promise<{ content: string; truncated: boolean }>;
  onDiscardFile: (relPath: string) => Promise<void>;
  onResetBaseline: () => Promise<void>;
  onInitGit: () => Promise<void>;
  onPickProjectFolder: () => void;
  onRunShellCommand: (command: string) => Promise<void>;
  onStopShellCommand: (taskId: string) => Promise<void>;
  onLaunchSubagent: (prompt: string) => Promise<void>;
  onStopSubagent: (runId: string) => Promise<void>;
  onAskSideQuestion: (prompt: string) => Promise<SideQuestionRecord>;
  onDeleteSideQuestion: (id: string) => Promise<void>;
  onSaveNote: (title: string, content: string) => Promise<WorkspaceArtifactEntry>;
  onDeleteNote: (id: string) => Promise<void>;
  workspaceDir: string;
}

function SafeMarkdownBlock({ markdown }: { markdown: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    void safeSetHTML(el, renderMarkdownToRawHtml(markdown));
  }, [markdown]);
  return <div ref={ref} className="prose ov-markdown" />;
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

export function CodeOverviewPanel({
  t,
  view,
  onChangeView,
  gitState,
  tree,
  attachedSet,
  mcpServers,
  skills,
  subagents,
  sideQuestions,
  shellTasks,
  artifacts,
  automations,
  diffBaseBranch,
  onChangeDiffBaseBranch,
  onSendDiffComments,
  onSaveAutomation,
  onDeleteAutomation,
  onRunAutomationNow,
  activeModelSpec,
  activePermissionMode,
  onRefreshWorkspace,
  onCollapseInspector,
  onOpenMcpSettings,
  onOpenStore,
  onReadSkill,
  onInsertSkillCommand,
  onToggleAttachFile,
  onReadFile,
  onDiscardFile,
  onResetBaseline,
  onInitGit,
  onPickProjectFolder,
  onRunShellCommand,
  onStopShellCommand,
  onLaunchSubagent,
  onStopSubagent,
  onAskSideQuestion,
  onDeleteSideQuestion,
  onSaveNote,
  onDeleteNote,
  workspaceDir,
}: CodeOverviewPanelProps) {
  // Review state
  const [selectedDiffFile, setSelectedDiffFile] = useState<string>("__all__");
  const [confirmDiscardPath, setConfirmDiscardPath] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [reviewComments, setReviewComments] = useState<DiffReviewComment[]>([]);
  const [commentingLineIdx, setCommentingLineIdx] = useState<number | null>(null);
  const [commentDraft, setCommentDraft] = useState("");

  // Automations state
  const [creatingAuto, setCreatingAuto] = useState(false);
  const [autoName, setAutoName] = useState("");
  const [autoKind, setAutoKind] = useState<AutomationKind>("agent");
  const [autoInterval, setAutoInterval] = useState<string>("60");
  const [autoPerm, setAutoPerm] = useState<PermissionMode>(activePermissionMode);
  const [autoPrompt, setAutoPrompt] = useState("");
  const [busyAutoId, setBusyAutoId] = useState<string | null>(null);
  const [autoError, setAutoError] = useState("");

  // Files state
  const [fileFilter, setFileFilter] = useState("");
  const [selectedFile, setSelectedFile] = useState<{ path: string; relPath: string } | null>(null);
  const [fileContent, setFileContent] = useState("");

  // Terminal state
  const [cmdInput, setCmdInput] = useState("");
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  // Subagent quick form
  const [subagentInput, setSubagentInput] = useState("");
  const [selectedSubagentId, setSelectedSubagentId] = useState<string | null>(null);

  // Side questions
  const [sideInput, setSideInput] = useState("");
  const [askingSide, setAskingSide] = useState(false);
  const [selectedSideId, setSelectedSideId] = useState<string | null>(null);

  // Artifacts
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [artifactMarkdown, setArtifactMarkdown] = useState<string>("");
  const [creatingNote, setCreatingNote] = useState(false);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  // Skills inside Extensions
  const [skillFilter, setSkillFilter] = useState("");
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [skillMarkdown, setSkillMarkdown] = useState<string>("");

  const modifiedSet = useMemo(() => new Set((gitState?.files || []).map((f) => f.path)), [gitState]);
  const filteredTree = useMemo(() => filterTree(tree, fileFilter), [tree, fileFilter]);
  const filteredSkills = useMemo(() => {
    const q = skillFilter.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    );
  }, [skills, skillFilter]);
  const changedCount = gitState?.files.length || 0;
  const connectedMcpCount = mcpServers.filter((s) => s.connected).length;
  const extensionsTotalCount = skills.length + connectedMcpCount;

  useEffect(() => {
    if (view !== "extensions" || !selectedSkillId) return;
    let cancelled = false;
    void onReadSkill(selectedSkillId).then((res) => {
      if (!cancelled) setSkillMarkdown(res?.content || "");
    });
    return () => {
      cancelled = true;
    };
  }, [view, selectedSkillId, onReadSkill]);

  const activeFileDiffObj: CodeFileDiff | null =
    selectedDiffFile === "__all__"
      ? null
      : (gitState?.files || []).find((f) => f.path === selectedDiffFile) || null;
  const displayedDiffText =
    selectedDiffFile === "__all__" ? gitState?.diff || "" : activeFileDiffObj?.diff || "";
  const parsedDiffLines = useMemo<ParsedDiffLine[]>(
    () =>
      parseUnifiedDiffLines(
        displayedDiffText,
        selectedDiffFile === "__all__" ? "" : selectedDiffFile,
      ),
    [displayedDiffText, selectedDiffFile],
  );
  const diffBaseOptions = useMemo<Array<SelectOption<string>>>(() => {
    const opts: Array<SelectOption<string>> = [
      { value: "", label: t.diffScopeUncommitted },
    ];
    for (const br of gitState?.baseBranches || []) {
      opts.push({
        value: br,
        label: `${t.diffScopeBasePrefix}: ${br}`,
        description: `git diff ${br}...HEAD`,
      });
    }
    return opts;
  }, [gitState?.baseBranches, t.diffScopeBasePrefix, t.diffScopeUncommitted]);

  const handleSaveInlineComment = (line: ParsedDiffLine) => {
    const body = commentDraft.trim();
    if (!body || !line.filePath) return;
    const lineNumber = line.newLine ?? line.oldLine ?? 1;
    const side: "new" | "old" = line.kind === "del" ? "old" : "new";
    const entry: DiffReviewComment = {
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      filePath: line.filePath,
      lineNumber,
      side,
      codeLine: line.text.replace(/^[+-]/, ""),
      comment: body,
      createdAt: Date.now(),
    };
    setReviewComments((prev) => [...prev, entry]);
    setCommentDraft("");
    setCommentingLineIdx(null);
  };

  const handleCreateAutomation = async () => {
    if (!workspaceDir || !autoPrompt.trim()) return;
    setAutoError("");
    setBusyAutoId("__create__");
    try {
      await onSaveAutomation({
        name: autoName.trim() || (autoKind === "shell" ? "Scheduled Shell Task" : "Scheduled Agent Task"),
        workspaceDir,
        kind: autoKind,
        prompt: autoPrompt.trim(),
        intervalMinutes: Number(autoInterval) || 60,
        modelSpec: activeModelSpec,
        permissionMode: autoPerm,
        enabled: true,
      });
      setAutoName("");
      setAutoPrompt("");
      setCreatingAuto(false);
    } catch (err) {
      setAutoError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAutoId(null);
    }
  };

  const fileLines = useMemo(() => (fileContent ? fileContent.split("\n") : []), [fileContent]);

  const activeShellTask =
    shellTasks.find((item) => item.id === selectedTaskId) || shellTasks[0] || null;
  const activeSubagent =
    subagents.find((item) => item.id === selectedSubagentId) || subagents[0] || null;
  const activeSideQuestion =
    sideQuestions.find((item) => item.id === selectedSideId) || sideQuestions[0] || null;
  const activeArtifact =
    artifacts.find((item) => item.id === selectedArtifactId) || artifacts[0] || null;

  useEffect(() => {
    if (view !== "artifacts" || !activeArtifact) return;
    if (activeArtifact.source === "note") {
      setArtifactMarkdown(activeArtifact.content || "");
    } else if (activeArtifact.fullPath) {
      void onReadFile(activeArtifact.fullPath)
        .then((res) => setArtifactMarkdown(res.content))
        .catch(() => setArtifactMarkdown(""));
    }
  }, [view, activeArtifact?.id]);

  const openFileInViewer = async (node: { path: string; relPath: string }) => {
    setSelectedFile(node);
    onChangeView("files");
    try {
      const res = await onReadFile(node.path);
      setFileContent(res.content + (res.truncated ? "\n\n// [truncated at 256 KB]" : ""));
    } catch (err) {
      setFileContent(err instanceof Error ? err.message : String(err));
    }
  };

  const openRelPathInViewer = (relPath: string) => {
    const cleanRoot = workspaceDir.replace(/\/+$/, "");
    void openFileInViewer({ path: `${cleanRoot}/${relPath}`, relPath });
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

  const submitShellCommand = async (rawCmd?: string) => {
    const clean = (rawCmd ?? cmdInput).trim();
    if (!clean) return;
    setCmdHistory((prev) => [clean, ...prev.filter((c) => c !== clean)].slice(0, 30));
    setHistoryIdx(-1);
    if (!rawCmd) setCmdInput("");
    setSelectedTaskId(null);
    await onRunShellCommand(clean);
  };

  const handleTerminalKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void submitShellCommand();
    } else if (e.key === "ArrowUp" && cmdHistory.length > 0) {
      e.preventDefault();
      const next = Math.min(cmdHistory.length - 1, historyIdx + 1);
      setHistoryIdx(next);
      setCmdInput(cmdHistory[next] || "");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = historyIdx - 1;
      setHistoryIdx(next);
      setCmdInput(next >= 0 ? cmdHistory[next] || "" : "");
    }
  };

  const submitSideQuestion = async () => {
    const clean = sideInput.trim();
    if (!clean || askingSide) return;
    setAskingSide(true);
    setSideInput("");
    try {
      const created = await onAskSideQuestion(clean);
      setSelectedSideId(created.id);
    } finally {
      setAskingSide(false);
    }
  };

  const submitSubagent = async () => {
    const clean = subagentInput.trim();
    if (!clean) return;
    setSubagentInput("");
    await onLaunchSubagent(clean);
  };

  const submitNote = async () => {
    if (!noteTitle.trim() || !noteBody.trim()) return;
    const saved = await onSaveNote(noteTitle.trim(), noteBody.trim());
    setSelectedArtifactId(saved.id);
    setArtifactMarkdown(saved.content || "");
    setCreatingNote(false);
    setNoteTitle("");
    setNoteBody("");
  };

  const viewTitleMap: Record<Exclude<OverviewPanelView, "overview">, string> = {
    review: `${t.ovReview}${changedCount > 0 ? ` (${changedCount})` : ""}`,
    files: t.ovFiles,
    terminal: t.ovTerminal,
    extensions: t.ovExtensions,
    automations: `${t.ovAutomations} (${automations.length})`,
    subagents: `${t.ovSubagents} (${subagents.length})`,
    "side-questions": `${t.ovSideQuestions} (${sideQuestions.length})`,
    "background-tasks": `${t.ovBackgroundTasks} (${shellTasks.length})`,
    artifacts: `${t.ovArtifacts} (${artifacts.length})`,
  };

  // =====================================================================
  // ROOT OVERVIEW HUB
  // =====================================================================
  if (view === "overview") {
    return (
      <aside className="ov-panel" aria-label={t.ovTitle}>
        <header className="ov-head">
          <span className="ov-head-title">{t.ovTitle}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: 5 }}
              onClick={onRefreshWorkspace}
              title={t.refresh}
              aria-label={t.refresh}
            >
              <RefreshCw size={13} />
            </button>
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: 5 }}
              onClick={onCollapseInspector}
              title={t.codeToggleInspector}
              aria-label={t.codeToggleInspector}
            >
              <MoreVertical size={14} />
            </button>
          </div>
        </header>

        <div className="ov-scroll scroller">
          {/* Primary 4 Nav Rows: Review, Files, Terminal, Extensions > */}
          <nav className="ov-nav-group" aria-label={t.ovTitle}>
            <button type="button" className="ov-nav-row" onClick={() => onChangeView("review")}>
              <span className="ov-nav-left">
                <FileDiff size={15} className="ov-icon" />
                <span>{t.ovReview}</span>
              </span>
              {changedCount > 0 ? (
                <span className="ov-nav-right">
                  <span className="diff-stat-add">+{gitState?.totalAdded || 0}</span>
                  <span className="diff-stat-del">-{gitState?.totalRemoved || 0}</span>
                </span>
              ) : null}
            </button>

            <button type="button" className="ov-nav-row" onClick={() => onChangeView("files")}>
              <span className="ov-nav-left">
                <File size={15} className="ov-icon" />
                <span>{t.ovFiles}</span>
              </span>
            </button>

            <button type="button" className="ov-nav-row" onClick={() => onChangeView("terminal")}>
              <span className="ov-nav-left">
                <SquareTerminal size={15} className="ov-icon" />
                <span>{t.ovTerminal}</span>
              </span>
              {shellTasks.some((st) => st.status === "running") ? (
                <span className="health-dot warn pulse-dot" />
              ) : null}
            </button>

            <button type="button" className="ov-nav-row" onClick={() => onChangeView("extensions")}>
              <span className="ov-nav-left">
                <Puzzle size={15} className="ov-icon" />
                <span>{t.ovExtensions}</span>
              </span>
              <span className="ov-nav-right">
                {extensionsTotalCount > 0 ? <span className="ov-count">{extensionsTotalCount}</span> : null}
                <ChevronRight size={14} className="ov-icon" />
              </span>
            </button>

            <button type="button" className="ov-nav-row" onClick={() => onChangeView("automations")}>
              <span className="ov-nav-left">
                <Clock size={15} className="ov-icon" />
                <span>{t.ovAutomations}</span>
              </span>
              <span className="ov-nav-right">
                {automations.filter((a) => a.enabled).length > 0 ? (
                  <span className="health-dot ok" />
                ) : null}
                {automations.length > 0 ? <span className="ov-count">{automations.length}</span> : null}
                <ChevronRight size={14} className="ov-icon" />
              </span>
            </button>
          </nav>

          {/* Section 1: Subagents */}
          <section className="ov-section">
            <div className="ov-section-head">
              <button
                type="button"
                className="ov-section-title-btn"
                onClick={() => onChangeView("subagents")}
              >
                <span>{t.ovSubagents}</span>
                <span className="ov-count">{subagents.length}</span>
              </button>
              <button
                type="button"
                className="btn-ghost ov-section-add"
                onClick={() => onChangeView("subagents")}
                title={t.ovLaunchSubagent}
                aria-label={t.ovLaunchSubagent}
              >
                <Plus size={13} />
              </button>
            </div>

            {subagents.length > 0 ? (
              <div className="ov-items">
                {subagents.slice(0, 3).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    className="ov-item"
                    onClick={() => {
                      setSelectedSubagentId(sub.id);
                      onChangeView("subagents");
                    }}
                  >
                    <Bot size={14} className="ov-icon" />
                    <span className="ov-item-label">{sub.prompt}</span>
                    <span
                      className={`health-dot ${sub.status === "running" ? "warn pulse-dot" : sub.status === "done" ? "ok" : "err"}`}
                    />
                  </button>
                ))}
                {subagents.length > 3 ? (
                  <button
                    type="button"
                    className="ov-see-all"
                    onClick={() => onChangeView("subagents")}
                  >
                    {t.ovSeeAll}
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Section 2: Side Questions */}
          <section className="ov-section">
            <div className="ov-section-head">
              <button
                type="button"
                className="ov-section-title-btn"
                onClick={() => onChangeView("side-questions")}
              >
                <span>{t.ovSideQuestions}</span>
                <span className="ov-count">{sideQuestions.length}</span>
              </button>
              <button
                type="button"
                className="btn-ghost ov-section-add"
                onClick={() => onChangeView("side-questions")}
                title={t.ovAskSideQuestion}
                aria-label={t.ovAskSideQuestion}
              >
                <Plus size={13} />
              </button>
            </div>

            {sideQuestions.length > 0 ? (
              <div className="ov-items">
                {sideQuestions.slice(0, 4).map((sq) => (
                  <button
                    key={sq.id}
                    type="button"
                    className="ov-item"
                    onClick={() => {
                      setSelectedSideId(sq.id);
                      onChangeView("side-questions");
                    }}
                  >
                    <MessageSquarePlus size={14} className="ov-icon" />
                    <span className="ov-item-label">{sq.title}</span>
                  </button>
                ))}
                {sideQuestions.length > 4 ? (
                  <button
                    type="button"
                    className="ov-see-all"
                    onClick={() => onChangeView("side-questions")}
                  >
                    {t.ovSeeAll}
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Section 3: Background Tasks */}
          <section className="ov-section">
            <div className="ov-section-head">
              <button
                type="button"
                className="ov-section-title-btn"
                onClick={() => onChangeView("background-tasks")}
              >
                <span>{t.ovBackgroundTasks}</span>
                <span className="ov-count">{shellTasks.length}</span>
              </button>
              <button
                type="button"
                className="btn-ghost ov-section-add"
                onClick={() => onChangeView("terminal")}
                title={t.ovTerminal}
                aria-label={t.ovTerminal}
              >
                <Plus size={13} />
              </button>
            </div>

            {shellTasks.length > 0 ? (
              <div className="ov-items">
                {shellTasks.slice(0, 3).map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    className="ov-item"
                    onClick={() => {
                      setSelectedTaskId(task.id);
                      onChangeView("background-tasks");
                    }}
                  >
                    <Terminal size={13} className="ov-icon" />
                    <span className="ov-item-label">{task.command}</span>
                    <span
                      className={`health-dot ${task.status === "running" ? "warn pulse-dot" : task.status === "done" ? "ok" : "err"}`}
                    />
                  </button>
                ))}
                {shellTasks.length > 3 ? (
                  <button
                    type="button"
                    className="ov-see-all"
                    onClick={() => onChangeView("background-tasks")}
                  >
                    {t.ovSeeAll}
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Section 4: Artifacts */}
          <section className="ov-section">
            <div className="ov-section-head">
              <button
                type="button"
                className="ov-section-title-btn"
                onClick={() => onChangeView("artifacts")}
              >
                <span>{t.ovArtifacts}</span>
                <span className="ov-count">{artifacts.length}</span>
              </button>
              <button
                type="button"
                className="btn-ghost ov-section-add"
                onClick={() => {
                  setCreatingNote(true);
                  onChangeView("artifacts");
                }}
                title={t.ovNewNote}
                aria-label={t.ovNewNote}
              >
                <Plus size={13} />
              </button>
            </div>

            {artifacts.length > 0 ? (
              <div className="ov-items">
                {artifacts.slice(0, 4).map((art) => (
                  <div key={art.id} className="ov-item-row">
                    <button
                      type="button"
                      className="ov-item"
                      onClick={() => {
                        setCreatingNote(false);
                        setSelectedArtifactId(art.id);
                        onChangeView("artifacts");
                      }}
                    >
                      <FileText size={14} className="ov-icon" />
                      <span className="ov-item-label">{art.title}</span>
                    </button>
                    <button
                      type="button"
                      className="ov-item-del"
                      onClick={() => {
                        if (selectedArtifactId === art.id) setSelectedArtifactId(null);
                        void onDeleteNote(art.id);
                      }}
                      aria-label={t.removeItem(art.title)}
                      title={t.deleteArtifact}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
                {artifacts.length > 4 ? (
                  <button
                    type="button"
                    className="ov-see-all"
                    onClick={() => onChangeView("artifacts")}
                  >
                    {t.ovSeeAll}
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
      </aside>
    );
  }

  // =====================================================================
  // DRILL-DOWN VIEWS (with clean `← Overview` header)
  // =====================================================================
  return (
    <aside className="ov-panel ov-panel-wide" aria-label={viewTitleMap[view]}>
      <header className="ov-back-head">
        <button
          type="button"
          className="btn-ghost ov-back-btn"
          onClick={() => onChangeView("overview")}
        >
          <ArrowLeft size={14} />
          <span>{t.ovBack}</span>
        </button>
        <span className="ov-detail-title">{viewTitleMap[view]}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {view === "review" && displayedDiffText ? (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => void copyText("diff", displayedDiffText)}
              title={t.codeCopyDiff}
            >
              {copiedKey === "diff" ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
            </button>
          ) : null}
          {view === "artifacts" ? (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setCreatingNote((v) => !v)}
              title={t.ovNewNote}
            >
              <Plus size={14} />
            </button>
          ) : null}
          {view === "automations" ? (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setAutoPerm(activePermissionMode);
                setCreatingAuto((v) => !v);
              }}
              title={t.automationsCreateTitle}
            >
              <Plus size={14} />
            </button>
          ) : null}
        </div>
      </header>

      {/* DRILL-DOWN: REVIEW (Git Diff or Non-Git Snapshot Diff) */}
      {view === "review" ? (
        <div key="review" className="code-inspector-body tab-stage">
          {gitState?.isGitRepo && diffBaseOptions.length > 1 ? (
            <div className="diff-scope-bar">
              <GitBranch size={13} color="var(--accent)" />
              <SelectMenu
                value={diffBaseBranch}
                options={diffBaseOptions}
                onChange={(next) => {
                  setSelectedDiffFile("__all__");
                  setCommentingLineIdx(null);
                  onChangeDiffBaseBranch(next);
                }}
                ariaLabel={t.ovReview}
                placement="down"
              />
            </div>
          ) : null}
          {gitState && !gitState.isGitRepo ? (
            <div className="snapshot-mode-bar">
              <div className="snapshot-mode-row">
                <span className="snapshot-mode-label">
                  <History size={13} color="var(--accent)" />
                  <span>{t.snapshotModeBadge}</span>
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: 11.5, padding: "3px 7px" }}
                    onClick={() => void onResetBaseline()}
                    title={t.snapshotResetBaseline}
                  >
                    <Check size={12} />
                    {t.snapshotResetBaseline}
                  </button>
                  {gitState.canInitGit ? (
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ fontSize: 11.5, padding: "3px 7px", color: "var(--accent)" }}
                      onClick={() => void onInitGit()}
                      title={t.snapshotInitGit}
                    >
                      <GitBranch size={12} />
                      git init
                    </button>
                  ) : null}
                </div>
              </div>
              {gitState.snapshotLimited ? (
                <div className="snapshot-limited-note">
                  <span>{t.snapshotLimitedHint}</span>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: 11.5, padding: "4px 9px", alignSelf: "flex-start" }}
                    onClick={onPickProjectFolder}
                  >
                    <FolderOpen size={12} />
                    {t.openFolder}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {!gitState ? (
            <div className="code-inspector-empty">{t.notGitRepo}</div>
          ) : changedCount === 0 ? (
            <div className="code-inspector-empty" style={{ color: "var(--ok)" }}>
              {gitState.isGitRepo ? t.workingTreeClean(gitState.branch) : t.snapshotClean}
            </div>
          ) : (
            <>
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
                        <span
                          className={`git-badge ${f.status === "A" || f.status === "??" ? "add" : f.status === "D" ? "del" : "mod"}`}
                        >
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
                        onClick={() => onToggleAttachFile(f.path)}
                        title={t.codeAttachContext}
                        aria-label={`${t.codeAttachContext}: ${f.path}`}
                      >
                        {isAttached ? <Check size={12} /> : <AtSign size={12} />}
                      </button>
                    </div>
                  );
                })}
              </div>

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
                            onClick={() => {
                              setConfirmDiscardPath(null);
                              void onDiscardFile(activeFileDiffObj.path);
                            }}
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

              <div className="diff-code-pane scroller">
                {!displayedDiffText ? (
                  <div className="code-inspector-empty">{t.codeNoDiffForFile}</div>
                ) : (
                  parsedDiffLines.map((line) => {
                    const cls =
                      line.kind === "add"
                        ? "add"
                        : line.kind === "del"
                          ? "del"
                          : line.kind === "hunk"
                            ? "hunk"
                            : "";
                    const lineNo = line.newLine ?? line.oldLine;
                    const lineSide: "new" | "old" = line.kind === "del" ? "old" : "new";
                    const attachedComments =
                      line.commentable && lineNo !== null
                        ? reviewComments.filter(
                            (c) =>
                              c.filePath === line.filePath &&
                              c.lineNumber === lineNo &&
                              c.side === lineSide,
                          )
                        : [];
                    const isEditing = commentingLineIdx === line.index;

                    return (
                      <div key={line.index} className="diff-line-wrap">
                        <div className={`diff-line diff-line-interactive ${cls}`}>
                          <span className="diff-line-num">{lineNo ?? ""}</span>
                          {line.commentable ? (
                            <button
                              type="button"
                              className={`diff-line-comment-btn ${isEditing ? "active" : ""}`}
                              onClick={() => {
                                setCommentingLineIdx(isEditing ? null : line.index);
                                setCommentDraft("");
                              }}
                              title={t.diffAddComment}
                              aria-label={`${t.diffAddComment}: ${line.filePath}:${lineNo}`}
                            >
                              <Plus size={11} />
                            </button>
                          ) : (
                            <span className="diff-line-comment-spacer" />
                          )}
                          <span className="diff-line-text">{line.text || " "}</span>
                        </div>

                        {attachedComments.map((cmt) => (
                          <div key={cmt.id} className="diff-inline-comment">
                            <span className="diff-inline-comment-loc">
                              {cmt.filePath}:{cmt.lineNumber}
                            </span>
                            <span className="diff-inline-comment-body">{cmt.comment}</span>
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ padding: 2 }}
                              onClick={() =>
                                setReviewComments((prev) => prev.filter((item) => item.id !== cmt.id))
                              }
                              aria-label={t.removeItem(cmt.comment)}
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ))}

                        {isEditing ? (
                          <div className="diff-comment-editor">
                            <input
                              type="text"
                              className="field-input"
                              autoFocus
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSaveInlineComment(line);
                                } else if (e.key === "Escape") {
                                  setCommentingLineIdx(null);
                                  setCommentDraft("");
                                }
                              }}
                              placeholder={t.diffCommentPlaceholder}
                            />
                            <button
                              type="button"
                              className="btn-primary"
                              style={{ padding: "5px 10px", fontSize: 12 }}
                              disabled={!commentDraft.trim()}
                              onClick={() => handleSaveInlineComment(line)}
                            >
                              {t.diffCommentSave}
                            </button>
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ padding: "5px 8px", fontSize: 12 }}
                              onClick={() => {
                                setCommentingLineIdx(null);
                                setCommentDraft("");
                              }}
                            >
                              {t.codeCancel}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>

              {reviewComments.length > 0 ? (
                <div className="diff-review-queue-bar">
                  <span className="chip accent">{t.diffQueuedCount(reviewComments.length)}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ fontSize: 12 }}
                      onClick={() => setReviewComments([])}
                    >
                      {t.diffClearComments}
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: "5px 10px", fontSize: 12 }}
                      onClick={() => {
                        const batch = [...reviewComments];
                        setReviewComments([]);
                        setCommentingLineIdx(null);
                        onSendDiffComments(batch);
                      }}
                    >
                      <Send size={12} />
                      <span>{t.diffSendCommentsToAgent}</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* DRILL-DOWN: FILES */}
      {view === "files" ? (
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
                    onOpenFile={(n) => void openFileInViewer({ path: n.path, relPath: n.relPath })}
                    onAttachFile={onToggleAttachFile}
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
                    onClick={() => onToggleAttachFile(selectedFile.relPath)}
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
      ) : null}

      {/* DRILL-DOWN: TERMINAL */}
      {view === "terminal" ? (
        <div key="terminal" className="ov-detail-body tab-stage">
          <div className="ov-quick-chips">
            {["git status", "git log -n 5 --oneline", "ls -la"].map((preset) => (
              <button
                key={preset}
                type="button"
                className="chip"
                onClick={() => void submitShellCommand(preset)}
              >
                {preset}
              </button>
            ))}
          </div>

          {activeShellTask ? (
            <div className="diff-action-bar">
              <span className="diff-action-path">$ {activeShellTask.command}</span>
              <div className="diff-action-btns">
                {activeShellTask.status === "running" ? (
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ color: "var(--danger)" }}
                    onClick={() => void onStopShellCommand(activeShellTask.id)}
                  >
                    <Square size={12} fill="currentColor" />
                    {t.stopAgent}
                  </button>
                ) : (
                  <span
                    className="chip"
                    style={{ color: activeShellTask.status === "done" ? "var(--ok)" : "var(--danger)" }}
                  >
                    exit {activeShellTask.exitCode ?? 0}
                  </span>
                )}
              </div>
            </div>
          ) : null}

          <pre className="ov-terminal-log scroller">
            {activeShellTask ? activeShellTask.output || "..." : t.ovTerminalEmpty}
          </pre>

          <div className="ov-input-bar">
            <input
              type="text"
              className="field-input"
              style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              onKeyDown={handleTerminalKeyDown}
              placeholder={t.ovTerminalPlaceholder}
              aria-label={t.ovTerminalPlaceholder}
            />
            <button
              type="button"
              className="btn-primary"
              disabled={!cmdInput.trim()}
              onClick={() => void submitShellCommand()}
            >
              <Play size={13} />
            </button>
          </div>
        </div>
      ) : null}

      {/* DRILL-DOWN: EXTENSIONS (SKILLS + MCP) */}
      {view === "extensions" ? (
        <div key="extensions" className="ov-detail-scroll scroller tab-stage">
          {/* Skills section */}
          <div className="ov-ext-head">
            <span className="ov-ext-label">
              {t.ovSkills} <span className="ov-count">{skills.length}</span>
            </span>
            <button type="button" className="btn-secondary" onClick={onOpenStore}>
              <Store size={13} />
              {t.storeOpenStore}
            </button>
          </div>

          {skills.length > 0 ? (
            <div className="code-file-search" style={{ padding: 0, borderBottom: 0 }}>
              <Search size={13} style={{ left: 10 }} />
              <input
                type="text"
                value={skillFilter}
                onChange={(e) => setSkillFilter(e.target.value)}
                placeholder={t.ovSkillsSearch}
                aria-label={t.ovSkillsSearch}
              />
            </div>
          ) : null}

          {filteredSkills.length === 0 ? (
            <div className="code-inspector-empty" style={{ padding: "8px 4px" }}>
              {t.ovNoSkills}
            </div>
          ) : (
            <div className="ov-skill-list">
              {filteredSkills.map((sk) => {
                const isSelected = selectedSkillId === sk.id;
                return (
                  <div key={sk.id} className={`ov-skill-card ${isSelected ? "active" : ""}`}>
                    <div className="ov-skill-top">
                      <button
                        type="button"
                        className="ov-skill-title-btn"
                        onClick={() => setSelectedSkillId((cur) => (cur === sk.id ? null : sk.id))}
                      >
                        <span className="ov-skill-name">{sk.id}</span>
                        <span className="chip">{sk.source}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-ghost ov-skill-insert"
                        onClick={() => onInsertSkillCommand(sk.id)}
                        title={t.ovUseSkill}
                      >
                        /skill
                      </button>
                    </div>
                    {sk.description ? <div className="ov-skill-desc">{sk.description}</div> : null}
                    {isSelected && skillMarkdown ? (
                      <div className="ov-skill-preview scroller accordion-enter">
                        <SafeMarkdownBlock markdown={skillMarkdown} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {/* MCP Servers section */}
          <div className="ov-ext-head" style={{ marginTop: 8, paddingTop: 12, borderTop: "1px solid var(--border-subtle)" }}>
            <span className="ov-ext-label">
              {t.ovMcpSection} <span className="ov-count">{mcpServers.length}</span>
            </span>
            <button type="button" className="btn-secondary" onClick={onOpenMcpSettings}>
              <Plug size={13} />
              {t.ovOpenMcpSettings}
            </button>
          </div>
          {mcpServers.length === 0 ? (
            <div className="code-inspector-empty" style={{ padding: "8px 4px" }}>
              {t.ovNoMcpConnected}
            </div>
          ) : (
            mcpServers.map((srv) => (
              <div key={srv.name} className="mcp-row">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 560 }}>
                    <span className={`health-dot ${srv.connected ? "ok" : srv.disabled ? "warn" : "err"}`} />
                    {srv.name}
                  </span>
                  <span className="chip">{t.mcpToolsCount(srv.tools.length)}</span>
                </div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, color: "var(--text-muted)" }}>
                  {srv.command} {srv.args.join(" ")}
                </div>
                {srv.tools.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {srv.tools.map((tool) => (
                      <span key={tool.fullName} className="chip accent" title={tool.description}>
                        {tool.name}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>
      ) : null}

      {/* DRILL-DOWN: SUBAGENTS */}
      {view === "subagents" ? (
        <div key="subagents" className="ov-detail-body tab-stage">
          <div className="ov-input-bar">
            <input
              type="text"
              className="field-input"
              value={subagentInput}
              onChange={(e) => setSubagentInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void submitSubagent();
                }
              }}
              placeholder={t.ovSubagentPlaceholder}
            />
            <button
              type="button"
              className="btn-primary"
              disabled={!subagentInput.trim()}
              onClick={() => void submitSubagent()}
              title={t.ovLaunchSubagent}
            >
              <Play size={13} />
            </button>
          </div>

          {subagents.length === 0 ? (
            <div className="code-inspector-empty">{t.ovNoSubagents}</div>
          ) : (
            <>
              <div className="diff-file-list scroller">
                {subagents.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    className={`diff-file-row ${activeSubagent?.id === sub.id ? "active" : ""}`}
                    onClick={() => setSelectedSubagentId(sub.id)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      <span
                        className={`health-dot ${sub.status === "running" ? "warn pulse-dot" : sub.status === "done" ? "ok" : "err"}`}
                      />
                      <span className="ov-item-label">{sub.prompt}</span>
                    </span>
                    {sub.worktree ? <span className="chip accent">worktree</span> : null}
                  </button>
                ))}
              </div>
              {activeSubagent ? (
                <>
                  <div className="diff-action-bar">
                    <span className="diff-action-path">{activeSubagent.prompt}</span>
                    {activeSubagent.status === "running" ? (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ color: "var(--danger)" }}
                        onClick={() => void onStopSubagent(activeSubagent.id)}
                      >
                        <Square size={12} fill="currentColor" />
                      </button>
                    ) : null}
                  </div>
                  <pre className="ov-terminal-log scroller">{activeSubagent.output || "..."}</pre>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* DRILL-DOWN: SIDE QUESTIONS */}
      {view === "side-questions" ? (
        <div key="side-questions" className="ov-detail-body tab-stage">
          <div className="ov-input-bar">
            <input
              type="text"
              className="field-input"
              value={sideInput}
              onChange={(e) => setSideInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void submitSideQuestion();
                }
              }}
              placeholder={t.ovSideQuestionPlaceholder}
              disabled={askingSide}
            />
            <button
              type="button"
              className="btn-primary"
              disabled={!sideInput.trim() || askingSide}
              onClick={() => void submitSideQuestion()}
              title={t.ovAskSideQuestion}
            >
              <Send size={13} />
            </button>
          </div>

          {askingSide ? (
            <div style={{ padding: "8px 14px" }}>
              <span className="shimmer-text" style={{ fontSize: 12.5 }}>
                {t.thinkingNow}
              </span>
            </div>
          ) : null}

          {sideQuestions.length === 0 ? (
            <div className="code-inspector-empty">{t.ovNoSideQuestions}</div>
          ) : (
            <>
              <div className="diff-file-list scroller">
                {sideQuestions.map((sq) => (
                  <div
                    key={sq.id}
                    className={`diff-file-item ${activeSideQuestion?.id === sq.id ? "active" : ""}`}
                  >
                    <button
                      type="button"
                      className="diff-file-main"
                      onClick={() => setSelectedSideId(sq.id)}
                    >
                      <MessageSquarePlus size={13} className="ov-icon" />
                      <span className="ov-item-label">{sq.title}</span>
                    </button>
                    <button
                      type="button"
                      className="tree-attach-btn"
                      style={{ color: "var(--danger)" }}
                      onClick={() => void onDeleteSideQuestion(sq.id)}
                      aria-label={t.removeItem(sq.title)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>

              {activeSideQuestion ? (
                <div className="ov-side-detail scroller">
                  <div className="ov-side-q">{activeSideQuestion.prompt}</div>
                  {activeSideQuestion.thinking ? (
                    <details className="think-box" style={{ marginBottom: 10 }}>
                      <summary className="think-toggle" style={{ cursor: "pointer" }}>
                        {t.ovThinking}
                      </summary>
                      <div className="think-body scroller">{activeSideQuestion.thinking}</div>
                    </details>
                  ) : null}
                  <SafeMarkdownBlock markdown={activeSideQuestion.answer} />
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* DRILL-DOWN: BACKGROUND TASKS */}
      {view === "background-tasks" ? (
        <div key="background-tasks" className="ov-detail-body tab-stage">
          {shellTasks.length === 0 ? (
            <div className="code-inspector-empty">{t.ovNoBackgroundTasks}</div>
          ) : (
            <>
              <div className="diff-file-list scroller">
                {shellTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    className={`diff-file-row ${activeShellTask?.id === task.id ? "active" : ""}`}
                    onClick={() => setSelectedTaskId(task.id)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      <Terminal size={13} className="ov-icon" />
                      <span className="ov-item-label">{task.command}</span>
                    </span>
                    <span
                      className={`health-dot ${task.status === "running" ? "warn pulse-dot" : task.status === "done" ? "ok" : "err"}`}
                    />
                  </button>
                ))}
              </div>
              {activeShellTask ? (
                <>
                  <div className="diff-action-bar">
                    <span className="diff-action-path">$ {activeShellTask.command}</span>
                    {activeShellTask.status === "running" ? (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ color: "var(--danger)" }}
                        onClick={() => void onStopShellCommand(activeShellTask.id)}
                      >
                        <Square size={12} fill="currentColor" />
                        {t.stopAgent}
                      </button>
                    ) : (
                      <span className="chip">exit {activeShellTask.exitCode ?? 0}</span>
                    )}
                  </div>
                  <pre className="ov-terminal-log scroller">{activeShellTask.output || "..."}</pre>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* DRILL-DOWN: AUTOMATIONS */}
      {view === "automations" ? (
        <div key="automations" className="ov-detail-body tab-stage">
          <div className="ov-detail-scroll scroller" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {autoError ? (
              <p role="alert" style={{ color: "var(--danger)", margin: 0, fontSize: 12 }}>
                {autoError}
              </p>
            ) : null}

            {creatingAuto ? (
              <div className="auto-form-card">
                <strong style={{ fontSize: 12.5 }}>{t.automationsCreateTitle}</strong>
                <input
                  type="text"
                  className="field-input"
                  value={autoName}
                  onChange={(e) => setAutoName(e.target.value)}
                  placeholder={t.automationsNamePlaceholder}
                />
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <SelectMenu
                    value={autoKind}
                    options={[
                      { value: "agent", label: t.automationsKindAgent },
                      { value: "shell", label: t.automationsKindShell },
                    ]}
                    onChange={(v) => setAutoKind(v as AutomationKind)}
                    ariaLabel={t.automationsCreateTitle}
                    placement="down"
                  />
                  <SelectMenu
                    value={autoInterval}
                    options={[
                      { value: "15", label: t.automationsNextRun(15) },
                      { value: "60", label: t.automationsNextRun(60) },
                      { value: "360", label: t.automationsNextRun(360) },
                      { value: "1440", label: t.automationsNextRun(1440) },
                    ]}
                    onChange={setAutoInterval}
                    ariaLabel={t.automationsIntervalLabel}
                    placement="down"
                  />
                  <SelectMenu
                    value={autoPerm}
                    options={[
                      { value: "read-only", label: t.permissionLabels["read-only"] },
                      { value: "workspace-write", label: t.permissionLabels["workspace-write"] },
                      { value: "full-auto", label: t.permissionLabels["full-auto"] },
                    ]}
                    onChange={(v) => setAutoPerm(v as PermissionMode)}
                    ariaLabel={t.permissionModeLabel}
                    placement="down"
                  />
                </div>
                <textarea
                  className="field-textarea scroller"
                  rows={3}
                  value={autoPrompt}
                  onChange={(e) => setAutoPrompt(e.target.value)}
                  placeholder={t.automationsPromptPlaceholder}
                />
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!workspaceDir || !autoPrompt.trim() || busyAutoId === "__create__"}
                    onClick={() => void handleCreateAutomation()}
                  >
                    {t.automationsAddBtn}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setCreatingAuto(false)}
                  >
                    {t.codeCancel}
                  </button>
                </div>
              </div>
            ) : null}

            {automations.length === 0 && !creatingAuto ? (
              <div className="code-inspector-empty" style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}>
                <span>{t.automationsEmpty}</span>
                {workspaceDir ? (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      setAutoPerm(activePermissionMode);
                      setCreatingAuto(true);
                    }}
                  >
                    <Plus size={13} />
                    {t.automationsCreateTitle}
                  </button>
                ) : null}
              </div>
            ) : (
              automations.map((rule) => {
                const isRunning = rule.lastStatus === "running" || busyAutoId === rule.id;
                return (
                  <article key={rule.id} className="auto-rule-card">
                    <div className="auto-rule-head">
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <span
                          className={`health-dot ${
                            isRunning
                              ? "warn pulse-dot"
                              : rule.lastStatus === "error"
                                ? "err"
                                : rule.enabled
                                  ? "ok"
                                  : ""
                          }`}
                        />
                        <strong className="auto-rule-name" title={rule.name}>
                          {rule.name}
                        </strong>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                        <button
                          type="button"
                          className={`btn-ghost ${rule.enabled ? "toggle-pill active" : ""}`}
                          style={{ padding: "3px 6px", fontSize: 11 }}
                          onClick={async () => {
                            setAutoError("");
                            setBusyAutoId(rule.id);
                            try {
                              await onSaveAutomation({
                                id: rule.id,
                                name: rule.name,
                                workspaceDir: rule.workspaceDir,
                                kind: rule.kind,
                                prompt: rule.prompt,
                                intervalMinutes: rule.intervalMinutes,
                                modelSpec: rule.modelSpec,
                                permissionMode: rule.permissionMode,
                                enabled: !rule.enabled,
                              });
                            } catch (err) {
                              setAutoError(err instanceof Error ? err.message : String(err));
                            } finally {
                              setBusyAutoId(null);
                            }
                          }}
                          title={rule.enabled ? t.disable : t.enable}
                        >
                          <Power size={11} />
                          <span>{rule.enabled ? t.disable : t.enable}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: 4 }}
                          disabled={isRunning}
                          onClick={async () => {
                            setAutoError("");
                            setBusyAutoId(rule.id);
                            try {
                              await onRunAutomationNow(rule.id);
                            } catch (err) {
                              setAutoError(err instanceof Error ? err.message : String(err));
                            } finally {
                              setBusyAutoId(null);
                            }
                          }}
                          title={t.automationsRunNow}
                          aria-label={t.automationsRunNow}
                        >
                          <Play size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: 4, color: "var(--danger)" }}
                          onClick={() => void onDeleteAutomation(rule.id)}
                          aria-label={t.removeItem(rule.name)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    <div className="auto-rule-meta">
                      <span className="chip">{rule.kind === "shell" ? t.automationsKindShell : t.automationsKindAgent}</span>
                      <span className="chip">{t.automationsNextRun(rule.intervalMinutes)}</span>
                      <span className="chip">{t.permissionLabels[rule.permissionMode]}</span>
                    </div>

                    <p className="auto-rule-prompt">{rule.prompt}</p>

                    {rule.runs && rule.runs.length > 0 ? (
                      <details className="auto-rule-logs">
                        <summary>
                          {t.automationsLogsTitle} ({rule.runs.length}) ·{" "}
                          {rule.runs[0].status === "done" ? "OK" : `exit ${rule.runs[0].exitCode ?? 1}`}
                        </summary>
                        <div className="auto-log-list">
                          {rule.runs.slice(0, 4).map((log) => (
                            <div key={log.id} className="auto-log-item">
                              <div className="auto-log-head">
                                <span className={`health-dot ${log.status === "done" ? "ok" : "err"}`} />
                                <span>{new Date(log.startedAt).toLocaleTimeString()}</span>
                                <span>{((log.finishedAt - log.startedAt) / 1000).toFixed(1)}s</span>
                              </div>
                              <pre className="scroller">{log.output}</pre>
                            </div>
                          ))}
                        </div>
                      </details>
                    ) : (
                      <span className="auto-rule-never">{t.automationsNeverRan}</span>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {/* DRILL-DOWN: ARTIFACTS */}
      {view === "artifacts" ? (
        <div key="artifacts" className="ov-detail-body tab-stage">
          {creatingNote ? (
            <div className="ov-detail-scroll scroller">
              <input
                type="text"
                className="field-input"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder={t.ovNoteTitlePlaceholder}
              />
              <textarea
                className="field-textarea scroller"
                rows={7}
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder={t.ovNoteBodyPlaceholder}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!noteTitle.trim() || !noteBody.trim()}
                  onClick={() => void submitNote()}
                >
                  {t.ovSaveNote}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setCreatingNote(false)}
                >
                  {t.codeCancel}
                </button>
              </div>
            </div>
          ) : artifacts.length === 0 ? (
            <div className="code-inspector-empty">{t.ovNoArtifacts}</div>
          ) : (
            <>
              <div className="diff-file-list scroller">
                {artifacts.map((art) => (
                  <div
                    key={art.id}
                    className={`diff-file-item ${activeArtifact?.id === art.id ? "active" : ""}`}
                  >
                    <button
                      type="button"
                      className="diff-file-main"
                      onClick={() => setSelectedArtifactId(art.id)}
                    >
                      <FileText size={13} className="ov-icon" />
                      <span className="ov-item-label">{art.title}</span>
                    </button>
                    <button
                      type="button"
                      className="ov-item-del"
                      onClick={() => {
                        if (selectedArtifactId === art.id) setSelectedArtifactId(null);
                        void onDeleteNote(art.id);
                      }}
                      aria-label={t.removeItem(art.title)}
                      title={t.deleteArtifact}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
              {activeArtifact ? (
                <div className="ov-side-detail scroller">
                  <div className="ov-artifact-detail-head">
                    <span className="ov-artifact-detail-title" title={activeArtifact.title}>
                      {activeArtifact.title}
                    </span>
                    <button
                      type="button"
                      className="btn-ghost ov-artifact-detail-del"
                      onClick={() => {
                        setSelectedArtifactId(null);
                        void onDeleteNote(activeArtifact.id);
                      }}
                      title={t.deleteArtifact}
                      aria-label={t.removeItem(activeArtifact.title)}
                    >
                      <Trash2 size={13} />
                      <span>{t.deleteArtifact}</span>
                    </button>
                  </div>
                  <SafeMarkdownBlock markdown={artifactMarkdown || activeArtifact.content || ""} />
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </aside>
  );
}
