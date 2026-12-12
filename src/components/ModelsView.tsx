import {
  Check,
  Copy,
  Cpu,
  Download,
  FolderOpen,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import type { UiStrings } from "../lib/i18n";
import type {
  AppLanguage,
  HardwareFitBadge,
  HardwareSnapshot,
  ModelItemStatus,
  NetworkAuditSnapshot,
} from "../lib/types";

interface ModelsViewProps {
  t: UiStrings;
  lang: AppLanguage;
  hardware: HardwareSnapshot | null;
  audit: NetworkAuditSnapshot | null;
  modelsDir: string;
  models: ModelItemStatus[];
  onRefreshHardware: () => void;
  onRefreshModels: () => void;
  onPickModelsDir: () => void;
  onDownloadModel: (modelId: string) => void;
  onCancelDownload: (modelId: string) => void;
  onDeleteModel: (modelId: string) => void;
  onClearAudit: () => void;
}

function formatGb(bytes: number): string {
  return `${(bytes / 1e9).toFixed(2)} GB`;
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return "";
  if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  return `${Math.round(bps / 1024)} KB/s`;
}

function formatEta(sec?: number): string {
  if (!sec || sec <= 0 || !Number.isFinite(sec)) return "";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

function fitBadgeClass(badge?: HardwareFitBadge): string {
  if (badge === "ideal") return "fit-badge ideal";
  if (badge === "hybrid" || badge === "cpu-moe") return "fit-badge warn";
  return "fit-badge err";
}

export function ModelsView({
  t,
  lang,
  hardware,
  audit,
  modelsDir,
  models,
  onRefreshHardware,
  onRefreshModels,
  onPickModelsDir,
  onDownloadModel,
  onCancelDownload,
  onDeleteModel,
  onClearAudit,
}: ModelsViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);

  const copyCmd = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1400);
    } catch {
      // ignore
    }
  };

  const gpu = hardware?.gpus?.[0];
  const vramPct = gpu && gpu.totalMb > 0 ? Math.min(100, Math.round((gpu.usedMb / gpu.totalMb) * 100)) : 0;
  const ramPct =
    hardware && hardware.ramTotalGb > 0
      ? Math.min(100, Math.round((hardware.ramUsedGb / hardware.ramTotalGb) * 100))
      : 0;
  const isZeroCloud = !audit || audit.cloudRequests === 0;

  return (
    <section className="view-pane" aria-label={t.modelsTitle}>
      <header className="view-header">
        <div>
          <h1>{t.modelsTitle}</h1>
          <p>{t.modelsSubtitle}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              onRefreshHardware();
              onRefreshModels();
            }}
          >
            <RefreshCw size={14} />
            {t.refresh}
          </button>
        </div>
      </header>

      <div className="models-body scroller">
        {/* Live Hardware Telemetry + Privacy Network Audit */}
        <div className="telemetry-grid">
          <div className="telemetry-card">
            <div className="telemetry-card-head">
              <span className="telemetry-card-title">
                <Cpu size={14} color="var(--accent)" />
                {gpu ? gpu.name : t.gpuUnavailable}
              </span>
              {gpu?.tempC !== undefined ? (
                <span className="chip">{gpu.tempC}°C · {gpu.utilPct ?? 0}%</span>
              ) : null}
            </div>
            {gpu ? (
              <>
                <div className="telemetry-bar-track">
                  <div className="telemetry-bar-fill" style={{ width: `${vramPct}%` }} />
                </div>
                <div className="telemetry-sub">
                  <span>
                    VRAM: {(gpu.usedMb / 1024).toFixed(2)} / {(gpu.totalMb / 1024).toFixed(1)} GB ({vramPct}%)
                  </span>
                  <span>
                    RAM: {hardware ? `${hardware.ramUsedGb} / ${hardware.ramTotalGb} GB (${ramPct}%)` : "—"}
                  </span>
                </div>
              </>
            ) : (
              <div className="telemetry-sub">
                <span>
                  RAM: {hardware ? `${hardware.ramUsedGb} / ${hardware.ramTotalGb} GB` : "—"}
                </span>
                <span>{hardware ? `${hardware.cpuCores} CPU` : ""}</span>
              </div>
            )}
          </div>

          <div className="telemetry-card">
            <div className="telemetry-card-head">
              <span className="telemetry-card-title">
                <ShieldCheck size={14} color={isZeroCloud ? "var(--ok)" : "var(--warn)"} />
                {t.networkAuditTitle}
              </span>
              <span className={`chip ${isZeroCloud ? "ok" : "warn"}`}>
                {isZeroCloud ? t.zeroCloudBadge : t.cloudRequestsCount(audit?.cloudRequests || 0)}
              </span>
            </div>
            <div className="telemetry-sub" style={{ marginTop: 6 }}>
              <span>
                {t.localRequestsLabel}: <strong>{audit?.localRequests ?? 0}</strong> · {t.registryRequestsLabel}:{" "}
                <strong>{audit?.registryRequests ?? 0}</strong> · {t.cloudRequestsLabel}:{" "}
                <strong>{audit?.cloudRequests ?? 0}</strong>
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="btn-ghost" onClick={() => setAuditOpen((v) => !v)}>
                  {auditOpen ? t.hideLog : t.inspectLog}
                </button>
                {audit && audit.recent.length > 0 ? (
                  <button type="button" className="btn-ghost" onClick={onClearAudit}>
                    {t.clearLog}
                  </button>
                ) : null}
              </div>
            </div>
            {auditOpen ? (
              <div className="audit-log-list scroller">
                {!audit || audit.recent.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t.noNetworkEvents}</div>
                ) : (
                  audit.recent.slice(0, 20).map((ev) => (
                    <div key={ev.id} className="audit-log-row">
                      <span className={`audit-scope ${ev.scope}`}>{ev.scope}</span>
                      <span className="audit-host">{ev.host}{ev.path}</span>
                      <span style={{ color: "var(--text-muted)" }}>{ev.status ?? "—"}</span>
                    </div>
                  ))
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Storage folder strip */}
        <div className="models-dir-bar">
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <HardDrive size={14} color="var(--accent)" />
            <span style={{ fontSize: 12, color: "var(--text-muted)", flexShrink: 0 }}>{t.modelsFolderLabel}:</span>
            <code className="models-dir-path">{modelsDir || "—"}</code>
          </div>
          <button type="button" className="btn-secondary" onClick={onPickModelsDir}>
            <FolderOpen size={14} />
            {t.changeFolder}
          </button>
        </div>

        {/* Official Xall-AI 4-model catalog */}
        <div className="models-grid">
          {models.map((m) => {
            const fit = hardware?.recommendations?.[m.id];
            const fitNote = fit ? (lang === "ru" ? fit.noteRu : fit.noteEn) : "";
            const prog = m.activeProgress;
            const isDownloading = prog?.status === "downloading";
            const isVerifying = prog?.status === "verifying";
            const pct =
              prog && prog.totalBytes > 0
                ? Math.min(100, Math.round((prog.downloadedBytes / prog.totalBytes) * 100))
                : m.partialBytes > 0
                  ? Math.min(99, Math.round((m.partialBytes / m.sizeBytes) * 100))
                  : 0;

            return (
              <article key={m.id} className="model-card">
                <div className="model-card-top">
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <h3 className="model-card-name">{m.name}</h3>
                      <span className="chip">{m.family}</span>
                      {m.installed ? <span className="chip ok">{t.modelInstalled}</span> : null}
                    </div>
                    <div className="model-card-sub">{m.quantLabel}</div>
                  </div>
                  {fit ? <span className={fitBadgeClass(fit.badge)}>{fitNote}</span> : null}
                </div>

                <div className="model-specs-row">
                  <span>{formatGb(m.sizeBytes)}</span>
                  <span>·</span>
                  <span>{m.contextLabel}</span>
                  <span>·</span>
                  <span>{m.speedLabel}</span>
                </div>

                <div className="model-sha-row">
                  <span>SHA-256:</span>
                  <code>{m.sha256.slice(0, 16)}…</code>
                  <span>·</span>
                  <code>{m.hfRepo}</code>
                </div>

                {isDownloading || isVerifying || prog?.status === "error" || (m.partialBytes > 0 && !m.installed) ? (
                  <div className="model-progress-box">
                    <div className="telemetry-bar-track">
                      <div
                        className="telemetry-bar-fill"
                        style={{ width: `${isVerifying ? 100 : pct}%` }}
                      />
                    </div>
                    <div className="telemetry-sub">
                      <span>
                        {isVerifying
                          ? t.verifyingSha256
                          : prog?.status === "error"
                            ? prog.error || t.downloadError
                            : `${pct}% · ${formatGb(prog?.downloadedBytes ?? m.partialBytes)} / ${formatGb(m.sizeBytes)}`}
                      </span>
                      <span>
                        {isDownloading
                          ? `${formatSpeed(prog?.speedBps || 0)} ${formatEta(prog?.etaSec)}`
                          : ""}
                      </span>
                    </div>
                  </div>
                ) : null}

                <div className="model-card-actions">
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {isDownloading || isVerifying ? (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => onCancelDownload(m.id)}
                      >
                        <X size={13} />
                        {t.cancelDownload}
                      </button>
                    ) : m.installed ? (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ color: "var(--danger)" }}
                        onClick={() => onDeleteModel(m.id)}
                      >
                        <Trash2 size={13} />
                        {t.deleteModel}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => onDownloadModel(m.id)}
                      >
                        <Download size={13} />
                        {m.partialBytes > 0 ? t.resumeDownload : t.downloadModel}
                      </button>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => void copyCmd(`${m.id}-llama`, m.llamaCmd)}
                    >
                      {copiedKey === `${m.id}-llama` ? <Check size={12} color="var(--ok)" /> : <Copy size={12} />}
                      llama-server
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => void copyCmd(`${m.id}-ollama`, m.ollamaCmd)}
                    >
                      {copiedKey === `${m.id}-ollama` ? <Check size={12} color="var(--ok)" /> : <Copy size={12} />}
                      ollama
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
