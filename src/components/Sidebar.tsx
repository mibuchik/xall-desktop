import {
  Columns2,
  Cpu,
  FolderKanban,
  HardDrive,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Terminal,
  Trash2,
} from "lucide-react";
import { formatShortModelBadge } from "../lib/externalProviders";
import type { UiStrings } from "../lib/i18n";
import type {
  ApiHealth,
  ChatThread,
  CodeSession,
  ExternalApiProvider,
  HardwareSnapshot,
  NavTab,
  NetworkAuditSnapshot,
  Project,
} from "../lib/types";

interface SidebarProps {
  t: UiStrings;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  threads: ChatThread[];
  activeThreadId: string | null;
  codeSessions: CodeSession[];
  activeCodeSessionId: string | null;
  projects: Project[];
  externalProviders?: ExternalApiProvider[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  canCreateNewChat: boolean;
  canCreateNewCodeChat: boolean;
  onNewChat: () => void;
  onNewCodeChat: () => void;
  onSelectThread: (id: string) => void;
  onDeleteThread: (id: string) => void;
  onSelectCodeSession: (id: string) => void;
  onDeleteCodeSession: (id: string) => void;
  health: ApiHealth | null;
  hardware: HardwareSnapshot | null;
  audit: NetworkAuditSnapshot | null;
  onRefreshHealth: () => void;
  onOpenSettings: () => void;
  mcpCount: number;
}

function shortFolderLabel(dir: string): string {
  const clean = dir.replace(/\/+$/, "");
  if (!clean) return "";
  const parts = clean.split("/");
  return parts[parts.length - 1] || clean;
}

export function Sidebar({
  t,
  activeTab,
  onSelectTab,
  threads,
  activeThreadId,
  codeSessions,
  activeCodeSessionId,
  projects,
  externalProviders = [],
  searchQuery,
  onSearchChange,
  canCreateNewChat,
  canCreateNewCodeChat,
  onNewChat,
  onNewCodeChat,
  onSelectThread,
  onDeleteThread,
  onSelectCodeSession,
  onDeleteCodeSession,
  health,
  hardware,
  audit,
  onRefreshHealth,
  onOpenSettings,
  mcpCount,
}: SidebarProps) {
  const isCodeMode = activeTab === "code";
  const projectMap = new Map(projects.map((p) => [p.id, p.name]));
  const query = searchQuery.trim().toLowerCase();
  const visibleThreads = query
    ? threads.filter((item) => {
        const displayTitle = item.title === "New chat" ? t.newChat : item.title;
        return displayTitle.toLowerCase().includes(query);
      })
    : threads;
  const visibleCodeSessions = query
    ? codeSessions.filter((item) => {
        const displayTitle = item.title === "New code chat" ? t.newCodeChat : item.title;
        const folder = shortFolderLabel(item.workspaceDir);
        return (
          displayTitle.toLowerCase().includes(query) || folder.toLowerCase().includes(query)
        );
      })
    : codeSessions;

  const canCreate = isCodeMode ? canCreateNewCodeChat : canCreateNewChat;
  const primaryNewLabel = isCodeMode ? t.newCodeChat : t.newChat;
  const primaryAlreadyHint = isCodeMode ? t.alreadyInNewCodeChat : t.alreadyInNewChat;
  const handlePrimaryNew = isCodeMode ? onNewCodeChat : onNewChat;

  const dotClass = !health
    ? "warn"
    : health.gatewayReachable && health.upstreamReachable
      ? "ok"
      : health.gatewayReachable
        ? "warn"
        : "err";

  const statusText = !health
    ? t.checkingApi
    : health.gatewayReachable && health.upstreamReachable
      ? t.apiOnline
      : health.gatewayReachable
        ? t.apiGatewayBusy
        : t.apiOffline;

  return (
    <aside className="sidebar" aria-label={t.workspaceNav}>
      <button
        type="button"
        className="new-chat-btn"
        onClick={handlePrimaryNew}
        disabled={!canCreate}
        title={canCreate ? `${primaryNewLabel} (Ctrl+N)` : primaryAlreadyHint}
      >
        <span className="new-chat-btn-left">
          <span className="new-chat-icon">
            <Plus size={15} strokeWidth={2.4} />
          </span>
          <span>{primaryNewLabel}</span>
        </span>
        <kbd className="kbd-hint">Ctrl+N</kbd>
      </button>

      <div className="nav-tabs nav-tabs-six" role="tablist" aria-label={t.workspaceNav}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "chat"}
          className={`nav-tab ${activeTab === "chat" ? "active" : ""}`}
          onClick={() => onSelectTab("chat")}
        >
          <MessageSquare size={14} />
          {t.tabChat}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "compare"}
          className={`nav-tab ${activeTab === "compare" ? "active" : ""}`}
          onClick={() => onSelectTab("compare")}
        >
          <Columns2 size={14} />
          {t.tabCompare}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "projects"}
          className={`nav-tab ${activeTab === "projects" ? "active" : ""}`}
          onClick={() => onSelectTab("projects")}
        >
          <FolderKanban size={14} />
          {t.tabProjects}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "models"}
          className={`nav-tab ${activeTab === "models" ? "active" : ""}`}
          onClick={() => onSelectTab("models")}
        >
          <HardDrive size={14} />
          {t.tabModels}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "code"}
          className={`nav-tab ${activeTab === "code" ? "active" : ""}`}
          onClick={() => onSelectTab("code")}
        >
          <Terminal size={14} />
          {t.tabCode}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "store"}
          className={`nav-tab ${activeTab === "store" ? "active" : ""}`}
          onClick={() => onSelectTab("store")}
        >
          <Store size={14} />
          {t.tabStore}
        </button>
      </div>

      <div className="sidebar-search">
        <Search size={14} />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={isCodeMode ? t.filterCodeChats : t.filterChats}
          aria-label={isCodeMode ? t.filterCodeChats : t.filterChats}
        />
      </div>

      <div className="sidebar-section-row">
        <span className="sidebar-section-label">
          {isCodeMode ? t.recentCodeChats : t.recentChats}
        </span>
        <button
          type="button"
          className="btn-ghost sidebar-mini-add"
          onClick={handlePrimaryNew}
          disabled={!canCreate}
          title={canCreate ? `${primaryNewLabel} (Ctrl+N)` : primaryAlreadyHint}
          aria-label={primaryNewLabel}
        >
          <Plus size={13} />
        </button>
      </div>

      <div className="thread-list scroller">
        {isCodeMode ? (
          visibleCodeSessions.length === 0 ? (
            <div style={{ padding: "12px 8px", fontSize: 12, color: "var(--text-muted)" }}>
              {t.noMatchingCodeChats}
            </div>
          ) : (
            visibleCodeSessions.map((item) => {
              const folder = shortFolderLabel(item.workspaceDir);
              const displayTitle = item.title === "New code chat" ? t.newCodeChat : item.title;
              const isRunning = item.runs.some((r) => r.status === "running");
              return (
                <div
                  key={item.id}
                  className={`thread-item ${item.id === activeCodeSessionId ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="thread-item-main"
                    style={{ border: 0, background: "transparent", textAlign: "left", padding: 0 }}
                    onClick={() => {
                      onSelectTab("code");
                      onSelectCodeSession(item.id);
                    }}
                  >
                    <span className="thread-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {isRunning ? <span className="health-dot warn pulse-dot" /> : null}
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{displayTitle}</span>
                    </span>
                    <span className="thread-meta">
                      <span>{formatShortModelBadge(item.modelSpec, externalProviders)}</span>
                      <span>·</span>
                      <span>{t.effortLabels[item.effort] || item.effort.replace("_", " ")}</span>
                      {folder ? (
                        <>
                          <span>·</span>
                          <span style={{ color: "var(--accent)" }}>{folder}</span>
                        </>
                      ) : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="thread-delete"
                    aria-label={`${t.deleteCodeChat}: ${displayTitle}`}
                    title={t.deleteCodeChat}
                    onClick={() => onDeleteCodeSession(item.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })
          )
        ) : visibleThreads.length === 0 ? (
          <div style={{ padding: "12px 8px", fontSize: 12, color: "var(--text-muted)" }}>
            {t.noMatchingChats}
          </div>
        ) : (
          visibleThreads.map((item) => {
            const projName = item.projectId ? projectMap.get(item.projectId) : null;
            const displayTitle = item.title === "New chat" ? t.newChat : item.title;
            return (
              <div
                key={item.id}
                className={`thread-item ${item.id === activeThreadId && activeTab === "chat" ? "active" : ""}`}
              >
                <button
                  type="button"
                  className="thread-item-main"
                  style={{ border: 0, background: "transparent", textAlign: "left", padding: 0 }}
                  onClick={() => {
                    onSelectTab("chat");
                    onSelectThread(item.id);
                  }}
                >
                  <span className="thread-title">{displayTitle}</span>
                  <span className="thread-meta">
                    <span>{formatShortModelBadge(item.model, externalProviders)}</span>
                    <span>·</span>
                    <span>{t.effortLabels[item.effort] || item.effort.replace("_", " ")}</span>
                    {projName ? (
                      <>
                        <span>·</span>
                        <span style={{ color: "var(--accent)" }}>{projName}</span>
                      </>
                    ) : null}
                  </span>
                </button>
                <button
                  type="button"
                  className="thread-delete"
                  aria-label={`${t.deleteChat}: ${displayTitle}`}
                  title={t.deleteChat}
                  onClick={() => onDeleteThread(item.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-telemetry-pill"
          onClick={() => onSelectTab("models")}
          title={t.modelsSubtitle}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <Cpu size={13} color="var(--accent)" />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {hardware?.gpus?.[0]
                ? `VRAM ${(hardware.gpus[0].usedMb / 1024).toFixed(1)}/${(hardware.gpus[0].totalMb / 1024).toFixed(0)}G`
                : hardware
                  ? `RAM ${hardware.ramUsedGb}/${hardware.ramTotalGb}G`
                  : "GPU/RAM"}
            </span>
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              color: !audit || audit.cloudRequests === 0 ? "var(--ok)" : "var(--warn)",
              flexShrink: 0,
            }}
          >
            <ShieldCheck size={12} />
            {!audit || audit.cloudRequests === 0 ? "0 cloud" : `${audit.cloudRequests} cloud`}
          </span>
        </button>

        <div className="health-pill" title={health?.error || "XaLL API"}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <span className={`health-dot ${dotClass}`} />
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {statusText}
            </span>
          </div>
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: 4 }}
            onClick={onRefreshHealth}
            aria-label={t.refreshStatus}
            title={t.refreshStatus}
          >
            <RefreshCw size={13} />
          </button>
        </div>

        <button
          type="button"
          className="sidebar-settings-btn"
          onClick={onOpenSettings}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Settings size={14} />
            {t.settingsAndMcp}
          </span>
          <span className="chip" style={{ padding: "1px 7px", fontSize: 11 }}>
            {mcpCount} {t.mcpUnit}
          </span>
        </button>
      </div>
    </aside>
  );
}
