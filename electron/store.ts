import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  AppSettings,
  ChatMessage,
  ChatThread,
  EffortLevel,
  Project,
  ProjectFile,
  SideQuestionRecord,
  WorkspaceArtifactEntry,
} from "../src/lib/types";

interface StoredNote {
  id: string;
  workspaceDir: string;
  title: string;
  content: string;
  updatedAt: number;
}

interface PersistedData {
  version: 1;
  settings: AppSettings;
  projects: Project[];
  threads: ChatThread[];
  sideQuestions?: SideQuestionRecord[];
  workspaceNotes?: StoredNote[];
}

export function defaultDataDir(): string {
  const xdg = process.env.XDG_DATA_HOME;
  return path.join(xdg || path.join(os.homedir(), ".local", "share"), "xall-desktop");
}

export function defaultConfigDir(): string {
  const xdg = process.env.XDG_CONFIG_HOME;
  return path.join(xdg || path.join(os.homedir(), ".config"), "xall-desktop");
}

export function defaultSettings(): AppSettings {
  const xdgCfg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return {
    apiUrl: "http://127.0.0.1:8787",
    keyPath: path.join(xdgCfg, "xall-api", "personal.key"),
    defaultModel: "xallmi-lem",
    defaultEffort: "high",
    megaThink: false,
    workspaceDir: "",
    recentWorkspaces: [],
    theme: "warm-charcoal",
    language: "ru",
    skillsRegistryRepo: "mibuchik/xall-skills",
    skillsRegistryBranch: "main",
  };
}

export class DesktopStore {
  readonly filePath: string;
  private data: PersistedData;

  constructor(filePath?: string) {
    this.filePath = filePath || path.join(defaultDataDir(), "state.json");
    this.data = this.load();
  }

  private load(): PersistedData {
    const fallback: PersistedData = {
      version: 1,
      settings: defaultSettings(),
      projects: [],
      threads: [],
    };
    if (!fs.existsSync(this.filePath)) {
      return fallback;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf-8")) as Partial<PersistedData>;
      const mergedSettings: AppSettings = { ...defaultSettings(), ...(parsed.settings || {}) };
      // Migrate legacy default where workspaceDir was auto-filled with os.homedir() before user picked a folder
      if (
        mergedSettings.workspaceDir &&
        path.resolve(mergedSettings.workspaceDir) === path.resolve(os.homedir()) &&
        (!Array.isArray(mergedSettings.recentWorkspaces) || mergedSettings.recentWorkspaces.length === 0)
      ) {
        mergedSettings.workspaceDir = "";
      }
      return {
        version: 1,
        settings: mergedSettings,
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        threads: Array.isArray(parsed.threads) ? parsed.threads : [],
        sideQuestions: Array.isArray(parsed.sideQuestions) ? parsed.sideQuestions : [],
        workspaceNotes: Array.isArray(parsed.workspaceNotes) ? parsed.workspaceNotes : [],
      };
    } catch {
      return fallback;
    }
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${this.filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { encoding: "utf-8", mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
  }

  getSettings(): AppSettings {
    return { ...this.data.settings };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const next = { ...this.data.settings, ...patch };
    if (patch.workspaceDir) {
      const prev = Array.isArray(next.recentWorkspaces) ? next.recentWorkspaces : [];
      next.recentWorkspaces = [patch.workspaceDir, ...prev.filter((d) => d !== patch.workspaceDir)].slice(0, 8);
    }
    this.data.settings = next;
    this.persist();
    return this.getSettings();
  }

  listThreads(): ChatThread[] {
    return [...this.data.threads].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getThread(threadId: string): ChatThread | undefined {
    return this.data.threads.find((t) => t.id === threadId);
  }

  createThread(opts?: {
    projectId?: string | null;
    title?: string;
    model?: string;
    effort?: EffortLevel;
  }): ChatThread {
    const now = Date.now();
    const s = this.data.settings;
    const thread: ChatThread = {
      id: `thr_${crypto.randomBytes(8).toString("hex")}`,
      title: opts?.title?.trim() || "New chat",
      projectId: opts?.projectId ?? null,
      model: opts?.model || s.defaultModel,
      effort: opts?.effort || s.defaultEffort,
      megaThink: s.megaThink,
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    this.data.threads.unshift(thread);
    this.persist();
    return thread;
  }

  updateThread(
    threadId: string,
    patch: Partial<Pick<ChatThread, "title" | "projectId" | "model" | "effort" | "megaThink">>,
  ): ChatThread | null {
    const t = this.getThread(threadId);
    if (!t) return null;
    Object.assign(t, patch, { updatedAt: Date.now() });
    this.persist();
    return t;
  }

  deleteThread(threadId: string): boolean {
    const before = this.data.threads.length;
    this.data.threads = this.data.threads.filter((t) => t.id !== threadId);
    if (this.data.threads.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  appendMessage(threadId: string, msg: ChatMessage): ChatThread | null {
    const t = this.getThread(threadId);
    if (!t) return null;
    t.messages.push(msg);
    if (t.title === "New chat" && msg.role === "user" && msg.content.trim()) {
      t.title = msg.content.trim().replace(/\s+/g, " ").slice(0, 56);
    }
    t.updatedAt = Date.now();
    this.persist();
    return t;
  }

  updateMessage(threadId: string, messageId: string, patch: Partial<ChatMessage>): void {
    const t = this.getThread(threadId);
    if (!t) return;
    const m = t.messages.find((item) => item.id === messageId);
    if (!m) return;
    Object.assign(m, patch);
    t.updatedAt = Date.now();
    this.persist();
  }

  listProjects(): Project[] {
    return [...this.data.projects].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getProject(projectId: string): Project | undefined {
    return this.data.projects.find((p) => p.id === projectId);
  }

  createProject(input: { name: string; description: string; systemPrompt: string }): Project {
    const now = Date.now();
    const proj: Project = {
      id: `prj_${crypto.randomBytes(6).toString("hex")}`,
      name: input.name.trim() || "Untitled Project",
      description: input.description.trim(),
      systemPrompt: input.systemPrompt.trim(),
      files: [],
      createdAt: now,
      updatedAt: now,
    };
    this.data.projects.unshift(proj);
    this.persist();
    return proj;
  }

  updateProject(
    projectId: string,
    patch: Partial<Pick<Project, "name" | "description" | "systemPrompt">>,
  ): Project | null {
    const p = this.getProject(projectId);
    if (!p) return null;
    Object.assign(p, patch, { updatedAt: Date.now() });
    this.persist();
    return p;
  }

  deleteProject(projectId: string): boolean {
    const before = this.data.projects.length;
    this.data.projects = this.data.projects.filter((p) => p.id !== projectId);
    for (const t of this.data.threads) {
      if (t.projectId === projectId) {
        t.projectId = null;
      }
    }
    if (this.data.projects.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  addProjectFiles(projectId: string, files: Omit<ProjectFile, "id" | "addedAt">[]): Project | null {
    const p = this.getProject(projectId);
    if (!p) return null;
    const now = Date.now();
    for (const f of files) {
      p.files.push({
        ...f,
        id: `pf_${crypto.randomBytes(5).toString("hex")}`,
        addedAt: now,
      });
    }
    p.updatedAt = now;
    this.persist();
    return p;
  }

  removeProjectFile(projectId: string, fileId: string): Project | null {
    const p = this.getProject(projectId);
    if (!p) return null;
    p.files = p.files.filter((f) => f.id !== fileId);
    p.updatedAt = Date.now();
    this.persist();
    return p;
  }

  listSideQuestions(workspaceDir: string): SideQuestionRecord[] {
    const all = this.data.sideQuestions || [];
    return all
      .filter((q) => !workspaceDir || q.workspaceDir === workspaceDir)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  upsertSideQuestion(rec: SideQuestionRecord): SideQuestionRecord {
    const all = this.data.sideQuestions || [];
    const idx = all.findIndex((q) => q.id === rec.id);
    if (idx >= 0) all[idx] = rec;
    else all.unshift(rec);
    this.data.sideQuestions = all.slice(0, 60);
    this.persist();
    return rec;
  }

  deleteSideQuestion(id: string): boolean {
    const all = this.data.sideQuestions || [];
    const next = all.filter((q) => q.id !== id);
    if (next.length === all.length) return false;
    this.data.sideQuestions = next;
    this.persist();
    return true;
  }

  listWorkspaceNotes(workspaceDir: string): WorkspaceArtifactEntry[] {
    return (this.data.workspaceNotes || [])
      .filter((n) => n.workspaceDir === workspaceDir)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((n) => ({
        id: n.id,
        title: n.title,
        relPath: `notes/${n.title}.md`,
        source: "note" as const,
        updatedAt: n.updatedAt,
        content: n.content,
      }));
  }

  addWorkspaceNote(workspaceDir: string, title: string, content: string): WorkspaceArtifactEntry {
    const note: StoredNote = {
      id: `note_${crypto.randomBytes(6).toString("hex")}`,
      workspaceDir,
      title: title.trim() || "Untitled Note",
      content,
      updatedAt: Date.now(),
    };
    this.data.workspaceNotes = [note, ...(this.data.workspaceNotes || [])].slice(0, 40);
    this.persist();
    return {
      id: note.id,
      title: note.title,
      relPath: `notes/${note.title}.md`,
      source: "note",
      updatedAt: note.updatedAt,
      content: note.content,
    };
  }

  deleteWorkspaceNote(id: string): boolean {
    const all = this.data.workspaceNotes || [];
    const next = all.filter((n) => n.id !== id);
    if (next.length === all.length) return false;
    this.data.workspaceNotes = next;
    this.persist();
    return true;
  }
}
