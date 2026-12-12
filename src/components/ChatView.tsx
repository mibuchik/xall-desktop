import {
  BookOpen,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  FileCode2,
  FolderKanban,
  GitBranch,
  Layers,
  Plus,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { extractThreadArtifacts } from "../lib/artifacts";
import { formatChatMessageModelLabel } from "../lib/externalProviders";
import type { UiStrings } from "../lib/i18n";
import { renderMarkdownToRawHtml, safeSetHTML } from "../lib/sanitize";
import type {
  ArtifactItem,
  ChatMessage,
  ChatThread,
  ExternalApiProvider,
  MessageMetrics,
  Project,
  RagCitation,
  ToolCallRecord,
} from "../lib/types";
import { XaLLMark } from "./XaLLMark";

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
  t,
  thinking,
  thinkingMs,
  isLive,
}: {
  t: UiStrings;
  thinking: string;
  thinkingMs?: number;
  isLive: boolean;
}) {
  const [open, setOpen] = useState(isLive);
  const label = isLive
    ? t.thinkingNow
    : thinkingMs
      ? t.thoughtFor((thinkingMs / 1000).toFixed(1))
      : t.reasoningTrace;

  return (
    <div className={`think-box ${isLive ? "is-live" : ""}`}>
      <button
        type="button"
        className="think-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="think-toggle-left">
          <BrainCircuit size={14} className={isLive ? "live-icon" : ""} />
          <span className={isLive ? "shimmer-text" : ""}>{label}</span>
        </span>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {open ? <div className="think-body accordion-enter scroller">{thinking}</div> : null}
    </div>
  );
}

function ToolCallCard({ t, tc }: { t: UiStrings; tc: ToolCallRecord }) {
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
          <Wrench size={13} color="var(--accent)" />
          <strong>{tc.toolName}</strong>
          <span style={{ color: "var(--text-muted)" }}>({tc.serverName})</span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: badgeColor }}>
          <span>{t.toolStatus[tc.status]}</span>
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </span>
      </button>
      {open ? (
        <div className="tool-card-body accordion-enter">
          <div>{t.toolInput}</div>
          <pre className="scroller">{JSON.stringify(tc.input, null, 2)}</pre>
          {tc.output ? (
            <>
              <div>{t.toolOutput}</div>
              <pre className="scroller">{tc.output}</pre>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function RagCitationsBlock({ t, citations }: { t: UiStrings; citations: RagCitation[] }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const selected = citations.find((c) => c.id === activeId) || null;

  return (
    <div className="rag-citations-box">
      <div className="rag-citations-row">
        <span className="rag-citations-label">
          <BookOpen size={12} color="var(--accent)" />
          {t.ragSourcesCount(citations.length)}
        </span>
        {citations.map((c) => {
          const loc = c.page ? `${c.fileName} · p.${c.page}` : `${c.fileName}:L${c.startLine}-${c.endLine}`;
          return (
            <button
              key={c.id}
              type="button"
              className={`rag-cite-chip ${activeId === c.id ? "active" : ""}`}
              onClick={() => setActiveId((prev) => (prev === c.id ? null : c.id))}
            >
              {loc}
            </button>
          );
        })}
      </div>
      {selected ? (
        <pre className="rag-cite-preview scroller">{selected.snippet}</pre>
      ) : null}
    </div>
  );
}

function formatMessageTelemetry(m?: MessageMetrics): string {
  if (!m) return "";
  const parts: string[] = [];
  if (m.tokensPerSec) parts.push(`${m.tokensPerSec} t/s`);
  if (m.ttftMs) parts.push(`TTFT ${m.ttftMs < 1000 ? `${m.ttftMs} ms` : `${(m.ttftMs / 1000).toFixed(2)}s`}`);
  if (m.outputTokens) parts.push(`${m.outputTokens} tok`);
  if (m.isLocal !== undefined) parts.push(m.isLocal ? "Local" : "Cloud");
  return parts.join(" · ");
}

const STARTER_ICONS = [Sparkles, Code2, Layers, FileCode2];

interface ChatViewProps {
  t: UiStrings;
  thread: ChatThread;
  project?: Project;
  externalProviders?: ExternalApiProvider[];
  isStreaming: boolean;
  activeArtifactId: string | null;
  canCreateNewChat: boolean;
  onNewChat: () => void;
  onForkFromMessage: (messageId: string) => void;
  onSelectArtifact: (art: ArtifactItem) => void;
  onQuickStarter: (prompt: string) => void;
}

export function ChatView({
  t,
  thread,
  project,
  externalProviders = [],
  isStreaming,
  activeArtifactId,
  canCreateNewChat,
  onNewChat,
  onForkFromMessage,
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

  const displayTitle = thread.title === "New chat" ? t.newChat : thread.title;

  return (
    <>
      <div className="chat-topbar">
        <div className="chat-topbar-title">
          <h1>{displayTitle}</h1>
          {thread.forkedFromThreadId ? (
            <span className="chip">
              <GitBranch size={11} />
              {t.branchBadge}
            </span>
          ) : null}
          {project ? (
            <span className="chip accent">
              <FolderKanban size={11} />
              {project.name}
            </span>
          ) : null}
        </div>
        <div className="topbar-meta">
          <span>{formatChatMessageModelLabel(thread.model, externalProviders)}</span>
          <span>·</span>
          <span>{t.effortLabels[thread.effort] || thread.effort}</span>
          <button
            type="button"
            className="btn-ghost topbar-new-btn"
            onClick={onNewChat}
            disabled={!canCreateNewChat}
            title={canCreateNewChat ? `${t.newChat} (Ctrl+N)` : t.alreadyInNewChat}
            aria-label={t.newChat}
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      <div className="chat-messages scroller">
        <div className="chat-inner">
          {thread.messages.length === 0 ? (
            <div className="hero-empty">
              <div className="hero-emblem">
                <XaLLMark size={30} />
              </div>
              <h2>{t.heroTitle}</h2>
              <p>{t.heroSubtitle}</p>
              <div className="starter-grid">
                {t.starters.map((st, idx) => {
                  const Icon = STARTER_ICONS[idx % STARTER_ICONS.length];
                  return (
                    <button
                      key={st.title}
                      type="button"
                      className="starter-card"
                      onClick={() => onQuickStarter(st.prompt)}
                    >
                      <span className="starter-card-title">
                        <Icon size={15} color="var(--accent)" />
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
                      <XaLLMark size={13} />
                    </span>
                    <strong style={{ color: "var(--text-primary)", fontWeight: 560 }}>
                      {formatChatMessageModelLabel(msg.model || thread.model, externalProviders)}
                    </strong>
                    {msg.effort ? <span>· {t.effortLabels[msg.effort] || msg.effort}</span> : null}
                  </div>

                  {msg.thinking ? (
                    <ThinkingBlock
                      t={t}
                      thinking={msg.thinking}
                      thinkingMs={msg.thinkingMs}
                      isLive={liveThinking}
                    />
                  ) : null}

                  {msg.toolCalls && msg.toolCalls.length > 0 ? (
                    <div className="tool-cards">
                      {msg.toolCalls.map((tc) => (
                        <ToolCallCard key={tc.id} t={t} tc={tc} />
                      ))}
                    </div>
                  ) : null}

                  {cleanMd ? (
                    <SafeMarkdown markdown={cleanMd} />
                  ) : isStreaming && isLast ? (
                    <div className="shimmer-text" style={{ fontSize: 13.5 }}>{t.generating}</div>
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
                              {art.kind.toUpperCase()} · v{art.version} · {t.artifactOpenHint}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {msg.ragCitations && msg.ragCitations.length > 0 ? (
                    <RagCitationsBlock t={t} citations={msg.ragCitations} />
                  ) : null}

                  {msg.content && !(isStreaming && isLast) ? (
                    <div className="msg-actions">
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => void copyMessage(msg)}
                      >
                        {copiedId === msg.id ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
                        {copiedId === msg.id ? t.copied : t.copy}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => onForkFromMessage(msg.id)}
                        title={t.forkFromHereHint}
                      >
                        <GitBranch size={13} />
                        {t.forkFromHere}
                      </button>
                      {msg.metrics ? (
                        <span className="telemetry-inline-pill">
                          {formatMessageTelemetry(msg.metrics)}
                        </span>
                      ) : null}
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
