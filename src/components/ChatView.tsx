import {
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  FileCode2,
  FolderKanban,
  Layers,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { extractThreadArtifacts } from "../lib/artifacts";
import { renderMarkdownToRawHtml, safeSetHTML } from "../lib/sanitize";
import type { ArtifactItem, ChatMessage, ChatThread, Project, ToolCallRecord } from "../lib/types";

interface SafeMarkdownProps {
  markdown: string;
}

function SafeMarkdown({ markdown }: SafeMarkdownProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rawHtml = renderMarkdownToRawHtml(markdown);
    void safeSetHTML(el, rawHtml);
  }, [markdown]);

  return <div ref={ref} className="prose" />;
}

function ThinkingBlock({
  thinking,
  thinkingMs,
  isLive,
}: {
  thinking: string;
  thinkingMs?: number;
  isLive: boolean;
}) {
  const [open, setOpen] = useState(isLive);
  const label = isLive
    ? "Thinking..."
    : thinkingMs
      ? `Thought for ${(thinkingMs / 1000).toFixed(1)}s`
      : "Reasoning trace";

  return (
    <div className="think-box">
      <button
        type="button"
        className="think-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="think-toggle-left">
          <BrainCircuit size={14} />
          <span>{label}</span>
        </span>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {open ? <div className="think-body scroller">{thinking}</div> : null}
    </div>
  );
}

function ToolCallCard({ tc }: { tc: ToolCallRecord }) {
  const [open, setOpen] = useState(false);
  const badgeColor =
    tc.status === "error" ? "var(--danger)" : tc.status === "running" ? "var(--warn)" : "var(--ok)";

  return (
    <div className="tool-card">
      <button
        type="button"
        className="tool-card-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
          <Wrench size={13} color="var(--cyan)" />
          <strong>{tc.toolName}</strong>
          <span style={{ color: "var(--text-muted)" }}>({tc.serverName})</span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: badgeColor }}>
          <span>{tc.status}</span>
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </span>
      </button>
      {open ? (
        <div className="tool-card-body">
          <div>Input</div>
          <pre className="scroller">{JSON.stringify(tc.input, null, 2)}</pre>
          {tc.output ? (
            <>
              <div>Output</div>
              <pre className="scroller">{tc.output}</pre>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const STARTERS = [
  {
    icon: Sparkles,
    title: "Build an interactive artifact",
    desc: "Generate a live HTML/SVG widget rendered inside the split-pane sandbox.",
    prompt: "Create an interactive HTML/JS benchmarking calculator comparing latency and tokens/sec as an artifact.",
  },
  {
    icon: Code2,
    title: "Audit a tricky race condition",
    desc: "Reason through concurrency, locks, and clean minimal patches with LeM v2.",
    prompt: "Review how a single-GPU asyncio queue should handle client disconnects during SSE streaming without leaking locks.",
  },
  {
    icon: Layers,
    title: "Draw a Mermaid architecture diagram",
    desc: "Visualize services, IPC boundaries, and data flows cleanly offline.",
    prompt: "Draw a Mermaid flowchart showing Electron main process, preload bridge, XaLL API gateway, and stdio MCP servers.",
  },
  {
    icon: FileCode2,
    title: "Write a clean Python utility",
    desc: "Fast production-ready script with full typing and pytest test cases.",
    prompt: "Write a zero-dependency Python JSONL streaming parser with backpressure and unit tests.",
  },
];

interface ChatViewProps {
  thread: ChatThread;
  project?: Project;
  isStreaming: boolean;
  activeArtifactId: string | null;
  onSelectArtifact: (art: ArtifactItem) => void;
  onQuickStarter: (prompt: string) => void;
}

export function ChatView({
  thread,
  project,
  isStreaming,
  activeArtifactId,
  onSelectArtifact,
  onQuickStarter,
}: ChatViewProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { byMessage } = extractThreadArtifacts(thread.messages);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "auto" });
  }, [thread.messages.length, isStreaming]);

  const copyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <>
      <div className="chat-topbar">
        <div className="chat-topbar-title">
          <h1>{thread.title}</h1>
          {project ? (
            <span className="chip cyan">
              <FolderKanban size={11} />
              {project.name}
            </span>
          ) : null}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span className="chip">{thread.model}</span>
          <span className="chip">{thread.effort.replace("_", " ")}</span>
        </div>
      </div>

      <div className="chat-messages scroller">
        <div className="chat-inner">
          {thread.messages.length === 0 ? (
            <div className="hero-empty">
              <div className="hero-emblem">
                <img src="./brand/xall-logo-mark-transparent.svg" alt="XaLL AI emblem" />
              </div>
              <h2>What are we building today?</h2>
              <p>
                Local-first reasoning powered by XaLLmi LeM &amp; XaLLbi IoN over XaLL API, with live
                sandboxed Artifacts, Projects, Code Workspace, and stdio MCP tools.
              </p>
              <div className="starter-grid">
                {STARTERS.map((st) => {
                  const Icon = st.icon;
                  return (
                    <button
                      key={st.title}
                      type="button"
                      className="starter-card"
                      onClick={() => onQuickStarter(st.prompt)}
                    >
                      <span className="starter-card-title">
                        <Icon size={15} color="var(--cyan)" />
                        {st.title}
                      </span>
                      <span className="starter-card-desc">{st.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            thread.messages.map((msg, idx) => {
              const isLast = idx === thread.messages.length - 1;
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="msg-row user">
                    <div className="msg-user-bubble">
                      {msg.attachments && msg.attachments.length > 0 ? (
                        <div className="msg-attachments">
                          {msg.attachments.map((att) => (
                            <span key={att.id} className="chip">
                              {att.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {msg.content}
                    </div>
                  </div>
                );
              }

              const parsed = byMessage.get(msg.id);
              const cleanMd = parsed ? parsed.cleanMarkdown : msg.content;
              const arts = parsed ? parsed.artifacts : [];
              const liveThinking = Boolean(isStreaming && isLast && msg.thinking && !msg.content);

              return (
                <article key={msg.id} className="msg-row assistant">
                  <div className="msg-assistant-head">
                    <span className="msg-assistant-avatar">
                      <img src="./brand/xall-logo-mark-transparent.svg" alt="" />
                    </span>
                    <strong style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                      {msg.model || thread.model}
                    </strong>
                    {msg.effort ? <span>· {msg.effort.replace("_", " ")}</span> : null}
                  </div>

                  {msg.thinking ? (
                    <ThinkingBlock
                      thinking={msg.thinking}
                      thinkingMs={msg.thinkingMs}
                      isLive={liveThinking}
                    />
                  ) : null}

                  {msg.toolCalls && msg.toolCalls.length > 0 ? (
                    <div className="tool-cards">
                      {msg.toolCalls.map((tc) => (
                        <ToolCallCard key={tc.id} tc={tc} />
                      ))}
                    </div>
                  ) : null}

                  {cleanMd ? (
                    <SafeMarkdown markdown={cleanMd} />
                  ) : isStreaming && isLast ? (
                    <div style={{ color: "var(--text-muted)", fontSize: 13 }}>Generating response...</div>
                  ) : null}

                  {arts.length > 0 ? (
                    <div className="artifact-cards">
                      {arts.map((art) => (
                        <button
                          key={art.id}
                          type="button"
                          className={`artifact-chip-card ${activeArtifactId === art.id ? "active" : ""}`}
                          onClick={() => onSelectArtifact(art)}
                        >
                          <span className="artifact-chip-icon">
                            <Code2 size={16} />
                          </span>
                          <span className="artifact-chip-meta">
                            <span className="artifact-chip-title">{art.title}</span>
                            <span className="artifact-chip-sub">
                              {art.kind.toUpperCase()} · v{art.version} · Click to open in sandbox
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {msg.content && !(isStreaming && isLast) ? (
                    <div className="msg-actions">
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => void copyMessage(msg)}
                      >
                        {copiedId === msg.id ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
                        {copiedId === msg.id ? "Copied" : "Copy"}
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>
      </div>
    </>
  );
}
