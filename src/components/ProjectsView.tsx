import { FileText, FolderKanban, MessageSquarePlus, Plus, Trash2, Upload, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { Project } from "../lib/types";

interface ProjectsViewProps {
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
      name: "New Project",
      description: "Custom workspace with dedicated instructions and local files.",
      systemPrompt: "Be concise, verify assumptions against attached project files, and highlight edge cases.",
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
    <section className="view-pane" aria-label="Projects workspace">
      <header className="view-header">
        <div>
          <h1>Projects</h1>
          <p>Reusable system instructions and local knowledge files automatically injected into project chats.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => void handleCreate()}>
          <Plus size={15} />
          New project
        </button>
      </header>

      <div className="projects-layout">
        <div className="projects-list-col scroller">
          {projects.length === 0 ? (
            <div style={{ padding: 12, color: "var(--text-muted)", fontSize: 13 }}>
              No projects yet. Create one to attach persistent instructions and local reference files.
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
                  {proj.description || "No description"}
                </span>
                <span style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                  {proj.files.length} knowledge {proj.files.length === 1 ? "file" : "files"}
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
                  Start chat in this project
                </button>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn-secondary" onClick={() => void handleSave()}>
                    {savedFlag ? "Saved" : "Save changes"}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ color: "var(--danger)" }}
                    onClick={() => void onDeleteProject(selected.id)}
                    aria-label="Delete project"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="proj-name">
                  Project name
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
                  Description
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
                  Custom system instructions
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
                  <span className="field-label">Project knowledge files ({selected.files.length})</span>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void onPickFiles(selected.id)}
                  >
                    <Upload size={14} />
                    Attach local files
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
                    No files attached yet. Add specs, READMEs, or source files so every chat in this project
                    stays grounded in your codebase.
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
                          aria-label={`Remove ${f.name}`}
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
              Select or create a project to edit instructions and attach files.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
