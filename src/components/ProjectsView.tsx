import { FileText, FolderKanban, MessageSquarePlus, Plus, Trash2, Upload, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { UiStrings } from "../lib/i18n";
import type { Project } from "../lib/types";

interface ProjectsViewProps {
  t: UiStrings;
  projects: Project[];
  onCreateProject: (input: { name: string; description: string; systemPrompt: string }) => Promise<Project>;
  onUpdateProject: (
    projectId: string,
    patch: Partial<Pick<Project, "name" | "description" | "systemPrompt">>,
  ) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onPickFiles: (projectId: string) => Promise<void>;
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
  onRemoveFile,
  onStartChatInProject,
}: ProjectsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(projects[0]?.id || null);
  const selected = projects.find((p) => p.id === selectedId) || projects[0] || null;

  const [name, setName] = useState(selected?.name || "");
  const [description, setDescription] = useState(selected?.description || "");
  const [systemPrompt, setSystemPrompt] = useState(selected?.systemPrompt || "");
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    if (selected) {
      setSelectedId(selected.id);
      setName(selected.name);
      setDescription(selected.description);
      setSystemPrompt(selected.systemPrompt);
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
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span className="field-label">{t.projectFilesHeading(selected.files.length)}</span>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void onPickFiles(selected.id)}
                  >
                    <Upload size={14} />
                    {t.attachLocalFiles}
                  </button>
                </div>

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
