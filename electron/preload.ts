import { contextBridge, ipcRenderer } from "electron";
import type {
  AppSettings,
  Attachment,
  CodeRunEvent,
  EffortLevel,
  McpServerConfig,
  ShellTaskEvent,
  StreamEvent,
  XaLLDesktopBridge,
} from "../src/lib/types";

const bridge: Omit<XaLLDesktopBridge, "promoteQuickPrompt" | "closeQuickWindow"> = {
  getInitialState: () => ipcRenderer.invoke("app:get-initial-state"),
  getApiHealth: () => ipcRenderer.invoke("app:get-api-health"),
  saveSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke("app:save-settings", patch),
  listExternalProviders: () => ipcRenderer.invoke("providers:list"),
  saveExternalProvider: (input) => ipcRenderer.invoke("providers:save", input),
  deleteExternalProvider: (providerId: string) => ipcRenderer.invoke("providers:delete", providerId),
  testExternalProvider: (input) => ipcRenderer.invoke("providers:test", input),

  createThread: (opts) => ipcRenderer.invoke("thread:create", opts),
  updateThread: (threadId, patch) => ipcRenderer.invoke("thread:update", threadId, patch),
  deleteThread: (threadId) => ipcRenderer.invoke("thread:delete", threadId),
  deleteThreadArtifact: (threadId, messageId, artifactId) =>
    ipcRenderer.invoke("thread:delete-artifact", threadId, messageId, artifactId),

  createCodeSession: (opts) => ipcRenderer.invoke("code-session:create", opts),
  updateCodeSession: (sessionId, patch) => ipcRenderer.invoke("code-session:update", sessionId, patch),
  deleteCodeSession: (sessionId) => ipcRenderer.invoke("code-session:delete", sessionId),

  createProject: (input) => ipcRenderer.invoke("project:create", input),
  updateProject: (projectId, patch) => ipcRenderer.invoke("project:update", projectId, patch),
  deleteProject: (projectId) => ipcRenderer.invoke("project:delete", projectId),
  pickProjectFiles: (projectId) => ipcRenderer.invoke("project:pick-files", projectId),
  removeProjectFile: (projectId, fileId) => ipcRenderer.invoke("project:remove-file", projectId, fileId),

  sendMessage: (params: {
    threadId: string;
    content: string;
    attachments?: Attachment[];
    model?: string;
    effort?: EffortLevel;
    megaThink?: boolean;
  }) => ipcRenderer.invoke("chat:send", params),
  stopStream: (streamId: string) => ipcRenderer.invoke("chat:stop", streamId),
  onStreamEvent: (cb: (ev: StreamEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: StreamEvent) => cb(payload);
    ipcRenderer.on("chat:stream-event", listener);
    return () => ipcRenderer.removeListener("chat:stream-event", listener);
  },

  onQuickPromote: (cb: (payload: { prompt: string; model: string; effort: EffortLevel }) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { prompt: string; model: string; effort: EffortLevel },
    ) => cb(payload);
    ipcRenderer.on("quick:promote-to-main", listener);
    return () => ipcRenderer.removeListener("quick:promote-to-main", listener);
  },

  createArtifactPreview: (html) => ipcRenderer.invoke("artifact:preview", html),
  releaseArtifactPreview: (url) => ipcRenderer.invoke("artifact:release-preview", url),
  saveArtifactFile: (defaultName, content) => ipcRenderer.invoke("artifact:save-file", defaultName, content),

  listMcpServers: () => ipcRenderer.invoke("mcp:list"),
  saveMcpServer: (name: string, config: McpServerConfig) => ipcRenderer.invoke("mcp:save", name, config),
  removeMcpServer: (name: string) => ipcRenderer.invoke("mcp:remove", name),
  reloadMcpServers: () => ipcRenderer.invoke("mcp:reload"),

  pickWorkspaceDir: () => ipcRenderer.invoke("code:pick-dir"),
  activateWorkspaceDir: (dir) => ipcRenderer.invoke("code:activate-dir", dir),
  getWorkspaceTree: (dir: string) => ipcRenderer.invoke("code:tree", dir),
  readWorkspaceFile: (filePath: string) => ipcRenderer.invoke("code:read-file", filePath),
  getWorkspaceGit: (dir: string) => ipcRenderer.invoke("code:git", dir),
  discardWorkspaceFile: (dir: string, relPath: string) => ipcRenderer.invoke("code:discard-file", dir, relPath),
  resetWorkspaceBaseline: (dir: string) => ipcRenderer.invoke("code:reset-baseline", dir),
  initWorkspaceGit: (dir: string) => ipcRenderer.invoke("code:init-git", dir),
  runCodeAgent: (params) => ipcRenderer.invoke("code:run", params),
  stopCodeAgent: (runId: string) => ipcRenderer.invoke("code:stop", runId),
  onCodeRunEvent: (cb: (ev: CodeRunEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: CodeRunEvent) => cb(payload);
    ipcRenderer.on("code:run-event", listener);
    return () => ipcRenderer.removeListener("code:run-event", listener);
  },

  runShellCommand: (params) => ipcRenderer.invoke("code:shell-run", params),
  stopShellCommand: (taskId) => ipcRenderer.invoke("code:shell-stop", taskId),
  onShellEvent: (cb: (ev: ShellTaskEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: ShellTaskEvent) => cb(payload);
    ipcRenderer.on("code:shell-event", listener);
    return () => ipcRenderer.removeListener("code:shell-event", listener);
  },
  listWorkspaceArtifacts: (dir) => ipcRenderer.invoke("code:list-artifacts", dir),
  saveWorkspaceNote: (dir, title, content) => ipcRenderer.invoke("code:save-note", dir, title, content),
  deleteWorkspaceNote: (id, dir) => ipcRenderer.invoke("code:delete-note", id, dir),
  listSideQuestions: (dir) => ipcRenderer.invoke("code:side-list", dir),
  askSideQuestion: (params) => ipcRenderer.invoke("code:side-ask", params),
  deleteSideQuestion: (id) => ipcRenderer.invoke("code:side-delete", id),
  listSkills: (workspaceDir?: string) => ipcRenderer.invoke("skills:list", workspaceDir),
  readSkill: (skillId: string, workspaceDir?: string) => ipcRenderer.invoke("skills:read", skillId, workspaceDir),
  fetchSkillStore: (opts) => ipcRenderer.invoke("store:fetch", opts),
  previewStoreSkill: (skillPath: string) => ipcRenderer.invoke("store:preview", skillPath),
  installStoreSkill: (params) => ipcRenderer.invoke("store:install", params),
  uninstallStoreSkill: (params) => ipcRenderer.invoke("store:uninstall", params),

  windowControl: (action) => ipcRenderer.invoke("window:control", action),
};

contextBridge.exposeInMainWorld("xallDesktop", bridge);
