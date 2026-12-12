import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Palette,
  Pencil,
  Plug,
  PlugZap,
  Plus,
  RefreshCw,
  Server,
  Terminal,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  EXTERNAL_PROVIDER_PRESETS,
  parseModelListText,
  protocolBadgeLabel,
  type ExternalProviderPreset,
} from "../lib/externalProviders";
import type { UiStrings } from "../lib/i18n";
import type {
  AppLanguage,
  AppSettings,
  AppTheme,
  EffortLevel,
  ExternalApiProtocol,
  ExternalApiProvider,
  ExternalApiProviderInput,
  ExternalApiTestInput,
  ExternalApiTestResult,
  McpServerConfig,
  McpServerStatus,
} from "../lib/types";
import { buildEffortSelectOptions, buildModelSelectOptions } from "./Composer";
import { SelectMenu, type SelectOption } from "./SelectMenu";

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
  onSaveExternalProvider: (input: ExternalApiProviderInput) => Promise<void>;
  onDeleteExternalProvider: (providerId: string) => Promise<void>;
  onTestExternalProvider: (input: ExternalApiTestInput) => Promise<ExternalApiTestResult>;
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
  onSaveExternalProvider,
  onDeleteExternalProvider,
  onTestExternalProvider,
  onSaveMcpServer,
  onRemoveMcpServer,
  onReloadMcp,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [tab, setTab] = useState<"appearance" | "api" | "mcp" | "quick">(initialTab);

  const [apiError, setApiError] = useState("");
  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [keyPath, setKeyPath] = useState(settings.keyPath);
  const [defaultModel, setDefaultModel] = useState(settings.defaultModel);
  const [defaultEffort, setDefaultEffort] = useState<EffortLevel>(settings.defaultEffort);
  const [skillsRegistryRepo, setSkillsRegistryRepo] = useState(
    settings.skillsRegistryRepo || "mibuchik/xall-skills",
  );

  // Third-party API provider form state
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [extName, setExtName] = useState("");
  const [extProtocol, setExtProtocol] = useState<ExternalApiProtocol>("openai-compatible");
  const [extBaseUrl, setExtBaseUrl] = useState("https://api.openai.com/v1");
  const [extApiKey, setExtApiKey] = useState("");
  const [clearStoredKey, setClearStoredKey] = useState(false);
  const [extShowKey, setExtShowKey] = useState(false);
  const [extKeyPlaceholder, setExtKeyPlaceholder] = useState("sk-...");
  const [extModelsText, setExtModelsText] = useState("");
  const [extBusy, setExtBusy] = useState(false);
  const [extTesting, setExtTesting] = useState(false);
  const [extTestResult, setExtTestResult] = useState<ExternalApiTestResult | null>(null);

  const [srvName, setSrvName] = useState("");
  const [srvCommand, setSrvCommand] = useState("");
  const [srvArgs, setSrvArgs] = useState("");
  const [busyMcp, setBusyMcp] = useState(false);

  const externalProviders = settings.externalProviders || [];
  const editingProvider = editingProviderId
    ? externalProviders.find((p) => p.id === editingProviderId) || null
    : null;

  const modelOptions = useMemo(
    () => buildModelSelectOptions(t, externalProviders),
    [t, externalProviders],
  );
  const effortOptions = useMemo(() => buildEffortSelectOptions(t), [t]);
  const protocolOptions = useMemo<Array<SelectOption<ExternalApiProtocol>>>(
    () => [
      {
        value: "openai-compatible",
        label: t.externalProtocolNames["openai-compatible"],
        description: t.externalProtocolDescs["openai-compatible"],
      },
      {
        value: "anthropic",
        label: t.externalProtocolNames.anthropic,
        description: t.externalProtocolDescs.anthropic,
      },
      {
        value: "gemini",
        label: t.externalProtocolNames.gemini,
        description: t.externalProtocolDescs.gemini,
      },
    ],
    [t],
  );
  const currentModelSet = useMemo(() => new Set(parseModelListText(extModelsText)), [extModelsText]);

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
    setApiError("");
    try {
      await onSaveSettings({
        apiUrl: apiUrl.trim(),
        keyPath: keyPath.trim(),
        defaultModel,
        defaultEffort,
        skillsRegistryRepo: skillsRegistryRepo.trim() || "mibuchik/xall-skills",
      });
      dialogRef.current?.close("saved");
    } catch (error) {
      setApiError(error instanceof Error ? error.message : String(error));
    }
  };

  const resetExternalForm = () => {
    setEditingProviderId(null);
    setExtName("");
    setExtProtocol("openai-compatible");
    setExtBaseUrl("https://api.openai.com/v1");
    setExtApiKey("");
    setClearStoredKey(false);
    setExtShowKey(false);
    setExtKeyPlaceholder("sk-...");
    setExtModelsText("");
    setExtTestResult(null);
  };

  const applyPreset = (preset: ExternalProviderPreset) => {
    setEditingProviderId(null);
    setExtName(preset.name);
    setExtProtocol(preset.protocol);
    setExtBaseUrl(preset.baseUrl);
    setExtKeyPlaceholder(preset.keyPlaceholder);
    setExtApiKey("");
    setClearStoredKey(false);
    setExtShowKey(false);
    setExtModelsText(preset.starterModels.join(", "));
    setExtTestResult(null);
  };

  const startEditProvider = (prov: ExternalApiProvider) => {
    setEditingProviderId(prov.id);
    setExtName(prov.name);
    setExtProtocol(prov.protocol);
    setExtBaseUrl(prov.baseUrl);
    setExtApiKey("");
    setClearStoredKey(false);
    setExtShowKey(false);
    setExtModelsText(prov.models.join(", "));
    setExtTestResult(null);
  };

  const toggleDiscoveredModel = (modelId: string) => {
    const list = parseModelListText(extModelsText);
    const next = list.includes(modelId) ? list.filter((m) => m !== modelId) : [...list, modelId];
    setExtModelsText(next.join(", "));
  };

  const handleTestExternal = async () => {
    if (!extBaseUrl.trim()) return;
    setExtTesting(true);
    setExtTestResult(null);
    try {
      const res = await onTestExternalProvider({
        id: editingProviderId || undefined,
        protocol: extProtocol,
        baseUrl: extBaseUrl.trim(),
        apiKey: extApiKey.trim() || undefined,
      });
      setExtTestResult(res);
      if (res.ok && res.models.length > 0 && parseModelListText(extModelsText).length === 0) {
        setExtModelsText(res.models.slice(0, 4).join(", "));
      }
    } finally {
      setExtTesting(false);
    }
  };

  const handleSaveExternal = async () => {
    setApiError("");
    const models = parseModelListText(extModelsText);
    if (!extName.trim() || !extBaseUrl.trim() || models.length === 0) return;
    setExtBusy(true);
    try {
      await onSaveExternalProvider({
        id: editingProviderId || undefined,
        name: extName.trim(),
        protocol: extProtocol,
        baseUrl: extBaseUrl.trim(),
        apiKey: extApiKey.trim() || undefined,
        clearApiKey: clearStoredKey && !extApiKey.trim(),
        models,
        enabled: editingProvider?.enabled ?? true,
      });
      resetExternalForm();
    } catch (error) {
      setApiError(error instanceof Error ? error.message : String(error));
    } finally {
      setExtBusy(false);
    }
  };

  const handleToggleExternal = async (prov: ExternalApiProvider) => {
    setApiError("");
    setExtBusy(true);
    try {
      await onSaveExternalProvider({
        id: prov.id,
        name: prov.name,
        protocol: prov.protocol,
        baseUrl: prov.baseUrl,
        models: prov.models,
        enabled: !prov.enabled,
      });
    } catch (error) {
      setApiError(error instanceof Error ? error.message : String(error));
    } finally {
      setExtBusy(false);
    }
  };

  const handleDeleteExternal = async (providerId: string) => {
    setExtBusy(true);
    try {
      await onDeleteExternalProvider(providerId);
      if (editingProviderId === providerId) {
        resetExternalForm();
      }
    } finally {
      setExtBusy(false);
    }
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
            <div className="ext-provider-section">
              <div className="ext-section-head">
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <PlugZap size={14} color="var(--accent)" />
                  <span className="field-label">{t.externalApisHeading}</span>
                  <span className="chip">{externalProviders.length}</span>
                </div>
                <span style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.4 }}>
                  {t.externalApisHint}
                </span>
              </div>

              {externalProviders.length === 0 ? (
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{t.externalApisEmpty}</div>
              ) : (
                <div className="ext-provider-list">
                  {externalProviders.map((prov) => (
                    <div key={prov.id} className={`mcp-row ext-provider-card ${!prov.enabled ? "is-disabled" : ""}`}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
                          <span className={`health-dot ${prov.enabled ? "ok" : "warn"}`} />
                          <strong>{prov.name}</strong>
                          <span className="chip accent">{protocolBadgeLabel(prov.protocol)}</span>
                          <span className="chip">{t.externalModelsCount(prov.models.length)}</span>
                          <span className="chip" title={prov.hasKey ? t.externalKeyStored : t.externalNoKey}>
                            <KeyRound size={10} />
                            {prov.hasKey ? prov.keyHint || t.externalKeyStored : t.externalNoKey}
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: "4px 9px", fontSize: 12 }}
                            disabled={extBusy}
                            onClick={() => void handleToggleExternal(prov)}
                          >
                            {prov.enabled ? t.disable : t.enable}
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            disabled={extBusy}
                            onClick={() => startEditProvider(prov)}
                            title={t.externalEditBtn}
                            aria-label={`${t.externalEditBtn} ${prov.name}`}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ color: "var(--danger)" }}
                            disabled={extBusy}
                            onClick={() => void handleDeleteExternal(prov.id)}
                            aria-label={t.removeItem(prov.name)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <div className="ext-provider-url">{prov.baseUrl}</div>
                      {prov.models.length > 0 ? (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                          {prov.models.slice(0, 6).map((m) => (
                            <span key={m} className="chip" style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
                              {m}
                            </span>
                          ))}
                          {prov.models.length > 6 ? (
                            <span className="chip">+{prov.models.length - 6}</span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}

              <div className="mcp-row ext-form-card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontWeight: 560, fontSize: 13 }}>
                    {editingProvider ? `${t.externalEditTitle}: ${editingProvider.name}` : t.externalAddTitle}
                  </div>
                  {editingProvider ? (
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ fontSize: 12, padding: "2px 8px" }}
                      onClick={resetExternalForm}
                    >
                      {t.externalCancelBtn}
                    </button>
                  ) : null}
                </div>

                {!editingProvider ? (
                  <div className="ext-preset-row">
                    <span className="ext-preset-label">{t.externalPresetsLabel}</span>
                    {EXTERNAL_PROVIDER_PRESETS.map((preset) => (
                      <button
                        key={preset.key}
                        type="button"
                        className={`ext-preset-pill ${extName === preset.name ? "active" : ""}`}
                        onClick={() => applyPreset(preset)}
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div className="field-group">
                    <label className="field-label" htmlFor="ext-name">
                      {t.externalNameLabel}
                    </label>
                    <input
                      id="ext-name"
                      className="field-input"
                      placeholder="OpenAI / OpenRouter / DeepSeek"
                      value={extName}
                      onChange={(e) => setExtName(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <span className="field-label">{t.externalProtocolLabel}</span>
                    <SelectMenu
                      value={extProtocol}
                      options={protocolOptions}
                      onChange={(proto) => {
                        setExtProtocol(proto);
                        setExtTestResult(null);
                      }}
                      ariaLabel={t.externalProtocolLabel}
                      variant="field"
                      placement="down"
                    />
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="ext-url">
                    {t.externalBaseUrlLabel}
                  </label>
                  <input
                    id="ext-url"
                    className="field-input"
                    style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}
                    placeholder="https://api.openai.com/v1"
                    value={extBaseUrl}
                    onChange={(e) => setExtBaseUrl(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="ext-key">
                    {t.externalApiKeyLabel}
                  </label>
                  <div className="ext-key-input-wrap">
                    <input
                      id="ext-key"
                      type={extShowKey ? "text" : "password"}
                      className="field-input"
                      style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, paddingRight: 36 }}
                      placeholder={
                        editingProvider?.hasKey
                          ? editingProvider.keyHint || "••••••••"
                          : extKeyPlaceholder
                      }
                      value={extApiKey}
                      onChange={(e) => {
                        setExtApiKey(e.target.value);
                        if (e.target.value) setClearStoredKey(false);
                      }}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="ext-key-toggle"
                      onClick={() => setExtShowKey((v) => !v)}
                      aria-label={extShowKey ? "Hide API key" : "Show API key"}
                    >
                      {extShowKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  {editingProvider?.hasKey ? (
                    <>
                      <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {t.externalApiKeySavedHint(editingProvider.keyHint || "••••")}
                      </span>
                      <label style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        <input type="checkbox" checked={clearStoredKey} onChange={(e) => {
                          setClearStoredKey(e.target.checked);
                          if (e.target.checked) setExtApiKey("");
                        }} /> {t.externalClearSavedKey}
                      </label>
                    </>
                  ) : null}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="ext-models">
                    {t.externalModelsLabel}
                  </label>
                  <textarea
                    id="ext-models"
                    className="field-input ext-models-textarea"
                    rows={2}
                    placeholder="gpt-4.1, o4-mini"
                    value={extModelsText}
                    onChange={(e) => setExtModelsText(e.target.value)}
                  />
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{t.externalModelsHint}</span>
                </div>

                {extTestResult ? (
                  <div className={`ext-test-banner ${extTestResult.ok ? "ok" : "err"}`}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                      {extTestResult.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                      <span>
                        {extTestResult.ok
                          ? t.externalTestOk(extTestResult.latencyMs, extTestResult.models.length)
                          : extTestResult.error || "Connection failed"}
                      </span>
                    </div>
                    {extTestResult.ok && extTestResult.models.length > 0 ? (
                      <div className="ext-discovered-wrap">
                        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                          {t.externalUseFetchedModels}
                        </span>
                        <div className="ext-discovered-list scroller">
                          {extTestResult.models.map((m) => {
                            const selected = currentModelSet.has(m);
                            return (
                              <button
                                key={m}
                                type="button"
                                className={`ext-model-pill ${selected ? "selected" : ""}`}
                                onClick={() => toggleDiscoveredModel(m)}
                              >
                                {m}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={extTesting || !extBaseUrl.trim()}
                    onClick={() => void handleTestExternal()}
                  >
                    <RefreshCw size={13} className={extTesting ? "spin" : ""} />
                    {extTesting ? t.externalTestingBtn : t.externalTestBtn}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={
                      extBusy ||
                      !extName.trim() ||
                      !extBaseUrl.trim() ||
                      parseModelListText(extModelsText).length === 0
                    }
                    onClick={() => void handleSaveExternal()}
                  >
                    <Plus size={14} />
                    {t.externalSaveBtn}
                  </button>
                </div>
              </div>
            </div>

            {apiError ? <p role="alert" style={{ color: "var(--danger)" }}>{apiError}</p> : null}
            <div className="ext-divider" />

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
