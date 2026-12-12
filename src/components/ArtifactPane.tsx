import { Check, Code2, Copy, Download, Eye, Maximize2, Minimize2, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { buildSandboxDocument, extensionForArtifact } from "../lib/artifacts";
import type { UiStrings } from "../lib/i18n";
import type { AppTheme, ArtifactItem } from "../lib/types";
import { SelectMenu } from "./SelectMenu";

interface ArtifactPaneProps {
  t: UiStrings;
  artifact: ArtifactItem;
  versions: ArtifactItem[];
  theme: AppTheme;
  onSelectVersion: (id: string) => void;
  onSaveFile: (defaultName: string, content: string) => void;
  onDelete?: (artifact: ArtifactItem) => void;
  onClose: () => void;
}

export function ArtifactPane({
  t,
  artifact,
  versions,
  theme,
  onSelectVersion,
  onSaveFile,
  onDelete,
  onClose,
}: ArtifactPaneProps) {
  const canPreview = artifact.kind !== "code";
  const [viewMode, setViewMode] = useState<"preview" | "code">(canPreview ? "preview" : "code");
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>("");

  useEffect(() => {
    setViewMode(artifact.kind !== "code" ? "preview" : "code");
  }, [artifact.id, artifact.kind]);

  useEffect(() => {
    setPreviewUrl("");
    if (!canPreview) return;
    const html = buildSandboxDocument(artifact, theme);
    const bridge = window.xallDesktop;
    if (bridge?.createArtifactPreview && bridge.releaseArtifactPreview) {
      const release = bridge.releaseArtifactPreview;
      let disposed = false;
      let registered = "";
      void bridge.createArtifactPreview(html).then((url) => {
        if (disposed) void release(url).catch(() => {});
        else { registered = url; setPreviewUrl(url); }
      }).catch(() => { if (!disposed) setViewMode("code"); });
      return () => {
        disposed = true;
        if (registered) void release(registered).catch(() => {});
      };
    }
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [artifact, canPreview, theme]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable in headless tests
    }
  };

  const defaultFilename = `${artifact.identifier}-v${artifact.version}.${extensionForArtifact(artifact)}`;

  return (
    <section
      className={`artifact-pane ${expanded ? "expanded" : ""}`}
      aria-label={artifact.title}
    >
      <header className="artifact-header">
        <div className="artifact-header-left">
          <span className="artifact-header-title" title={artifact.title}>
            {artifact.title}
          </span>
          {versions.length > 1 ? (
            <SelectMenu
              value={artifact.id}
              options={versions.map((v) => ({ value: v.id, label: `v${v.version}` }))}
              onChange={onSelectVersion}
              ariaLabel={t.artifactVersion}
              placement="down"
            />
          ) : (
            <span className="chip accent">v{artifact.version}</span>
          )}
        </div>

        <div className="artifact-toolbar">
          {canPreview ? (
            <div className="segmented" role="group" aria-label={t.preview}>
              <button
                type="button"
                className={viewMode === "preview" ? "active" : ""}
                onClick={() => setViewMode("preview")}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Eye size={12} /> {t.preview}
                </span>
              </button>
              <button
                type="button"
                className={viewMode === "code" ? "active" : ""}
                onClick={() => setViewMode("code")}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Code2 size={12} /> {t.code}
                </span>
              </button>
            </div>
          ) : null}

          <button
            type="button"
            className="btn-ghost"
            onClick={() => void handleCopy()}
            title={t.copySource}
            aria-label={t.copySource}
          >
            {copied ? <Check size={14} color="var(--ok)" /> : <Copy size={14} />}
          </button>

          <button
            type="button"
            className="btn-ghost"
            onClick={() => onSaveFile(defaultFilename, artifact.content)}
            title={t.saveToFile}
            aria-label={t.saveToFile}
          >
            <Download size={14} />
          </button>

          <button
            type="button"
            className="btn-ghost"
            onClick={() => setExpanded((prev) => !prev)}
            title={expanded ? t.restoreWidth : t.expandPane}
            aria-label={expanded ? t.restoreWidth : t.expandPane}
          >
            {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          {onDelete ? (
            <button
              type="button"
              className="btn-ghost"
              style={{ color: "var(--danger)" }}
              onClick={() => onDelete(artifact)}
              title={t.deleteArtifact}
              aria-label={t.deleteArtifact}
            >
              <Trash2 size={14} />
            </button>
          ) : null}

          <button
            type="button"
            className="btn-ghost"
            onClick={onClose}
            title={t.closePane}
            aria-label={t.closePane}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="artifact-body">
        {viewMode === "preview" && canPreview && previewUrl ? (
          <iframe
            key={previewUrl}
            className="artifact-iframe"
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            src={previewUrl}
            title={artifact.title}
          />
        ) : (
          <pre className="artifact-code scroller">
            <code>{artifact.content}</code>
          </pre>
        )}
      </div>
    </section>
  );
}
