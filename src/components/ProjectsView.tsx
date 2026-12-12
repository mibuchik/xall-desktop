import {
  BookOpen,
  FileText,
  FolderKanban,
  FolderPlus,
  MessageSquarePlus,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { UiStrings } from "../lib/i18n";
import type { Project, RagCitation } from "../lib/types";

interface ProjectsViewProps {
  t: UiStrings;
  projects: Project[];
  onCreateProject: (input: { name: string; description: string; systemPrompt: string }) => Promise<Project>;
  onUpdateProject: (
    projectId: string,
    patch: Partial<Pick<Project, "name" | "description" | "systemPrompt" | "ragEnabled">>,
  ) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onPickFiles: (projectId: string) => Promise<void>;
  onPickFolder: (projectId: string) => Promise<{ addedCount: number; skippedCount: number }>;
  onSearchRag: (projectId: string, query: string) => Promise<RagCitation[]>;
  onRemoveFile: (projectId: string, fileId: string) => Promise<void>;
  onStartChatInProject: (projectId: string) => void;
}

export function ProjectsView({
  t,
  projects,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onPickFiles,
  onPickFolder,
  onSearchRag,
  onRemoveFile,
  onStartChatInProject,
}: ProjectsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(projects[0]?.id || null);
  const selected = projects.find((p) => p.id === selectedId) || projects[0] || null;

  const [name, setName] = useState(selected?.name || "");
  const [description, setDescription] = useState(selected?.description || "");
  const [systemPrompt, setSystemPrompt] = useState(selected?.systemPrompt || "");
  const [savedFlag, setSavedFlag] = useState(false);
  const [folderStatus, setFolderStatus] = useState<string>("");
  const [ragQuery, setRagQuery] = useState("");
  const [ragResults, setRagResults] = useState<RagCitation[]>([]);

  useEffect(() => {
    if (selected) {
      setSelectedId(selected.id);
      setName(selected.name);
      setDescription(selected.description);
      setSystemPrompt(selected.systemPrompt);
      setFolderStatus("");
      setRagQuery("");
      setRagResults([]);
    } else {
      setName("");
      setDescription("");
      setSystemPrompt("");
    }
  }, [selected?.id]);

  const handleCreate = async () => {
    const created = await onCreateProject({
      name: t.defaultNewProjectName,
      description: t.defaultNewProjectDesc,
      systemPrompt: t.defaultNewProjectPrompt,
    });
    setSelectedId(created.id);
  };

  const handleSave = async () => {
    if (!selected) return;
    await onUpdateProject(selected.id, { name, description, systemPrompt });
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 1400);
  };

  return (
    <section className="view-pane" aria-label={t.projectsTitle}>
      <header className="view-header">
        <div>
          <h1>{t.projectsTitle}</h1>
          <p>{t.projectsSubtitle}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => void handleCreate()}>
          <Plus size={15} />
          {t.newProject}
        </button>
      </header>

      <div className="projects-layout">
        <div className="projects-list-col scroller">
          {projects.length === 0 ? (
            <div style={{ padding: 12, color: "var(--text-muted)", fontSize: 13 }}>
              {t.noProjectsYet}
            </div>
          ) : (
            projects.map((proj) => (
              <button
                key={proj.id}
                type="button"
                className={`project-card ${selected?.id === proj.id ? "active" : ""}`}
                onClick={() => setSelectedId(proj.id)}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 560 }}>
                  <FolderKanban size={14} color="var(--accent)" />
                  {proj.name}
                </span>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {proj.description || t.noDescription}
                </span>
                <span style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                  {t.filesCount(proj.files.length)}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="project-detail-col scroller">
          {selected ? (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => onStartChatInProject(selected.id)}
                >
                  <MessageSquarePlus size={15} />
                  {t.startChatInProject}
                </button>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn-secondary" onClick={() => void handleSave()}>
                    {savedFlag ? t.saved : t.saveChanges}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ color: "var(--danger)" }}
                    onClick={() => void onDeleteProject(selected.id)}
                    aria-label={t.deleteProject}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="proj-name">
                  {t.projectName}
                </label>
                <input
                  id="proj-name"
                  className="field-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="proj-desc">
                  {t.projectDescription}
                </label>
                <input
                  id="proj-desc"
                  className="field-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="proj-sys">
                  {t.projectSystemPrompt}
                </label>
                <textarea
                  id="proj-sys"
                  className="field-textarea scroller"
                  rows={6}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                />
              </div>

              <div className="field-group">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="field-label">{t.projectFilesHeading(selected.files.length)}</span>
                    <button
                      type="button"
                      className={`chip ${selected.ragEnabled !== false ? "ok" : ""}`}
                      style={{ cursor: "pointer" }}
                      onClick={() =>
                        void onUpdateProject(selected.id, { ragEnabled: selected.ragEnabled === false })
                      }
                    >
                      <BookOpen size={11} />
                      {selected.ragEnabled !== false ? t.ragEnabledBadge : t.ragDisabledBadge}
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={async () => {
                        const res = await onPickFolder(selected.id);
                        if (res.addedCount > 0 || res.skippedCount > 0) {
                          setFolderStatus(t.ragFolderImported(res.addedCount, res.skippedCount));
                        }
                      }}
                    >
                      <FolderPlus size={14} />
                      {t.indexLocalFolder}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void onPickFiles(selected.id)}
                    >
                      <Upload size={14} />
                      {t.attachLocalFiles}
                    </button>
                  </div>
                </div>

                {selected.folderPath || folderStatus ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {selected.folderPath ? <code>{selected.folderPath}</code> : null}
                    {folderStatus ? <span style={{ color: "var(--ok)" }}>{folderStatus}</span> : null}
                  </div>
                ) : null}

                {selected.files.length > 0 ? (
                  <div className="rag-search-box">
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        className="field-input"
                        value={ragQuery}
                        onChange={(e) => setRagQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && ragQuery.trim()) {
                            void onSearchRag(selected.id, ragQuery.trim()).then(setRagResults);
                          }
                        }}
                        placeholder={t.ragTestPlaceholder}
                      />
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          if (ragQuery.trim()) {
                            void onSearchRag(selected.id, ragQuery.trim()).then(setRagResults);
                          }
                        }}
                      >
                        <Search size={13} />
                        {t.ragTestButton}
                      </button>
                    </div>
                    {ragResults.length > 0 ? (
                      <div className="rag-results-list scroller">
                        {ragResults.map((c) => {
                          const loc = c.page ? `${c.fileName} · p.${c.page}` : `${c.fileName}:L${c.startLine}-${c.endLine}`;
                          return (
                            <div key={c.id} className="rag-result-item">
                              <div className="rag-result-head">
                                <code>{loc}</code>
                                <span style={{ color: "var(--text-muted)" }}>BM25 {c.score}</span>
                              </div>
                              <pre>{c.snippet.slice(0, 260)}</pre>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {selected.files.length === 0 ? (
                  <div
                    style={{
                      padding: 16,
                      borderRadius: "var(--radius-md)",
                      border: "1px dashed var(--border-strong)",
                      color: "var(--text-muted)",
                      fontSize: 12.5,
                    }}
                  >
                    {t.noProjectFiles}
                  </div>
                ) : (
                  <div className="file-chip-list">
                    {selected.files.map((f) => (
                      <div key={f.id} className="file-chip">
                        <FileText size={13} color="var(--accent)" />
                        <span>{f.name}</span>
                        <span style={{ color: "var(--text-muted)" }}>
                          {(f.size / 1024).toFixed(1)} KB
                        </span>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: 2 }}
                          onClick={() => void onRemoveFile(selected.id, f.id)}
                          aria-label={t.removeItem(f.name)}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
              {t.selectOrCreateProject}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
