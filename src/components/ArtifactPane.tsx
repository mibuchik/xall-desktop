import { Check, Code2, Copy, Download, Eye, Maximize2, Minimize2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { buildSandboxDocument, extensionForArtifact } from "../lib/artifacts";
import type { AppTheme, ArtifactItem } from "../lib/types";

interface ArtifactPaneProps {
  artifact: ArtifactItem;
  versions: ArtifactItem[];
  theme: AppTheme;
  onSelectVersion: (id: string) => void;
  onSaveFile: (defaultName: string, content: string) => void;
  onClose: () => void;
}

export function ArtifactPane({
  artifact,
  versions,
  theme,
  onSelectVersion,
  onSaveFile,
  onClose,
}: ArtifactPaneProps) {
  const canPreview = artifact.kind !== "code";
  const [viewMode, setViewMode] = useState<"preview" | "code">(canPreview ? "preview" : "code");
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string>("");

  useEffect(() => {
    setViewMode(artifact.kind !== "code" ? "preview" : "code");
  }, [artifact.id, artifact.kind]);

  useEffect(() => {
    if (!canPreview) {
      setBlobUrl("");
      return;
    }
    const html = buildSandboxDocument(artifact, theme);
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    setBlobUrl(url);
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
      aria-label={`Artifact: ${artifact.title}`}
    >
      <header className="artifact-header">
        <div className="artifact-header-left">
          <span className="artifact-header-title" title={artifact.title}>
            {artifact.title}
          </span>
          {versions.length > 1 ? (
            <select
              className="ctrl-select"
              value={artifact.id}
              onChange={(e) => onSelectVersion(e.target.value)}
              aria-label="Artifact version"
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version}
                </option>
              ))}
            </select>
          ) : (
            <span className="chip accent">v{artifact.version}</span>
          )}
        </div>

        <div className="artifact-toolbar">
          {canPreview ? (
            <div className="segmented" role="group" aria-label="Artifact view mode">
              <button
                type="button"
                className={viewMode === "preview" ? "active" : ""}
                onClick={() => setViewMode("preview")}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Eye size={12} /> Preview
                </span>
              </button>
              <button
                type="button"
                className={viewMode === "code" ? "active" : ""}
                onClick={() => setViewMode("code")}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Code2 size={12} /> Code
                </span>
              </button>
            </div>
          ) : null}

          <button
            type="button"
            className="btn-ghost"
            onClick={() => void handleCopy()}
            title="Copy source"
            aria-label="Copy artifact source"
          >
            {copied ? <Check size={14} color="var(--ok)" /> : <Copy size={14} />}
          </button>

          <button
            type="button"
            className="btn-ghost"
            onClick={() => onSaveFile(defaultFilename, artifact.content)}
            title="Save to file"
            aria-label="Save artifact to file"
          >
            <Download size={14} />
          </button>

          <button
            type="button"
            className="btn-ghost"
            onClick={() => setExpanded((prev) => !prev)}
            title={expanded ? "Restore width" : "Expand pane"}
            aria-label={expanded ? "Restore artifact width" : "Expand artifact pane"}
          >
            {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          <button
            type="button"
            className="btn-ghost"
            onClick={onClose}
            title="Close artifact pane"
            aria-label="Close artifact pane"
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="artifact-body">
        {viewMode === "preview" && canPreview && blobUrl ? (
          /* Strictly sandboxed iframe: allow-scripts ONLY (no allow-same-origin) */
          <iframe
            className="artifact-iframe"
            sandbox="allow-scripts"
            src={blobUrl}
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
