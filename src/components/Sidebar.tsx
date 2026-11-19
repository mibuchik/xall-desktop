import {
  FolderKanban,
  MessageSquare,
  RefreshCw,
  Search,
  Settings,
  SquarePen,
  Terminal,
  Trash2,
} from "lucide-react";
import type { ApiHealth, ChatThread, NavTab, Project } from "../lib/types";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  threads: ChatThread[];
  activeThreadId: string | null;
  projects: Project[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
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
  activeTab,
  onSelectTab,
  threads,
  activeThreadId,
  projects,
  searchQuery,
  onSearchChange,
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
    ? threads.filter((t) => t.title.toLowerCase().includes(query))
    : threads;

  const dotClass = !health
    ? "warn"
    : health.gatewayReachable && health.upstreamReachable
      ? "ok"
      : health.gatewayReachable
        ? "warn"
        : "err";

  const statusText = !health
    ? "Checking XaLL API..."
    : health.gatewayReachable && health.upstreamReachable
      ? "XaLL API · Online"
      : health.gatewayReachable
        ? "Gateway up · GPU busy"
        : "XaLL API offline";

  return (
    <aside className="sidebar" aria-label="Workspace navigation">
      <button type="button" className="new-chat-btn" onClick={onNewChat}>
        <span className="new-chat-icon">
          <SquarePen size={14} strokeWidth={2} />
        </span>
        <span>New chat</span>
      </button>

      <div className="nav-tabs" role="tablist" aria-label="Workspace sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "chat"}
          className={`nav-tab ${activeTab === "chat" ? "active" : ""}`}
          onClick={() => onSelectTab("chat")}
        >
          <MessageSquare size={14} />
          Chat
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "projects"}
          className={`nav-tab ${activeTab === "projects" ? "active" : ""}`}
          onClick={() => onSelectTab("projects")}
        >
          <FolderKanban size={14} />
          Projects
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "code"}
          className={`nav-tab ${activeTab === "code" ? "active" : ""}`}
          onClick={() => onSelectTab("code")}
        >
          <Terminal size={14} />
          Code
        </button>
      </div>

      <div className="sidebar-search">
        <Search size={14} />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter chats..."
          aria-label="Filter chats"
        />
      </div>

      <div className="sidebar-section-label">Recent chats</div>

      <div className="thread-list scroller">
        {visibleThreads.length === 0 ? (
          <div style={{ padding: "12px 8px", fontSize: 12, color: "var(--text-muted)" }}>
            No matching conversations.
          </div>
        ) : (
          visibleThreads.map((t) => {
            const projName = t.projectId ? projectMap.get(t.projectId) : null;
            return (
              <div
                key={t.id}
                className={`thread-item ${t.id === activeThreadId && activeTab === "chat" ? "active" : ""}`}
              >
                <button
                  type="button"
                  className="thread-item-main"
                  style={{ border: 0, background: "transparent", textAlign: "left", padding: 0 }}
                  onClick={() => {
                    onSelectTab("chat");
                    onSelectThread(t.id);
                  }}
                >
                  <span className="thread-title">{t.title}</span>
                  <span className="thread-meta">
                    <span>{shortModelLabel(t.model)}</span>
                    <span>·</span>
                    <span>{t.effort.replace("_", " ")}</span>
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
                  aria-label={`Delete ${t.title}`}
                  title="Delete chat"
                  onClick={() => onDeleteThread(t.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="sidebar-footer">
        <div className="health-pill" title={health?.error || "Local XaLL API Gateway"}>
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
            aria-label="Refresh XaLL API status"
            title="Refresh status"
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
            Settings &amp; MCP
          </span>
          <span className="chip" style={{ padding: "1px 7px", fontSize: 11 }}>
            {mcpCount} MCP
          </span>
        </button>
      </div>
    </aside>
  );
}
