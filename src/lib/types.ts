export type EffortLevel =
  | "ultra_low"
  | "low"
  | "advanced"
  | "high"
  | "mega"
  | "ultra"
  | "over_ultra";

export type NavTab = "chat" | "compare" | "projects" | "models" | "code" | "store";

export type SkillInstallScope = "global" | "repo";

export type AppTheme = "warm-charcoal" | "linear-graphite" | "warm-paper" | "system";

export type AppLanguage = "ru" | "en";

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  textContent?: string;
  dataUrl?: string;
}

export interface ToolCallRecord {
  id: string;
  serverName: string;
  toolName: string;
  input: Record<string, unknown>;
  output?: string;
  isError?: boolean;
  status: "running" | "done" | "error";
}

export interface MessageMetrics {
  ttftMs?: number;
  durationMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  tokensPerSec?: number;
  isLocal?: boolean;
}

export interface RagCitation {
  id: string;
  fileId: string;
  fileName: string;
  startLine: number;
  endLine: number;
  page?: number;
  score: number;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  thinkingMs?: number;
  attachments?: Attachment[];
  toolCalls?: ToolCallRecord[];
  ragCitations?: RagCitation[];
  metrics?: MessageMetrics;
  model?: string;
  effort?: EffortLevel;
  isCompactSummary?: boolean;
  compactedCount?: number;
  createdAt: number;
}

export interface ChatThread {
  id: string;
  title: string;
  projectId: string | null;
  forkedFromThreadId?: string;
  forkedFromMessageId?: string;
  model: string;
  effort: EffortLevel;
  megaThink: boolean;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface ProjectFile {
  id: string;
  name: string;
  path?: string;
  content: string;
  size: number;
  addedAt: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  files: ProjectFile[];
  ragEnabled?: boolean;
  folderPath?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ArtifactItem {
  id: string;
  identifier: string;
  title: string;
  kind: "html" | "svg" | "mermaid" | "markdown" | "code";
  language: string;
  content: string;
  version: number;
  messageId: string;
}

export interface McpServerConfig {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  disabled?: boolean;
}

export interface McpToolDef {
  serverName: string;
  name: string;
  fullName: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpServerStatus {
  name: string;
  command: string;
  args: string[];
  disabled: boolean;
  connected: boolean;
  error?: string;
  tools: McpToolDef[];
}

export type ExternalApiProtocol = "openai-compatible" | "anthropic" | "gemini";

export interface ExternalApiProvider {
  id: string;
  name: string;
  protocol: ExternalApiProtocol;
  baseUrl: string;
  models: string[];
  enabled: boolean;
  hasKey: boolean;
  keyHint?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ExternalApiProviderInput {
  id?: string;
  name: string;
  protocol: ExternalApiProtocol;
  baseUrl: string;
  apiKey?: string;
  clearApiKey?: boolean;
  models: string[];
  enabled?: boolean;
}

export interface ExternalApiTestInput {
  id?: string;
  protocol: ExternalApiProtocol;
  baseUrl: string;
  apiKey?: string;
}

export interface ExternalApiTestResult {
  ok: boolean;
  latencyMs: number;
  models: string[];
  error?: string;
}

export interface AppSettings {
  apiUrl: string;
  keyPath: string;
  modelsDir?: string;
  defaultModel: string;
  defaultEffort: EffortLevel;
  megaThink: boolean;
  workspaceDir: string;
  recentWorkspaces: string[];
  theme: AppTheme;
  language: AppLanguage;
  skillsRegistryRepo?: string;
  skillsRegistryBranch?: string;
  externalProviders?: ExternalApiProvider[];
}

export interface ApiHealth {
  gatewayReachable: boolean;
  upstreamReachable: boolean;
  models: string[];
  hasKey: boolean;
  error?: string;
}

export interface GpuTelemetry {
  id: number;
  vendor: "nvidia" | "amd" | "unknown";
  name: string;
  totalMb: number;
  usedMb: number;
  freeMb: number;
  utilPct?: number;
  tempC?: number;
}

export type HardwareFitBadge = "ideal" | "hybrid" | "cpu-moe" | "tight" | "insufficient";

export interface HardwareSnapshot {
  gpus: GpuTelemetry[];
  ramTotalGb: number;
  ramUsedGb: number;
  ramFreeGb: number;
  cpuCores: number;
  platform: string;
  arch: string;
  recommendations: Record<string, { badge: HardwareFitBadge; noteRu: string; noteEn: string }>;
  sampledAt: number;
}

export type NetworkAuditScope = "local" | "cloud" | "registry";

export interface NetworkAuditEntry {
  id: string;
  ts: number;
  host: string;
  path: string;
  method: string;
  scope: NetworkAuditScope;
  status?: number;
  bytesOut: number;
  model?: string;
}

export interface NetworkAuditSnapshot {
  localRequests: number;
  cloudRequests: number;
  cloudBytesOut: number;
  registryRequests: number;
  recent: NetworkAuditEntry[];
}

export interface ModelCatalogItem {
  id: string;
  name: string;
  family: string;
  quantLabel: string;
  hfRepo: string;
  filename: string;
  downloadUrl: string;
  sizeBytes: number;
  sha256: string;
  contextLabel: string;
  speedLabel: string;
  minVramGb: number;
  minRamGb: number;
  llamaCmd: string;
  ollamaCmd: string;
}

export interface ModelDownloadProgress {
  modelId: string;
  status: "downloading" | "verifying" | "done" | "cancelled" | "error";
  downloadedBytes: number;
  totalBytes: number;
  speedBps: number;
  etaSec?: number;
  localPath?: string;
  error?: string;
}

export interface ModelItemStatus extends ModelCatalogItem {
  installed: boolean;
  localPath?: string;
  localSizeBytes: number;
  partialBytes: number;
  activeProgress?: ModelDownloadProgress;
}

export interface CompareStreamEvent {
  compareId: string;
  slot: "a" | "b";
  type: "queued" | "routed" | "thinking_delta" | "text_delta" | "done" | "error";
  delta?: string;
  routedModel?: string;
  error?: string;
  metrics?: MessageMetrics;
}

export interface StreamEvent {
  streamId: string;
  threadId: string;
  type:
    | "thinking_delta"
    | "text_delta"
    | "tool_start"
    | "tool_result"
    | "routed"
    | "rag_citations"
    | "done"
    | "error";
  delta?: string;
  routedModel?: string;
  toolCall?: ToolCallRecord;
  ragCitations?: RagCitation[];
  metrics?: MessageMetrics;
  error?: string;
  usage?: { input_tokens: number; output_tokens: number };
}

export interface CodeFileNode {
  name: string;
  path: string;
  relPath: string;
  isDir: boolean;
  children?: CodeFileNode[];
}

export interface CodeFileDiff {
  path: string;
  status: string;
  added: number;
  removed: number;
  diff: string;
}

export type PermissionMode = "read-only" | "workspace-write" | "full-auto";

export interface WorkspaceInstructionsSnapshot {
  workspaceDir: string;
  repoPath: string;
  repoExists: boolean;
  repoContent: string;
  globalPath: string;
  globalExists: boolean;
  globalContent: string;
  combined: string;
}

export interface CheckpointSummary {
  id: string;
  runId: string;
  workspaceDir: string;
  prompt: string;
  mode: "git" | "snapshot";
  headSha?: string | null;
  fileCount: number;
  createdAt: number;
  rolledBackAt?: number;
}

export interface CheckpointRollbackResult {
  ok: boolean;
  restoredFiles: string[];
  deletedFiles: string[];
  error?: string;
}

export interface DiffReviewComment {
  id: string;
  filePath: string;
  lineNumber: number;
  side: "new" | "old";
  codeLine: string;
  comment: string;
  createdAt: number;
}

export type AutomationKind = "agent" | "shell";

export interface AutomationRunLog {
  id: string;
  startedAt: number;
  finishedAt: number;
  status: "done" | "error";
  exitCode?: number;
  output: string;
}

export interface AutomationRule {
  id: string;
  name: string;
  workspaceDir: string;
  kind: AutomationKind;
  prompt: string;
  intervalMinutes: number;
  modelSpec: string;
  permissionMode: PermissionMode;
  enabled: boolean;
  lastRunAt?: number;
  nextRunAt?: number;
  lastStatus?: "running" | "done" | "error";
  runs: AutomationRunLog[];
  createdAt: number;
  updatedAt: number;
}

export interface AutomationRuleInput {
  id?: string;
  name: string;
  workspaceDir: string;
  kind: AutomationKind;
  prompt: string;
  intervalMinutes: number;
  modelSpec?: string;
  permissionMode?: PermissionMode;
  enabled?: boolean;
}

export interface CompactThreadResult {
  thread: ChatThread | null;
  compactedCount: number;
  beforeTokens: number;
  afterTokens: number;
  usedFallback?: boolean;
  error?: string;
}

export interface CodeGitState {
  isGitRepo: boolean;
  mode?: "git" | "snapshot";
  branch: string;
  diffBase?: string;
  baseBranches?: string[];
  statusLines: string[];
  diff: string;
  files: CodeFileDiff[];
  totalAdded: number;
  totalRemoved: number;
  snapshotLimited?: boolean;
  canInitGit?: boolean;
}

export interface CodeRunToolStep {
  id: string;
  tool: string;
  title?: string;
  status: "running" | "completed" | "error";
  input?: Record<string, unknown>;
  output?: string;
  durationMs?: number;
}

export interface CodeRunRecord {
  id: string;
  prompt: string;
  modelSpec: string;
  effort: EffortLevel;
  megaThink: boolean;
  continueSession: boolean;
  worktree: boolean;
  permissionMode?: PermissionMode;
  checkpointId?: string;
  rolledBackAt?: number;
  files: string[];
  answer: string;
  thinking: string[];
  thinkingMs: number;
  tools: CodeRunToolStep[];
  errorText?: string;
  output: string;
  status: "running" | "done" | "error";
  exitCode?: number;
  startedAt: number;
  finishedAt?: number;
}

export interface CodeSession {
  id: string;
  title: string;
  workspaceDir: string;
  xallSessionId?: string;
  modelSpec: string;
  effort: EffortLevel;
  megaThink: boolean;
  worktree: boolean;
  permissionMode?: PermissionMode;
  runs: CodeRunRecord[];
  createdAt: number;
  updatedAt: number;
}

export interface CodeRunEvent {
  runId: string;
  type: "stdout" | "stderr" | "reasoning" | "tool" | "answer" | "session" | "exit" | "error";
  chunk?: string;
  exitCode?: number;
  thinkingMs?: number;
  toolStep?: CodeRunToolStep;
  sessionId?: string;
}

export interface ShellTaskEvent {
  taskId: string;
  type: "stdout" | "stderr" | "exit" | "error";
  chunk?: string;
  exitCode?: number;
}

export interface WorkspaceArtifactEntry {
  id: string;
  title: string;
  relPath: string;
  fullPath?: string;
  source: "repo" | "note";
  updatedAt: number;
  content?: string;
}

export interface SideQuestionRecord {
  id: string;
  workspaceDir: string;
  title: string;
  prompt: string;
  answer: string;
  thinking?: string;
  model: string;
  status: "loading" | "done" | "error";
  createdAt: number;
}

export interface SkillEntry {
  id: string;
  name: string;
  description: string;
  source: "global" | "repo";
  filePath: string;
  installedVersion?: string;
  installedRepo?: string;
}

export interface StoreCategory {
  id: string;
  name: { ru: string; en: string };
  description: { ru: string; en: string };
  icon?: string;
}

export interface StoreSkillFile {
  path: string;
  sha256: string;
  bytes: number;
}

export interface StoreSkillItem {
  id: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  version: string;
  featured?: boolean;
  path: string;
  totalBytes: number;
  files: StoreSkillFile[];
}

export interface StoreMarketplaceManifest {
  schemaVersion: number;
  name: string;
  repo: string;
  branch: string;
  updatedAt: string;
  categories: StoreCategory[];
  skills: StoreSkillItem[];
}

export interface InitialStatePayload {
  threads: ChatThread[];
  codeSessions: CodeSession[];
  projects: Project[];
  settings: AppSettings;
  isQuickMode: boolean;
  initialPrompt?: string;
}

export interface XaLLDesktopBridge {
  getInitialState(): Promise<InitialStatePayload>;
  getApiHealth(): Promise<ApiHealth>;
  saveSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  listExternalProviders(): Promise<ExternalApiProvider[]>;
  saveExternalProvider(input: ExternalApiProviderInput): Promise<ExternalApiProvider[]>;
  deleteExternalProvider(providerId: string): Promise<ExternalApiProvider[]>;
  testExternalProvider(input: ExternalApiTestInput): Promise<ExternalApiTestResult>;
  createThread(opts?: { projectId?: string | null; title?: string; model?: string; effort?: EffortLevel }): Promise<ChatThread>;
  updateThread(threadId: string, patch: Partial<Pick<ChatThread, "title" | "projectId" | "model" | "effort" | "megaThink">>): Promise<ChatThread | null>;
  forkThread(threadId: string, upToMessageId: string): Promise<ChatThread | null>;
  promoteCompareWinner(params: {
    prompt: string;
    answer: string;
    thinking?: string;
    model: string;
    effort: EffortLevel;
    metrics?: MessageMetrics;
    projectId?: string | null;
  }): Promise<ChatThread>;
  deleteThread(threadId: string): Promise<boolean>;
  deleteThreadArtifact(threadId: string, messageId: string, artifactId: string): Promise<ChatThread | null>;
  compareModels(params: {
    prompt: string;
    modelA: string;
    modelB: string;
    effort: EffortLevel;
    megaThink: boolean;
    projectId?: string | null;
  }): Promise<{ compareId: string; mode: "parallel" | "sequential" }>;
  stopCompare(compareId: string): Promise<void>;
  onCompareEvent(cb: (ev: CompareStreamEvent) => void): () => void;
  getHardwareSnapshot(): Promise<HardwareSnapshot>;
  getNetworkAudit(): Promise<NetworkAuditSnapshot>;
  clearNetworkAudit(): Promise<NetworkAuditSnapshot>;
  listOfficialModels(): Promise<{ modelsDir: string; models: ModelItemStatus[] }>;
  pickModelsDir(): Promise<string | null>;
  startModelDownload(modelId: string): Promise<ModelDownloadProgress>;
  cancelModelDownload(modelId: string): Promise<boolean>;
  deleteOfficialModel(modelId: string): Promise<boolean>;
  onModelDownloadEvent(cb: (ev: ModelDownloadProgress) => void): () => void;
  createCodeSession(opts?: {
    workspaceDir?: string;
    title?: string;
    modelSpec?: string;
    effort?: EffortLevel;
    megaThink?: boolean;
    worktree?: boolean;
    permissionMode?: PermissionMode;
  }): Promise<CodeSession>;
  updateCodeSession(
    sessionId: string,
    patch: Partial<
      Pick<
        CodeSession,
        | "title"
        | "workspaceDir"
        | "xallSessionId"
        | "modelSpec"
        | "effort"
        | "megaThink"
        | "worktree"
        | "permissionMode"
        | "runs"
      >
    >,
  ): Promise<CodeSession | null>;
  deleteCodeSession(sessionId: string): Promise<boolean>;
  compactThread(params: {
    threadId: string;
    keepRecent?: number;
    focusNote?: string;
  }): Promise<CompactThreadResult>;
  createProject(input: { name: string; description: string; systemPrompt: string }): Promise<Project>;
  updateProject(
    projectId: string,
    patch: Partial<Pick<Project, "name" | "description" | "systemPrompt" | "ragEnabled">>,
  ): Promise<Project | null>;
  deleteProject(projectId: string): Promise<boolean>;
  pickProjectFiles(projectId: string): Promise<Project | null>;
  pickProjectFolder(projectId: string): Promise<{ project: Project | null; addedCount: number; skippedCount: number }>;
  searchProjectRag(projectId: string, query: string, topK?: number): Promise<RagCitation[]>;
  removeProjectFile(projectId: string, fileId: string): Promise<Project | null>;
  sendMessage(params: {
    threadId: string;
    content: string;
    attachments?: Attachment[];
    model?: string;
    effort?: EffortLevel;
    megaThink?: boolean;
  }): Promise<{ streamId: string; userMessage: ChatMessage; assistantMessage: ChatMessage }>;
  stopStream(streamId: string): Promise<void>;
  onStreamEvent(cb: (ev: StreamEvent) => void): () => void;
  onQuickPromote(cb: (payload: { prompt: string; model: string; effort: EffortLevel }) => void): () => void;
  promoteQuickPrompt(payload: { prompt: string; model: string; effort: EffortLevel }): Promise<void>;
  closeQuickWindow(): Promise<void>;
  createArtifactPreview?(html: string): Promise<string>;
  releaseArtifactPreview?(url: string): Promise<void>;
  saveArtifactFile(defaultName: string, content: string): Promise<string | null>;
  listMcpServers(): Promise<{ configPath: string; servers: McpServerStatus[] }>;
  saveMcpServer(name: string, config: McpServerConfig): Promise<McpServerStatus[]>;
  removeMcpServer(name: string): Promise<McpServerStatus[]>;
  reloadMcpServers(): Promise<McpServerStatus[]>;
  pickWorkspaceDir(): Promise<string | null>;
  activateWorkspaceDir(dir: string): Promise<AppSettings>;
  getWorkspaceTree(dir: string): Promise<CodeFileNode[]>;
  readWorkspaceFile(filePath: string): Promise<{ content: string; truncated: boolean }>;
  getWorkspaceGit(dir: string, baseBranch?: string): Promise<CodeGitState>;
  discardWorkspaceFile(dir: string, relPath: string): Promise<{ ok: boolean; error?: string }>;
  resetWorkspaceBaseline(dir: string): Promise<CodeGitState>;
  initWorkspaceGit(dir: string): Promise<{ ok: boolean; error?: string }>;
  getWorkspaceInstructions(dir: string): Promise<WorkspaceInstructionsSnapshot>;
  saveWorkspaceInstructions(params: {
    dir: string;
    content: string;
    scope?: "repo" | "global";
  }): Promise<WorkspaceInstructionsSnapshot>;
  initWorkspaceInstructions(dir: string, save?: boolean): Promise<{
    draft: string;
    snapshot: WorkspaceInstructionsSnapshot;
  }>;
  listCheckpoints(dir: string): Promise<CheckpointSummary[]>;
  rollbackCheckpoint(dir: string, checkpointId: string): Promise<CheckpointRollbackResult>;
  listAutomations(workspaceDir?: string): Promise<AutomationRule[]>;
  saveAutomation(input: AutomationRuleInput): Promise<AutomationRule>;
  deleteAutomation(id: string): Promise<boolean>;
  runAutomationNow(id: string): Promise<AutomationRule | null>;
  onAutomationsChanged(cb: (rules: AutomationRule[]) => void): () => void;
  runCodeAgent(params: {
    dir: string;
    prompt: string;
    modelSpec: string;
    effort: EffortLevel;
    megaThink: boolean;
    files?: string[];
    sessionId?: string;
    continueSession?: boolean;
    worktree?: boolean;
    permissionMode?: PermissionMode;
  }): Promise<{ runId: string; checkpointId?: string; effectiveWorktree?: boolean; permissionMode: PermissionMode }>;
  stopCodeAgent(runId: string): Promise<void>;
  onCodeRunEvent(cb: (ev: CodeRunEvent) => void): () => void;
  runShellCommand(params: {
    dir: string;
    command: string;
    permissionMode?: PermissionMode;
  }): Promise<{ taskId: string | null }>;
  stopShellCommand(taskId: string): Promise<void>;
  onShellEvent(cb: (ev: ShellTaskEvent) => void): () => void;
  listWorkspaceArtifacts(dir: string): Promise<WorkspaceArtifactEntry[]>;
  saveWorkspaceNote(dir: string, title: string, content: string): Promise<WorkspaceArtifactEntry>;
  deleteWorkspaceNote(id: string, dir?: string): Promise<boolean>;
  listSideQuestions(dir: string): Promise<SideQuestionRecord[]>;
  askSideQuestion(params: { dir: string; prompt: string; model?: string }): Promise<SideQuestionRecord>;
  deleteSideQuestion(id: string): Promise<boolean>;
  listSkills(workspaceDir?: string): Promise<SkillEntry[]>;
  readSkill(skillId: string, workspaceDir?: string): Promise<{ content: string; skill: SkillEntry } | null>;
  fetchSkillStore(opts?: { force?: boolean }): Promise<StoreMarketplaceManifest>;
  previewStoreSkill(skillPath: string): Promise<{ content: string }>;
  installStoreSkill(params: {
    skill: StoreSkillItem;
    scope: SkillInstallScope;
    workspaceDir?: string;
  }): Promise<{ ok: boolean; installedDir?: string; error?: string }>;
  uninstallStoreSkill(params: {
    skillId: string;
    scope: SkillInstallScope;
    workspaceDir?: string;
  }): Promise<{ ok: boolean; error?: string }>;
  windowControl(action: "minimize" | "maximize" | "close"): Promise<void>;
}

export type QuickPrompt = { prompt: string; model: string; effort: EffortLevel };
export type QuickAppearance = Pick<AppSettings, "theme" | "language" | "defaultModel" | "defaultEffort">;

export interface QuickEntryBridge {
  submit(payload: QuickPrompt): Promise<void>;
  close(): Promise<void>;
  getAppearance(): Promise<QuickAppearance>;
}

declare global {
  interface Window {
    xallDesktop?: XaLLDesktopBridge;
    xallQuick?: QuickEntryBridge;
  }
}
