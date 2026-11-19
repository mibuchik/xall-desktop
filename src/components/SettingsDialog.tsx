import { Palette, Plug, Plus, RefreshCw, Server, Terminal, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AppSettings, AppTheme, EffortLevel, McpServerConfig, McpServerStatus } from "../lib/types";
import { EFFORT_OPTIONS, MODEL_OPTIONS } from "./Composer";

const THEME_PRESETS: Array<{
  id: AppTheme;
  name: string;
  desc: string;
  bg: string;
  dot: string;
}> = [
  {
    id: "warm-charcoal",
    name: "Warm Charcoal",
    desc: "Claude-inspired warm dark charcoal & muted mineral teal",
    bg: "#1f1e1c",
    dot: "#6db5be",
  },
  {
    id: "linear-graphite",
    name: "Linear Graphite",
    desc: "Pure neutral graphite with whisper-thin hairlines",
    bg: "#121315",
    dot: "#6db5be",
  },
  {
    id: "warm-paper",
    name: "Warm Paper (Light)",
    desc: "Soft alabaster daylight canvas & warm ink",
    bg: "#f5f3ee",
    dot: "#2c7a84",
  },
  {
    id: "system",
    name: "System",
    desc: "Automatically follows OS light or dark preference",
    bg: "linear-gradient(135deg, #1f1e1c 50%, #f5f3ee 50%)",
    dot: "#6db5be",
  },
];

interface SettingsDialogProps {
  open: boolean;
  initialTab?: "appearance" | "api" | "mcp" | "quick";
  settings: AppSettings;
  mcpConfigPath: string;
  mcpServers: McpServerStatus[];
  onClose: () => void;
  onSaveSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onSaveMcpServer: (name: string, cfg: McpServerConfig) => Promise<void>;
  onRemoveMcpServer: (name: string) => Promise<void>;
  onReloadMcp: () => Promise<void>;
}

export function SettingsDialog({
  open,
  initialTab = "appearance",
  settings,
  mcpConfigPath,
  mcpServers,
  onClose,
  onSaveSettings,
  onSaveMcpServer,
  onRemoveMcpServer,
  onReloadMcp,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [tab, setTab] = useState<"appearance" | "api" | "mcp" | "quick">(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [keyPath, setKeyPath] = useState(settings.keyPath);
  const [defaultModel, setDefaultModel] = useState(settings.defaultModel);
  const [defaultEffort, setDefaultEffort] = useState<EffortLevel>(settings.defaultEffort);

  const [srvName, setSrvName] = useState("");
  const [srvCommand, setSrvCommand] = useState("");
  const [srvArgs, setSrvArgs] = useState("");
  const [busyMcp, setBusyMcp] = useState(false);

  useEffect(() => {
    setApiUrl(settings.apiUrl);
    setKeyPath(settings.keyPath);
    setDefaultModel(settings.defaultModel);
    setDefaultEffort(settings.defaultEffort);
  }, [settings]);

  // Synchronize React open prop with native dialog.showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Hook into native close event, reset returnValue, and install coordinate-based light-dismiss fallback
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      // MANDATORY (modern-web-guidance: dialog): reset returnValue to avoid stale value leaks
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleClose);

    // MANDATORY fallback (modern-web-guidance: light-dismiss-a-dialog) for engines without closedBy
    let cleanupFallback: (() => void) | undefined;
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) dialog.close();
      };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      cleanupFallback = () => {
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      cleanupFallback?.();
    };
  }, [onClose]);

  const handleSaveApi = async () => {
    await onSaveSettings({ apiUrl: apiUrl.trim(), keyPath: keyPath.trim(), defaultModel, defaultEffort });
    dialogRef.current?.close("saved");
  };

  const handleAddMcp = async () => {
    if (!srvName.trim() || !srvCommand.trim()) return;
    setBusyMcp(true);
    try {
      const args = srvArgs
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      await onSaveMcpServer(srvName.trim(), { command: srvCommand.trim(), args, disabled: false });
      setSrvName("");
      setSrvCommand("");
      setSrvArgs("");
    } finally {
      setBusyMcp(false);
    }
  };

  const handleToggleMcp = async (srv: McpServerStatus) => {
    setBusyMcp(true);
    try {
      await onSaveMcpServer(srv.name, {
        command: srv.command,
        args: srv.args,
        disabled: !srv.disabled,
      });
    } finally {
      setBusyMcp(false);
    }
  };

  return (
    /* MANDATORY (modern-web-guidance: dialog + light-dismiss-a-dialog): native <dialog closedby="any">, no role="dialog" or aria-modal */
    <dialog
      ref={dialogRef}
      className="xall-dialog"
      closedby="any"
      aria-labelledby="xall-settings-title"
    >
      <div className="dialog-head">
        <h2 id="xall-settings-title">XaLL Desktop Settings</h2>
        <form method="dialog">
          <button
            type="submit"
            value="close"
            className="btn-ghost"
            aria-label="Close settings"
            autoFocus
          >
            <X size={16} />
          </button>
        </form>
      </div>

      <div className="dialog-tabs" role="tablist" aria-label="Settings categories">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "appearance"}
          className={`btn-ghost ${tab === "appearance" ? "toggle-pill active" : ""}`}
          onClick={() => setTab("appearance")}
        >
          <Palette size={13} />
          Appearance
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "api"}
          className={`btn-ghost ${tab === "api" ? "toggle-pill active" : ""}`}
          onClick={() => setTab("api")}
        >
          <Server size={13} />
          XaLL API
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "mcp"}
          className={`btn-ghost ${tab === "mcp" ? "toggle-pill active" : ""}`}
          onClick={() => setTab("mcp")}
        >
          <Plug size={13} />
          Local MCP ({mcpServers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "quick"}
          className={`btn-ghost ${tab === "quick" ? "toggle-pill active" : ""}`}
          onClick={() => setTab("quick")}
        >
          <Terminal size={13} />
          Quick Entry (Niri)
        </button>
      </div>

      <div className="dialog-body scroller">
        {tab === "appearance" ? (
          <>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13 }}>
              Choose a surface palette tuned for long reading sessions without glare or halation.
            </p>
            <div className="theme-grid">
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`theme-card ${settings.theme === preset.id ? "active" : ""}`}
                  onClick={() => void onSaveSettings({ theme: preset.id })}
                >
                  <span className="theme-swatch" style={{ background: preset.bg }}>
                    <span className="theme-swatch-dot" style={{ background: preset.dot }} />
                  </span>
                  <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <strong style={{ fontSize: 13.5, fontWeight: 560 }}>{preset.name}</strong>
                    <span style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.35 }}>
                      {preset.desc}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : null}

        {tab === "api" ? (
          <>
            <div className="field-group">
              <label className="field-label" htmlFor="cfg-api-url">
                XaLL API Gateway URL
              </label>
              <input
                id="cfg-api-url"
                className="field-input"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="cfg-key-path">
                Local API Key File (read in Electron main process only)
              </label>
              <input
                id="cfg-key-path"
                className="field-input"
                style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}
                value={keyPath}
                onChange={(e) => setKeyPath(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="field-group">
                <label className="field-label" htmlFor="cfg-model">
                  Default Model
                </label>
                <select
                  id="cfg-model"
                  className="field-input"
                  value={defaultModel}
                  onChange={(e) => setDefaultModel(e.target.value)}
                >
                  {MODEL_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="cfg-effort">
                  Default Effort
                </label>
                <select
                  id="cfg-effort"
                  className="field-input"
                  value={defaultEffort}
                  onChange={(e) => setDefaultEffort(e.target.value as EffortLevel)}
                >
                  {EFFORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </>
        ) : null}

        {tab === "mcp" ? (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <span style={{ fontSize: 12, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                Config: {mcpConfigPath}
              </span>
              <button
                type="button"
                className="btn-secondary"
                disabled={busyMcp}
                onClick={() => void onReloadMcp()}
              >
                <RefreshCw size={13} />
                Reload all
              </button>
            </div>

            {mcpServers.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                No local stdio MCP servers registered yet. Add one below (same schema as
                claude_desktop_config.json).
              </div>
            ) : (
              mcpServers.map((srv) => (
                <div key={srv.name} className="mcp-row">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className={`health-dot ${srv.connected ? "ok" : srv.disabled ? "warn" : "err"}`} />
                      <strong>{srv.name}</strong>
                      <span className="chip">{srv.tools.length} tools</span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "4px 10px", fontSize: 12 }}
                        disabled={busyMcp}
                        onClick={() => void handleToggleMcp(srv)}
                      >
                        {srv.disabled ? "Enable" : "Disable"}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ color: "var(--danger)" }}
                        disabled={busyMcp}
                        onClick={() => void onRemoveMcpServer(srv.name)}
                        aria-label={`Remove MCP server ${srv.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-muted)" }}>
                    {srv.command} {srv.args.join(" ")}
                  </div>
                  {srv.error ? (
                    <div style={{ fontSize: 12, color: "var(--danger)" }}>{srv.error}</div>
                  ) : null}
                  {srv.tools.length > 0 ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                      {srv.tools.map((t) => (
                        <span key={t.fullName} className="chip accent" title={t.description}>
                          {t.name}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))
            )}

            <div className="mcp-row" style={{ borderStyle: "dashed" }}>
              <div style={{ fontWeight: 600, fontSize: 13 }}>Add local stdio MCP server</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <input
                  className="field-input"
                  placeholder="Name (e.g. filesystem)"
                  value={srvName}
                  onChange={(e) => setSrvName(e.target.value)}
                />
                <input
                  className="field-input"
                  placeholder="Command (e.g. npx or python3)"
                  value={srvCommand}
                  onChange={(e) => setSrvCommand(e.target.value)}
                />
              </div>
              <input
                className="field-input"
                placeholder="Arguments separated by spaces (e.g. -y @modelcontextprotocol/server-filesystem ~/projects)"
                value={srvArgs}
                onChange={(e) => setSrvArgs(e.target.value)}
              />
              <div>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busyMcp || !srvName.trim() || !srvCommand.trim()}
                  onClick={() => void handleAddMcp()}
                >
                  <Plus size={14} />
                  Add &amp; connect
                </button>
              </div>
            </div>
          </>
        ) : null}

        {tab === "quick" ? (
          <>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13 }}>
              Wayland compositors restrict global key grabbing by apps. Bind a native Niri shortcut to
              summon the floating Quick Entry spotlight bar instantaneously:
            </p>
            <pre
              className="code-viewer"
              style={{ borderRadius: "var(--radius-md)", border: "1px solid var(--border-subtle)" }}
            >
              <code>{`// ~/.config/niri/config.kdl
binds {
    Alt+Space { spawn "xall-desktop" "--quick"; }
}`}</code>
            </pre>
            <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 12.5 }}>
              Press Enter inside Quick Entry to promote your prompt straight into a new streaming XaLL chat,
              or Esc to hide it.
            </p>
          </>
        ) : null}
      </div>

      <div className="dialog-foot">
        <form method="dialog" style={{ display: "inline" }}>
          <button type="submit" value="cancel" className="btn-secondary">
            Close
          </button>
        </form>
        {tab === "api" ? (
          <button type="button" className="btn-primary" onClick={() => void handleSaveApi()}>
            Save API settings
          </button>
        ) : null}
      </div>
    </dialog>
  );
}
