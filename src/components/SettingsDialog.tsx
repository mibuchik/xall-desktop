import { Globe, Palette, Plug, Plus, RefreshCw, Server, Terminal, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { UiStrings } from "../lib/i18n";
import type {
  AppLanguage,
  AppSettings,
  AppTheme,
  EffortLevel,
  McpServerConfig,
  McpServerStatus,
} from "../lib/types";
import { buildEffortSelectOptions, buildModelSelectOptions } from "./Composer";
import { SelectMenu } from "./SelectMenu";

const THEME_SWATCHES: Array<{ id: AppTheme; bg: string; dot: string }> = [
  { id: "warm-charcoal", bg: "#1f1e1c", dot: "#6db5be" },
  { id: "linear-graphite", bg: "#121315", dot: "#6db5be" },
  { id: "warm-paper", bg: "#f5f3ee", dot: "#2c7a84" },
  { id: "system", bg: "linear-gradient(135deg, #1f1e1c 50%, #f5f3ee 50%)", dot: "#6db5be" },
];

const LANGUAGES: Array<{ id: AppLanguage; label: string; sub: string }> = [
  { id: "ru", label: "Русский", sub: "Интерфейс на русском языке" },
  { id: "en", label: "English", sub: "English interface" },
];

interface SettingsDialogProps {
  t: UiStrings;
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
  t,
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

  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [keyPath, setKeyPath] = useState(settings.keyPath);
  const [defaultModel, setDefaultModel] = useState(settings.defaultModel);
  const [defaultEffort, setDefaultEffort] = useState<EffortLevel>(settings.defaultEffort);
  const [skillsRegistryRepo, setSkillsRegistryRepo] = useState(
    settings.skillsRegistryRepo || "mibuchik/xall-skills",
  );

  const [srvName, setSrvName] = useState("");
  const [srvCommand, setSrvCommand] = useState("");
  const [srvArgs, setSrvArgs] = useState("");
  const [busyMcp, setBusyMcp] = useState(false);

  const modelOptions = buildModelSelectOptions(t);
  const effortOptions = buildEffortSelectOptions(t);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    setApiUrl(settings.apiUrl);
    setKeyPath(settings.keyPath);
    setDefaultModel(settings.defaultModel);
    setDefaultEffort(settings.defaultEffort);
    setSkillsRegistryRepo(settings.skillsRegistryRepo || "mibuchik/xall-skills");
  }, [settings]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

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
    await onSaveSettings({
      apiUrl: apiUrl.trim(),
      keyPath: keyPath.trim(),
      defaultModel,
      defaultEffort,
      skillsRegistryRepo: skillsRegistryRepo.trim() || "mibuchik/xall-skills",
    });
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
    <dialog
      ref={dialogRef}
      className="xall-dialog"
      closedby="any"
      aria-labelledby="xall-settings-title"
    >
      <div className="dialog-head">
        <h2 id="xall-settings-title">{t.settingsTitle}</h2>
        <form method="dialog">
          <button
            type="submit"
            value="close"
            className="btn-ghost"
            aria-label={t.closeBtn}
            autoFocus
          >
            <X size={16} />
          </button>
        </form>
      </div>

      <div className="dialog-tabs" role="tablist" aria-label={t.settingsTitle}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "appearance"}
          className={`btn-ghost ${tab === "appearance" ? "toggle-pill active" : ""}`}
          onClick={() => setTab("appearance")}
        >
          <Palette size={13} />
          {t.tabAppearance}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "api"}
          className={`btn-ghost ${tab === "api" ? "toggle-pill active" : ""}`}
          onClick={() => setTab("api")}
        >
          <Server size={13} />
          {t.tabApi}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "mcp"}
          className={`btn-ghost ${tab === "mcp" ? "toggle-pill active" : ""}`}
          onClick={() => setTab("mcp")}
        >
          <Plug size={13} />
          {t.tabMcp} ({mcpServers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "quick"}
          className={`btn-ghost ${tab === "quick" ? "toggle-pill active" : ""}`}
          onClick={() => setTab("quick")}
        >
          <Terminal size={13} />
          {t.tabQuick}
        </button>
      </div>

      <div className="dialog-body scroller">
        <div key={tab} className="dialog-tab-stage">
        {tab === "appearance" ? (
          <>
            <div className="field-group">
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Globe size={14} color="var(--accent)" />
                <span className="field-label">{t.languageHeading}</span>
              </div>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t.languageHint}</span>
              <div className="lang-row">
                {LANGUAGES.map((lng) => (
                  <button
                    key={lng.id}
                    type="button"
                    className={`theme-card ${settings.language === lng.id ? "active" : ""}`}
                    onClick={() => void onSaveSettings({ language: lng.id })}
                  >
                    <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <strong style={{ fontSize: 13.5, fontWeight: 560 }}>{lng.label}</strong>
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{lng.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <span className="field-label">{t.themeHeading}</span>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t.themeHint}</span>
              <div className="theme-grid">
                {THEME_SWATCHES.map((swatch) => {
                  const info = t.themes[swatch.id];
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      className={`theme-card ${settings.theme === swatch.id ? "active" : ""}`}
                      onClick={() => void onSaveSettings({ theme: swatch.id })}
                    >
                      <span className="theme-swatch" style={{ background: swatch.bg }}>
                        <span className="theme-swatch-dot" style={{ background: swatch.dot }} />
                      </span>
                      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <strong style={{ fontSize: 13.5, fontWeight: 560 }}>{info.name}</strong>
                        <span style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.35 }}>
                          {info.desc}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : null}

        {tab === "api" ? (
          <>
            <div className="field-group">
              <label className="field-label" htmlFor="cfg-api-url">
                {t.apiUrlLabel}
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
                {t.apiKeyPathLabel}
              </label>
              <input
                id="cfg-key-path"
                className="field-input"
                style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}
                value={keyPath}
                onChange={(e) => setKeyPath(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="cfg-skills-repo">
                {t.storeRegistryRepoLabel}
              </label>
              <input
                id="cfg-skills-repo"
                className="field-input"
                style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}
                value={skillsRegistryRepo}
                onChange={(e) => setSkillsRegistryRepo(e.target.value)}
                placeholder="mibuchik/xall-skills"
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="field-group">
                <span className="field-label">{t.defaultModelLabel}</span>
                <SelectMenu
                  value={defaultModel}
                  options={modelOptions}
                  onChange={setDefaultModel}
                  ariaLabel={t.defaultModelLabel}
                  variant="field"
                  placement="down"
                />
              </div>
              <div className="field-group">
                <span className="field-label">{t.defaultEffortLabel}</span>
                <SelectMenu
                  value={defaultEffort}
                  options={effortOptions}
                  onChange={setDefaultEffort}
                  ariaLabel={t.defaultEffortLabel}
                  variant="field"
                  placement="down"
                />
              </div>
            </div>
          </>
        ) : null}

        {tab === "mcp" ? (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <span style={{ fontSize: 12, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                {t.mcpConfigPrefix} {mcpConfigPath}
              </span>
              <button
                type="button"
                className="btn-secondary"
                disabled={busyMcp}
                onClick={() => void onReloadMcp()}
              >
                <RefreshCw size={13} />
                {t.reloadAll}
              </button>
            </div>

            {mcpServers.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>{t.noMcpServers}</div>
            ) : (
              mcpServers.map((srv) => (
                <div key={srv.name} className="mcp-row">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className={`health-dot ${srv.connected ? "ok" : srv.disabled ? "warn" : "err"}`} />
                      <strong>{srv.name}</strong>
                      <span className="chip">{t.mcpToolsCount(srv.tools.length)}</span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "4px 10px", fontSize: 12 }}
                        disabled={busyMcp}
                        onClick={() => void handleToggleMcp(srv)}
                      >
                        {srv.disabled ? t.enable : t.disable}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ color: "var(--danger)" }}
                        disabled={busyMcp}
                        onClick={() => void onRemoveMcpServer(srv.name)}
                        aria-label={t.removeItem(srv.name)}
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

            <div className="mcp-row" style={{ borderStyle: "dashed" }}>
              <div style={{ fontWeight: 560, fontSize: 13 }}>{t.addMcpTitle}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <input
                  className="field-input"
                  placeholder={t.mcpNamePlaceholder}
                  value={srvName}
                  onChange={(e) => setSrvName(e.target.value)}
                />
                <input
                  className="field-input"
                  placeholder={t.mcpCmdPlaceholder}
                  value={srvCommand}
                  onChange={(e) => setSrvCommand(e.target.value)}
                />
              </div>
              <input
                className="field-input"
                placeholder={t.mcpArgsPlaceholder}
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
                  {t.addAndConnect}
                </button>
              </div>
            </div>
          </>
        ) : null}

        {tab === "quick" ? (
          <>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13 }}>
              {t.quickEntryIntro}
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
              {t.quickEntryHint}
            </p>
          </>
        ) : null}
        </div>
      </div>

      <div className="dialog-foot">
        <form method="dialog" style={{ display: "inline" }}>
          <button type="submit" value="cancel" className="btn-secondary">
            {t.closeBtn}
          </button>
        </form>
        {tab === "api" ? (
          <button type="button" className="btn-primary" onClick={() => void handleSaveApi()}>
            {t.saveApiSettings}
          </button>
        ) : null}
      </div>
    </dialog>
  );
}
