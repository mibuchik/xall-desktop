import {
  BrainCircuit,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  GitBranch,
  Play,
  RefreshCw,
  Square,
  Terminal,
} from "lucide-react";
import { useEffect, useState } from "react";
import type {
  CodeFileNode,
  CodeGitState,
  EffortLevel,
  XaLLDesktopBridge,
} from "../lib/types";
import { EFFORT_OPTIONS } from "./Composer";

interface CodeWorkspaceProps {
  bridge: XaLLDesktopBridge;
  initialDir: string;
}

const CODE_MODELS = [
  { value: "xall-turbo/xallmi-lem", label: "XaLLmi LeM (xall-turbo)" },
  { value: "xall-turbo/xallbi-ion", label: "XaLLbi IoN (xall-turbo)" },
];

function FileTreeItem({
  node,
  depth,
  selectedPath,
  onOpenFile,
}: {
  node: CodeFileNode;
  depth: number;
  selectedPath: string | null;
  onOpenFile: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 1);

  if (node.isDir) {
    return (
      <div>
        <button
          type="button"
          className="tree-node"
          style={{ paddingLeft: 8 + depth * 14 }}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {expanded ? <FolderOpen size={14} color="var(--accent)" /> : <Folder size={14} color="var(--accent)" />}
          <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {node.name}
          </span>
        </button>
        {expanded && node.children ? (
          <div>
            {node.children.map((child) => (
              <FileTreeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                onOpenFile={onOpenFile}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <button
      type="button"
      className={`tree-node ${selectedPath === node.path ? "active" : ""}`}
      style={{ paddingLeft: 24 + depth * 14 }}
      onClick={() => onOpenFile(node.path)}
    >
      <FileCode2 size={13} />
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {node.name}
      </span>
    </button>
  );
}

export function CodeWorkspace({ bridge, initialDir }: CodeWorkspaceProps) {
  const [dir, setDir] = useState(initialDir);
  const [tree, setTree] = useState<CodeFileNode[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>("");
  const [gitState, setGitState] = useState<CodeGitState | null>(null);
  const [centerMode, setCenterMode] = useState<"file" | "diff">("diff");

  const [prompt, setPrompt] = useState("");
  const [modelSpec, setModelSpec] = useState(CODE_MODELS[0].value);
  const [effort, setEffort] = useState<EffortLevel>("high");
  const [megaThink, setMegaThink] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [consoleLog, setConsoleLog] = useState<string>(
    "Ready. Select a local repository and run XaLL Code tasks with live diff inspection.\n",
  );

  const loadWorkspace = async (targetDir: string) => {
    if (!targetDir) return;
    const [nextTree, nextGit] = await Promise.all([
      bridge.getWorkspaceTree(targetDir),
      bridge.getWorkspaceGit(targetDir),
    ]);
    setTree(nextTree);
    setGitState(nextGit);
  };

  useEffect(() => {
    void loadWorkspace(dir);
  }, [dir]);

  useEffect(() => {
    return bridge.onCodeRunEvent((ev) => {
      if (ev.type === "stdout" || ev.type === "stderr" || ev.type === "error") {
        setConsoleLog((prev) => prev + (ev.chunk || ""));
      } else if (ev.type === "exit") {
        setConsoleLog((prev) => `${prev}\n[process exited with code ${ev.exitCode ?? 0}]\n`);
        setActiveRunId(null);
        void loadWorkspace(dir);
      }
    });
  }, [bridge, dir]);

  const handlePickFolder = async () => {
    const picked = await bridge.pickWorkspaceDir();
    if (picked) {
      setDir(picked);
      setSelectedFile(null);
      setFileContent("");
    }
  };

  const handleOpenFile = async (filePath: string) => {
    setSelectedFile(filePath);
    setCenterMode("file");
    try {
      const res = await bridge.readWorkspaceFile(filePath);
      setFileContent(res.content + (res.truncated ? "\n\n// [truncated at 256 KB]" : ""));
    } catch (err) {
      setFileContent(`Failed to read file: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleRunAgent = async () => {
    const clean = prompt.trim();
    if (!clean || activeRunId) return;
    setConsoleLog(`$ xall run --auto --effort ${effort}${megaThink ? " --mega-think" : ""} -m ${modelSpec}\n> ${clean}\n\n`);
    const { runId } = await bridge.runCodeAgent({
      dir,
      prompt: clean,
      modelSpec,
      effort,
      megaThink,
    });
    setActiveRunId(runId);
  };

  const handleStopAgent = async () => {
    if (!activeRunId) return;
    await bridge.stopCodeAgent(activeRunId);
    setActiveRunId(null);
    setConsoleLog((prev) => `${prev}\n[stopped by user]\n`);
  };

  return (
    <section className="view-pane" aria-label="Code workspace">
      <header className="view-header">
        <div style={{ minWidth: 0 }}>
          <h1>Code Workspace</h1>
          <p style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{dir}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {gitState?.isGitRepo ? (
            <span className="chip accent">
              <GitBranch size={12} />
              {gitState.branch} ({gitState.statusLines.length} changed)
            </span>
          ) : null}
          <button type="button" className="btn-secondary" onClick={() => void loadWorkspace(dir)}>
            <RefreshCw size={14} />
            Refresh
          </button>
          <button type="button" className="btn-primary" onClick={() => void handlePickFolder()}>
            <FolderOpen size={14} />
            Open folder
          </button>
        </div>
      </header>

      <div className="code-layout">
        {/* Column 1: File Explorer */}
        <div className="code-col">
          <div className="code-col-head">
            <span>Files</span>
          </div>
          <div className="scroller" style={{ flex: 1, overflowY: "auto", padding: 8 }}>
            {tree.length === 0 ? (
              <div style={{ padding: 10, color: "var(--text-muted)", fontSize: 12 }}>No files visible.</div>
            ) : (
              tree.map((node) => (
                <FileTreeItem
                  key={node.path}
                  node={node}
                  depth={0}
                  selectedPath={selectedFile}
                  onOpenFile={(p) => void handleOpenFile(p)}
                />
              ))
            )}
          </div>
        </div>

        {/* Column 2: File Viewer / Live Git Diff */}
        <div className="code-col">
          <div className="code-col-head">
            <span>{centerMode === "diff" ? "Git Status & Diff" : selectedFile || "File Preview"}</span>
            <div className="segmented">
              <button
                type="button"
                className={centerMode === "diff" ? "active" : ""}
                onClick={() => setCenterMode("diff")}
              >
                Git Diff
              </button>
              <button
                type="button"
                className={centerMode === "file" ? "active" : ""}
                onClick={() => setCenterMode("file")}
              >
                File
              </button>
            </div>
          </div>

          {centerMode === "diff" ? (
            <div className="code-viewer scroller">
              {!gitState?.isGitRepo ? (
                <div style={{ color: "var(--text-muted)" }}>Selected folder is not a Git repository.</div>
              ) : gitState.statusLines.length === 0 && !gitState.diff ? (
                <div style={{ color: "var(--ok)" }}>Working tree clean on branch {gitState.branch}.</div>
              ) : (
                <>
                  {gitState.statusLines.length > 0 ? (
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ color: "var(--text-muted)", marginBottom: 6 }}>Changed files:</div>
                      {gitState.statusLines.map((line, i) => (
                        <div key={`${line}-${i}`} style={{ color: "var(--accent)" }}>
                          {line}
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {gitState.diff
                    ? gitState.diff.split("\n").map((line, idx) => {
                        const cls = line.startsWith("+") && !line.startsWith("+++")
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
                    : null}
                </>
              )}
            </div>
          ) : (
            <pre className="code-viewer scroller">
              <code>{fileContent || "Click any file in the explorer to inspect its contents."}</code>
            </pre>
          )}
        </div>

        {/* Column 3: XaLL Code Live Agent Runner */}
        <div className="code-col">
          <div className="code-col-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Terminal size={13} color="var(--accent)" />
              XaLL Code Agent
            </span>
            {activeRunId ? <span className="chip accent">Running</span> : <span className="chip">Idle</span>}
          </div>

          <pre className="agent-console scroller">{consoleLog}</pre>

          <div
            style={{
              padding: 12,
              borderTop: "1px solid var(--border-subtle)",
              background: "var(--bg-sidebar)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <textarea
              className="field-textarea scroller"
              style={{ minHeight: 74 }}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe a coding task for XaLL Code in this repo..."
              aria-label="XaLL Code task prompt"
            />
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <select
                className="ctrl-select"
                value={modelSpec}
                onChange={(e) => setModelSpec(e.target.value)}
                aria-label="Code agent model"
              >
                {CODE_MODELS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                className="ctrl-select"
                value={effort}
                onChange={(e) => setEffort(e.target.value as EffortLevel)}
                aria-label="Code agent effort"
              >
                {EFFORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={`toggle-pill ${megaThink ? "active" : ""}`}
                onClick={() => setMegaThink((v) => !v)}
              >
                <BrainCircuit size={12} />
                Mega
              </button>
            </div>
            {activeRunId ? (
              <button
                type="button"
                className="btn-secondary"
                style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
                onClick={() => void handleStopAgent()}
              >
                <Square size={14} />
                Stop agent
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary"
                disabled={!prompt.trim()}
                onClick={() => void handleRunAgent()}
              >
                <Play size={14} />
                Run XaLL Code
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
