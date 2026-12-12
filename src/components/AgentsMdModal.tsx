import { BookOpen, Check, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { UiStrings } from "../lib/i18n";
import type { WorkspaceInstructionsSnapshot } from "../lib/types";

interface AgentsMdModalProps {
  t: UiStrings;
  open: boolean;
  snapshot: WorkspaceInstructionsSnapshot | null;
  workspaceDir: string;
  onClose: () => void;
  onSave: (content: string, scope: "repo" | "global") => Promise<WorkspaceInstructionsSnapshot>;
  onGenerateInit: () => Promise<{ draft: string; snapshot: WorkspaceInstructionsSnapshot }>;
}

export function AgentsMdModal({
  t,
  open,
  snapshot,
  workspaceDir,
  onClose,
  onSave,
  onGenerateInit,
}: AgentsMdModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [scope, setScope] = useState<"repo" | "global">("repo");
  const [repoDraft, setRepoDraft] = useState("");
  const [globalDraft, setGlobalDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const handleClose = () => {
      if (open) onClose();
    };
    dlg.addEventListener("close", handleClose);
    return () => dlg.removeEventListener("close", handleClose);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !snapshot) return;
    setRepoDraft(snapshot.repoContent || "");
    setGlobalDraft(snapshot.globalContent || "");
    setErrorText("");
    setSavedNotice(false);
  }, [open, snapshot]);

  const activeDraft = scope === "repo" ? repoDraft : globalDraft;
  const setActiveDraft = scope === "repo" ? setRepoDraft : setGlobalDraft;

  const handleGenerate = async () => {
    if (!workspaceDir || generating) return;
    setGenerating(true);
    setErrorText("");
    try {
      const res = await onGenerateInit();
      setScope("repo");
      setRepoDraft(res.draft);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setErrorText("");
    try {
      const updated = await onSave(activeDraft, scope);
      setRepoDraft(updated.repoContent);
      setGlobalDraft(updated.globalContent);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="xall-dialog agents-dialog"
      closedby="any"
      aria-labelledby="xall-agents-md-title"
    >
      <div className="dialog-head">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <BookOpen size={16} color="var(--accent)" />
          <h2 id="xall-agents-md-title">{t.agentsMdEditorTitle}</h2>
        </div>
        <form method="dialog">
          <button type="submit" value="close" className="btn-ghost" aria-label={t.closeBtn}>
            <X size={16} />
          </button>
        </form>
      </div>

      <div className="dialog-tabs" role="tablist" aria-label={t.agentsMdEditorTitle}>
        <button
          type="button"
          role="tab"
          aria-selected={scope === "repo"}
          className={`btn-ghost ${scope === "repo" ? "toggle-pill active" : ""}`}
          disabled={!workspaceDir}
          onClick={() => setScope("repo")}
        >
          {t.agentsMdRepoTab}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={scope === "global"}
          className={`btn-ghost ${scope === "global" ? "toggle-pill active" : ""}`}
          onClick={() => setScope("global")}
        >
          {t.agentsMdGlobalTab}
        </button>
      </div>

      <div className="agents-dialog-body">
        <div className="agents-dialog-meta">
          <span className="agents-path-label" title={scope === "repo" ? snapshot?.repoPath : snapshot?.globalPath}>
            {scope === "repo" ? snapshot?.repoPath || "AGENTS.md" : snapshot?.globalPath || "~/.config/xall/AGENTS.md"}
          </span>
          {scope === "repo" && workspaceDir ? (
            <button
              type="button"
              className="btn-secondary"
              disabled={generating}
              onClick={() => void handleGenerate()}
            >
              <Sparkles size={13} color="var(--accent)" />
              {t.agentsMdGenerateBtn}
            </button>
          ) : null}
        </div>

        <p className="agents-dialog-hint">{t.agentsMdHint}</p>

        {errorText ? (
          <p role="alert" style={{ color: "var(--danger)", margin: "0 0 8px", fontSize: 12.5 }}>
            {errorText}
          </p>
        ) : null}

        <textarea
          className="field-textarea agents-textarea scroller"
          rows={16}
          value={activeDraft}
          onChange={(e) => setActiveDraft(e.target.value)}
          placeholder="# AGENTS.md&#10;&#10;## Build &amp; Test&#10;- ...&#10;&#10;## Conventions&#10;- ..."
          spellCheck={false}
        />

        <div className="agents-dialog-foot">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t.closeBtn}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={saving || (scope === "repo" && !workspaceDir)}
            onClick={() => void handleSave()}
          >
            {savedNotice ? <Check size={14} /> : null}
            <span>{savedNotice ? t.agentsMdSavedNotice : t.agentsMdSaveBtn}</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
