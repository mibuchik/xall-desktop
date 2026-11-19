import {
  FolderKanban,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Store,
  Terminal,
  Trash2,
} from "lucide-react";
import type { UiStrings } from "../lib/i18n";
import type { ApiHealth, ChatThread, NavTab, Project } from "../lib/types";

interface SidebarProps {
  t: UiStrings;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  threads: ChatThread[];
  activeThreadId: string | null;
  projects: Project[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  canCreateNewChat: boolean;
  onNewChat: () => void;
  onSelectThread: (id: string) => void;
  onDeleteThread: (id: string) => void;
  health: ApiHealth | null;
  onRefreshHealth: () => void;
  onOpenSettings: () => void;
  mcpCount: number;
}

function shortModelLabel(model: string): string {
  if (model.includes("ion")) return "IoN";
  if (model.includes("auto")) return "Auto";
  return "LeM";
}

export function Sidebar({
  t,
  activeTab,
  onSelectTab,
  threads,
  activeThreadId,
  projects,
  searchQuery,
  onSearchChange,
  canCreateNewChat,
  onNewChat,
  onSelectThread,
  onDeleteThread,
  health,
  onRefreshHealth,
  onOpenSettings,
  mcpCount,
}: SidebarProps) {
  const projectMap = new Map(projects.map((p) => [p.id, p.name]));
  const query = searchQuery.trim().toLowerCase();
  const visibleThreads = query
    ? threads.filter((item) => {
        const displayTitle = item.title === "New chat" ? t.newChat : item.title;
        return displayTitle.toLowerCase().includes(query);
      })
    : threads;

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
        onClick={onNewChat}
        disabled={!canCreateNewChat}
        title={canCreateNewChat ? `${t.newChat} (Ctrl+N)` : t.alreadyInNewChat}
      >
        <span className="new-chat-btn-left">
          <span className="new-chat-icon">
            <Plus size={15} strokeWidth={2.4} />
          </span>
          <span>{t.newChat}</span>
        </span>
        <kbd className="kbd-hint">Ctrl+N</kbd>
      </button>

      <div className="nav-tabs" role="tablist" aria-label={t.workspaceNav}>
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
          placeholder={t.filterChats}
          aria-label={t.filterChats}
        />
      </div>

      <div className="sidebar-section-row">
        <span className="sidebar-section-label">{t.recentChats}</span>
        <button
          type="button"
          className="btn-ghost sidebar-mini-add"
          onClick={onNewChat}
          disabled={!canCreateNewChat}
          title={canCreateNewChat ? `${t.newChat} (Ctrl+N)` : t.alreadyInNewChat}
          aria-label={t.newChat}
        >
          <Plus size={13} />
        </button>
      </div>

      <div className="thread-list scroller">
        {visibleThreads.length === 0 ? (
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
                    <span>{shortModelLabel(item.model)}</span>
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
