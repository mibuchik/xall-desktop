import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, protocol, session, shell, Tray, type IpcMainInvokeEvent } from "electron";
import {
  maskApiKey,
  parseExternalChatModelValue,
  parseExternalCodeModelSpec,
  slugifyProviderId,
} from "../src/lib/externalProviders";
import { ARTIFACT_CSP } from "../src/lib/artifacts";
import type {
  AppSettings,
  Attachment,
  AutomationRuleInput,
  ChatMessage,
  CompareStreamEvent,
  EffortLevel,
  ExternalApiProvider,
  ExternalApiProviderInput,
  ExternalApiTestInput,
  InitialStatePayload,
  McpServerConfig,
  MessageMetrics,
  PermissionMode,
  QuickPrompt,
  SkillInstallScope,
  StoreSkillItem,
} from "../src/lib/types";
import { normalizeEndpoint, normalizeProviderEndpoint, providerOrigin, sameProviderOrigin } from "./endpoints";
import { XaLLApiClient } from "./apiClient";
import { AutomationScheduler } from "./automations";
import { CheckpointManager } from "./checkpoints";
import {
  CodeAgentRunner,
  ShellTaskRunner,
  WorkspaceSnapshotTracker,
  discardWorkspaceFile,
  initWorkspaceGit,
  inspectWorkspaceGit,
  listInstalledSkills,
  readDirectoryTree,
  readSafeFile,
  readSkillContent,
} from "./codeRunner";
import { detectHardwareSnapshot } from "./hardwareTelemetry";
import { McpHost } from "./mcpHost";
import { defaultModelsDir, ModelDownloadManager } from "./modelManager";
import { NetworkAuditLog } from "./networkAudit";
import {
  formatHomeFullAutoApprovalDetail,
  normalizePermissionMode,
  resolvePermissionPlan,
} from "./permissionPolicy";
import {
  ProviderSecretsStore,
  syncExternalProvidersToXallConfig,
  syncLocalGatewayToXallConfig,
} from "./providerSecrets";
import { importProjectFolder, readProjectDocumentFile, searchProjectKnowledge } from "./ragIndex";
import { SkillStoreClient } from "./skillStore";
import { DesktopStore } from "./store";
import {
  generateInitialAgentsMd,
  readWorkspaceInstructions,
  saveWorkspaceInstructions,
} from "./workspaceMemory";
import { canonicalWorkspace } from "./workspacePolicy";
import { allowFrameNavigation, assertWindowSender } from "./windowSecurity";

const ARTIFACT_SCHEME = "xall-artifact";
protocol.registerSchemesAsPrivileged([{ scheme: ARTIFACT_SCHEME, privileges: { standard: true, secure: true } }]);
const artifactPreviews = new Map<string, string>();

// Native Wayland rendering on Linux (Niri / Sway / Hyprland / GNOME)
if (process.platform === "linux") {
  app.commandLine.appendSwitch("ozone-platform-hint", "auto");
  app.commandLine.appendSwitch("enable-features", "UseOzonePlatform,WaylandWindowDecorations");
}

const isDev = !app.isPackaged && Boolean(process.env.VITE_DEV_SERVER_URL);
const isSmokeTest = process.argv.includes("--smoke-exit");
const startedQuick = process.argv.includes("--quick");

const store = new DesktopStore();
const providerSecrets = new ProviderSecretsStore();
const networkAudit = new NetworkAuditLog();
const apiClient = new XaLLApiClient(providerSecrets, networkAudit);
const modelManager = new ModelDownloadManager({ audit: networkAudit });
const mcpHost = new McpHost();
const codeRunner = new CodeAgentRunner();
const shellRunner = new ShellTaskRunner();
const snapshotTracker = new WorkspaceSnapshotTracker();
const checkpointManager = new CheckpointManager();
const skillStore = new SkillStoreClient();
const activeCompareStreams = new Map<string, { streamIdA: string; streamIdB: string; aborted: boolean }>();

let mainWindow: BrowserWindow | null = null;
let quickWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let pendingQuickPrompt: QuickPrompt | null = null;
const approvedCodeRoots = new Set<string>();
const approvedHomeFullAutoRoots = new Set<string>();
const automationScheduler = new AutomationScheduler({
  store,
  onChange: (rules) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("automations:changed", rules);
    }
  },
});
const EFFORTS: readonly EffortLevel[] = ["ultra_low", "low", "advanced", "high", "mega", "ultra", "over_ultra"];

function appRoot(): string {
  return path.resolve(__dirname, "..");
}

function brandIconPath(size: 64 | 192 | 512 = 512): string {
  if (process.platform === "win32") {
    const ico = path.join(appRoot(), "assets", "brand", "xall-icon.ico");
    if (fs.existsSync(ico)) return ico;
  }
  return path.join(appRoot(), "assets", "brand", "png", `xall-icon-${size}.png`);
}

function rendererUrl(query?: string): string {
  const url = isDev && process.env.VITE_DEV_SERVER_URL
    ? new URL(process.env.VITE_DEV_SERVER_URL)
    : pathToFileURL(path.join(appRoot(), "dist", "index.html"));
  if (query) url.search = query;
  return url.href;
}

function hardenWebContents(win: BrowserWindow, expectedUrl: string, allowPreview: boolean): void {
  win.webContents.on("will-navigate", (event) => {
    if (event.url !== expectedUrl) event.preventDefault();
  });
  win.webContents.on("will-frame-navigate", (event) => {
    if (!allowFrameNavigation(event, win.webContents.mainFrame, expectedUrl, (url) => allowPreview && artifactPreviews.has(url))) {
      event.preventDefault();
    }
  });
  win.webContents.on("will-redirect", (event) => {
    if (!event.isMainFrame || event.url !== expectedUrl) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (allowPreview && /^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
}

function assertMainSender(event: IpcMainInvokeEvent): void {
  assertWindowSender(event, mainWindow?.webContents, rendererUrl());
}

function handleMain<Args extends unknown[], Result>(
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: Args) => Result,
): void {
  ipcMain.handle(channel, (event, ...args: Args) => {
    assertMainSender(event);
    return handler(event, ...args);
  });
}

function handleQuick<Args extends unknown[], Result>(
  channel: string,
  handler: (...args: Args) => Result,
): void {
  ipcMain.handle(channel, (event, ...args: Args) => {
    assertWindowSender(event, quickWindow?.webContents, rendererUrl("mode=quick"));
    return handler(...args);
  });
}

async function requireApproval(action: string, detail: string): Promise<void> {
  const owner = mainWindow;
  if (!owner || owner.isDestroyed()) throw new Error("Main window is unavailable");
  const { response } = await dialog.showMessageBox(owner, {
    type: "warning", title: "XaLL Desktop", message: action, detail,
    buttons: ["Cancel", "Allow"], defaultId: 0, cancelId: 0, noLink: true,
  });
  if (response !== 1 || isQuitting || owner.isDestroyed() || owner !== mainWindow ||
      owner.webContents.mainFrame.url !== rendererUrl()) throw new Error("Approval declined");
}

async function approveMcpLaunch(name: string, cfg: McpServerConfig): Promise<boolean> {
  try {
    await requireApproval("Launch this MCP server?", [
      `Server: ${name}`,
      `Executable: ${cfg.command}`,
      `Arguments: ${JSON.stringify(cfg.args ?? [])}`,
      `Configured environment variables: ${Object.keys(cfg.env ?? {}).join(", ") || "none"}`,
      "The executable runs with your local user permissions.",
    ].join("\n"));
    return true;
  } catch {
    return false;
  }
}

async function approveLegacyProvider(provider: ExternalApiProvider): Promise<void> {
  if (!providerSecrets.needsBinding(provider.id)) return;
  await requireApproval("Approve the destination for this saved API key?", [
    provider.name, providerOrigin(provider), provider.protocol,
    "This approval applies only to this provider and origin.",
  ].join("\n"));
  if (store.getExternalProvider(provider.id) !== provider) throw new Error("Provider changed during approval");
  if (providerSecrets.needsBinding(provider.id)) providerSecrets.bindKey(provider.id, provider);
}

function savedProviderForModel(model: string): ExternalApiProvider | undefined {
  const chatModel = parseExternalChatModelValue(model);
  const provider = chatModel
    ? store.getExternalProvider(chatModel.providerId)
    : parseExternalCodeModelSpec(model, store.listExternalProviders())?.provider;
  return provider?.enabled ? provider : undefined;
}

function optionalActiveWorkspace(requested?: string): string | undefined {
  if (!requested && !store.getSettings().workspaceDir) return undefined;
  return store.requireActiveWorkspace(requested || undefined);
}

function createMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return mainWindow;
  }

  const iconFile = brandIconPath(512);
  const win = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    title: "XaLL Desktop",
    backgroundColor: "#1c1b19",
    frame: false,
    show: false,
    icon: fs.existsSync(iconFile) ? iconFile : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: true,
    },
  });

  hardenWebContents(win, rendererUrl(), true);
  win.once("ready-to-show", () => {
    win.show();
    if (pendingQuickPrompt) {
      win.webContents.send("quick:promote-to-main", pendingQuickPrompt);
      pendingQuickPrompt = null;
    }
  });
  win.on("closed", () => {
    mainWindow = null;
    approvedCodeRoots.clear();
    approvedHomeFullAutoRoots.clear();
    artifactPreviews.clear();
  });

  void win.loadURL(rendererUrl());
  mainWindow = win;
  return win;
}

function createQuickWindow(): BrowserWindow {
  if (quickWindow && !quickWindow.isDestroyed()) {
    if (quickWindow.isVisible()) {
      quickWindow.hide();
    } else {
      quickWindow.center();
      quickWindow.show();
      quickWindow.focus();
    }
    return quickWindow;
  }

  const iconFile = brandIconPath(192);
  const win = new BrowserWindow({
    width: 720,
    height: 176,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    backgroundColor: "#242320",
    title: "XaLL Quick Entry",
    icon: fs.existsSync(iconFile) ? iconFile : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preloadQuick.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });

  hardenWebContents(win, rendererUrl("mode=quick"), false);
  win.once("ready-to-show", () => {
    win.center();
    win.show();
    win.focus();
  });
  win.on("blur", () => {
    if (!isQuitting && quickWindow && !quickWindow.isDestroyed()) {
      quickWindow.hide();
    }
  });
  win.on("closed", () => {
    quickWindow = null;
  });

  void win.loadURL(rendererUrl("mode=quick"));
  quickWindow = win;
  return win;
}

function setupTray(): void {
  if (tray) return;
  const iconFile = brandIconPath(64);
  if (!fs.existsSync(iconFile)) return;
  try {
    const img = nativeImage.createFromPath(iconFile).resize({ width: 22, height: 22 });
    tray = new Tray(img);
    tray.setToolTip("XaLL Desktop");
    const menu = Menu.buildFromTemplate([
      { label: "Open XaLL Desktop", click: () => createMainWindow() },
      { label: "Quick Entry", click: () => createQuickWindow() },
      { type: "separator" },
      {
        label: "Quit",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on("click", () => createMainWindow());
  } catch {
    // Tray optional on minimal Wayland sessions
  }
}

function registerIpcHandlers(): void {
  handleMain("app:get-initial-state", (): InitialStatePayload => {
    let threads = store.listThreads();
    if (threads.length === 0) {
      store.createThread();
      threads = store.listThreads();
    }
    let codeSessions = store.listCodeSessions();
    if (codeSessions.length === 0) {
      store.createCodeSession();
      codeSessions = store.listCodeSessions();
    }
    return {
      threads,
      codeSessions,
      projects: store.listProjects(),
      settings: store.getSettings(),
      isQuickMode: false,
    };
  });

  handleMain("app:get-api-health", () => apiClient.checkHealth(store.getGatewaySettings()));

  handleMain("app:save-settings", async (event, patch: Partial<AppSettings>) => {
    const current = store.getSettings();
    const safe: Partial<AppSettings> = {};
    if (patch.theme && ["warm-charcoal", "linear-graphite", "warm-paper", "system"].includes(patch.theme)) safe.theme = patch.theme;
    if (patch.language === "ru" || patch.language === "en") safe.language = patch.language;
    if (typeof patch.defaultModel === "string" && patch.defaultModel.length <= 512) safe.defaultModel = patch.defaultModel;
    if (patch.defaultEffort && EFFORTS.includes(patch.defaultEffort)) safe.defaultEffort = patch.defaultEffort;
    if (typeof patch.megaThink === "boolean") safe.megaThink = patch.megaThink;
    if (typeof patch.skillsRegistryRepo === "string") safe.skillsRegistryRepo = patch.skillsRegistryRepo;
    if (typeof patch.skillsRegistryBranch === "string") safe.skillsRegistryBranch = patch.skillsRegistryBranch;
    if (patch.apiUrl !== undefined || patch.keyPath !== undefined) {
      const apiUrl = normalizeEndpoint(patch.apiUrl ?? current.apiUrl);
      const keyPath = (patch.keyPath ?? current.keyPath).trim();
      if (keyPath && (!path.isAbsolute(keyPath) || /[\x00-\x1f\x7f]/.test(keyPath))) throw new Error("Use an absolute gateway key file path");
      if (keyPath && !store.hasGatewayApproval(apiUrl, keyPath)) {
        await requireApproval("Allow this gateway to read and use the selected key file?", `${new URL(apiUrl).origin}\nKey file: ${keyPath}`);
        assertMainSender(event);
        const latest = store.getSettings();
        if (latest.apiUrl !== current.apiUrl || latest.keyPath !== current.keyPath) throw new Error("Gateway settings changed during approval");
        store.saveGatewayApproval(apiUrl, keyPath);
      }
      safe.apiUrl = apiUrl;
      safe.keyPath = keyPath;
    }
    return store.updateSettings(safe);
  });

  handleMain("providers:list", () => store.listExternalProviders());

  handleMain("providers:save", async (event, input: ExternalApiProviderInput): Promise<ExternalApiProvider[]> => {
    const existingList = store.listExternalProviders();
    const existing = input.id ? existingList.find((p) => p.id === input.id) : undefined;
    const id = existing
      ? existing.id
      : slugifyProviderId(
          input.name,
          new Set(existingList.map((p) => p.id)),
        );
    const now = Date.now();
    const cleanModels = Array.from(
      new Set((input.models || []).map((m) => m.trim()).filter(Boolean)),
    );

    const endpoint = { protocol: input.protocol, baseUrl: normalizeProviderEndpoint(input.baseUrl, input.protocol) };
    const cleanKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
    let hasKey = providerSecrets.hasStoredKey(id);
    let keyHint = existing?.keyHint;
    if (input.clearApiKey === true) {
      providerSecrets.deleteKey(id);
      hasKey = false;
      keyHint = undefined;
    } else if (cleanKey) {
      providerSecrets.setKey(id, cleanKey, endpoint);
      hasKey = true;
      keyHint = maskApiKey(cleanKey);
    } else if (hasKey) {
      if (!existing || !sameProviderOrigin(existing, endpoint)) {
        throw new Error("Enter a new key or clear the saved key before changing provider origin or protocol");
      }
      await approveLegacyProvider(existing);
      assertMainSender(event);
      if (store.getExternalProvider(id) !== existing) throw new Error("Provider changed during approval");
    }

    const record: ExternalApiProvider = {
      id,
      name: input.name.trim() || "Custom API",
      ...endpoint,
      models: cleanModels,
      enabled: typeof input.enabled === "boolean" ? input.enabled : existing?.enabled ?? true,
      hasKey,
      keyHint,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const next = store.upsertExternalProvider(record);
    try {
      syncExternalProvidersToXallConfig(next);
    } catch {
      // Non-fatal if xall CLI config is absent
    }
    return next;
  });

  handleMain("providers:delete", (_ev, providerId: string): ExternalApiProvider[] => {
    providerSecrets.deleteKey(providerId);
    const next = store.deleteExternalProvider(providerId);
    try {
      syncExternalProvidersToXallConfig(next);
    } catch {
      // Non-fatal if xall CLI config is absent
    }
    return next;
  });

  handleMain("providers:test", async (event, input: ExternalApiTestInput) => {
    const saved = input.id ? store.getExternalProvider(input.id) : undefined;
    try {
      if (!input.apiKey?.trim() && saved && sameProviderOrigin(input, saved)) await approveLegacyProvider(saved);
      assertMainSender(event);
      if (saved && store.getExternalProvider(saved.id) !== saved) throw new Error("Provider changed during approval");
      return await apiClient.testExternalProvider(input, saved);
    } catch (error) {
      return { ok: false, latencyMs: 0, models: [], error: error instanceof Error ? error.message : String(error) };
    }
  });

  handleMain(
    "thread:create",
    (_ev, opts?: { projectId?: string | null; title?: string; model?: string; effort?: EffortLevel }) =>
      store.createThread(opts),
  );
  handleMain("thread:update", (_ev, threadId: string, patch: Parameters<DesktopStore["updateThread"]>[1]) => store.updateThread(threadId, patch));
  handleMain("thread:fork", (_ev, threadId: string, upToMessageId: string) =>
    store.forkThread(threadId, upToMessageId),
  );
  handleMain(
    "thread:compact",
    async (
      event,
      params: { threadId: string; keepRecent?: number; focusNote?: string },
    ) => {
      const thread = store.getThread(params.threadId);
      if (!thread) {
        return { thread: null, compactedCount: 0, beforeTokens: 0, afterTokens: 0, error: "Thread not found" };
      }
      if (thread.messages.length <= 2) {
        return { thread, compactedCount: 0, beforeTokens: 0, afterTokens: 0 };
      }
      const keepRecent = Math.max(1, Math.min(8, Number(params.keepRecent) || 4));
      const splitAt = Math.max(1, thread.messages.length - Math.min(keepRecent, thread.messages.length - 2));
      const olderMessages = thread.messages.slice(0, splitAt);
      const provider = savedProviderForModel(thread.model);
      if (provider) {
        try { await approveLegacyProvider(provider); } catch { /* unbound key falls back locally */ }
      }
      assertMainSender(event);
      const settings = store.getGatewaySettings();
      const { summary, usedFallback } = await apiClient.summarizeForCompaction({
        settings,
        model: thread.model,
        messages: olderMessages,
        focusNote: params.focusNote,
        language: settings.language,
      });
      const compacted = store.compactThread(thread.id, summary, keepRecent);
      return { ...compacted, usedFallback };
    },
  );
  handleMain(
    "thread:promote-compare",
    (
      _ev,
      params: {
        prompt: string;
        answer: string;
        thinking?: string;
        model: string;
        effort: EffortLevel;
        metrics?: MessageMetrics;
        projectId?: string | null;
      },
    ) => store.promoteCompareWinner(params),
  );
  handleMain("thread:delete", (_ev, threadId: string) => store.deleteThread(threadId));
  handleMain(
    "thread:delete-artifact",
    (_ev, threadId: string, messageId: string, artifactId: string) =>
      store.deleteThreadArtifact(threadId, messageId, artifactId),
  );

  handleMain(
    "compare:start",
    async (
      event,
      params: {
        prompt: string;
        modelA: string;
        modelB: string;
        effort: EffortLevel;
        megaThink: boolean;
        projectId?: string | null;
      },
    ) => {
      if (!params.prompt || !params.prompt.trim()) throw new Error("Prompt is required for comparison");
      if (!EFFORTS.includes(params.effort)) throw new Error("Invalid effort level");
      const provA = savedProviderForModel(params.modelA);
      const provB = savedProviderForModel(params.modelB);
      if (provA) {
        try { await approveLegacyProvider(provA); } catch { /* unbound key stays unavailable */ }
      }
      if (provB && provB !== provA) {
        try { await approveLegacyProvider(provB); } catch { /* unbound key stays unavailable */ }
      }
      assertMainSender(event);

      const compareId = `cmp_${crypto.randomBytes(6).toString("hex")}`;
      const streamIdA = `${compareId}_a`;
      const streamIdB = `${compareId}_b`;
      const bothLocal = !provA && !provB;
      const mode: "parallel" | "sequential" = bothLocal ? "sequential" : "parallel";
      const state = { streamIdA, streamIdB, aborted: false };
      activeCompareStreams.set(compareId, state);

      const settings = store.getGatewaySettings();
      const project = params.projectId ? store.getProject(params.projectId) : undefined;
      const sender = event.sender;
      const history: ChatMessage[] = [
        {
          id: `cmp_u_${crypto.randomBytes(4).toString("hex")}`,
          role: "user",
          content: params.prompt,
          createdAt: Date.now(),
        },
      ];

      const sendCompare = (ev: CompareStreamEvent) => {
        if (!sender.isDestroyed()) sender.send("compare:event", ev);
      };

      const runSlot = async (slot: "a" | "b", streamId: string, model: string) => {
        if (state.aborted) return;
        try {
          await apiClient.streamConversation({
            streamId,
            threadId: compareId,
            settings,
            model,
            effort: params.effort,
            megaThink: params.megaThink,
            history,
            project,
            onEvent: (ev) => {
              if (ev.type === "routed" || ev.type === "thinking_delta" || ev.type === "text_delta" || ev.type === "done" || ev.type === "error") {
                sendCompare({
                  compareId,
                  slot,
                  type: ev.type,
                  delta: ev.delta,
                  routedModel: ev.routedModel,
                  error: ev.error,
                  metrics: ev.metrics,
                });
              }
            },
          });
        } catch {
          // Error already emitted via onEvent
        }
      };

      if (mode === "sequential") {
        sendCompare({ compareId, slot: "b", type: "queued" });
        void (async () => {
          try {
            await runSlot("a", streamIdA, params.modelA);
            if (!state.aborted) {
              await runSlot("b", streamIdB, params.modelB);
            }
          } finally {
            activeCompareStreams.delete(compareId);
          }
        })();
      } else {
        void Promise.allSettled([
          runSlot("a", streamIdA, params.modelA),
          runSlot("b", streamIdB, params.modelB),
        ]).finally(() => {
          activeCompareStreams.delete(compareId);
        });
      }

      return { compareId, mode };
    },
  );

  handleMain("compare:stop", (_ev, compareId: string) => {
    const state = activeCompareStreams.get(compareId);
    if (!state) return;
    state.aborted = true;
    apiClient.stopStream(state.streamIdA);
    apiClient.stopStream(state.streamIdB);
    activeCompareStreams.delete(compareId);
  });

  handleMain("hardware:snapshot", () => detectHardwareSnapshot());
  handleMain("audit:get", () => networkAudit.snapshot());
  handleMain("audit:clear", () => {
    networkAudit.clear();
    return networkAudit.snapshot();
  });

  handleMain("models:list", () => {
    const modelsDir = store.getSettings().modelsDir || defaultModelsDir();
    return { modelsDir, models: modelManager.listStatuses(modelsDir) };
  });

  handleMain("models:pick-dir", async (event) => {
    const owner = mainWindow ?? undefined;
    const opts: Electron.OpenDialogOptions = {
      title: "Select Local GGUF Models Folder",
      properties: ["openDirectory", "createDirectory"],
    };
    const res = owner ? await dialog.showOpenDialog(owner, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return null;
    assertMainSender(event);
    const chosen = canonicalWorkspace(res.filePaths[0]);
    store.updateSettings({ modelsDir: chosen });
    return chosen;
  });

  handleMain("models:download", async (event, modelId: string) => {
    const modelsDir = store.getSettings().modelsDir || defaultModelsDir();
    const sender = event.sender;
    return await modelManager.startDownload(modelId, modelsDir, (progress) => {
      if (!sender.isDestroyed()) {
        sender.send("models:progress", progress);
      }
    });
  });

  handleMain("models:cancel", (_ev, modelId: string) => modelManager.cancelDownload(modelId));

  handleMain("models:delete", async (event, modelId: string) => {
    const modelsDir = store.getSettings().modelsDir || defaultModelsDir();
    const item = modelManager.getCatalog().find((m) => m.id === modelId);
    if (!item) return false;
    await requireApproval("Delete downloaded local GGUF model?", `${item.name} (${item.filename})\nFolder: ${modelsDir}`);
    assertMainSender(event);
    return modelManager.deleteModel(modelId, modelsDir);
  });

  handleMain("code-session:create", (_ev, opts?: Parameters<DesktopStore["createCodeSession"]>[0]) =>
    store.createCodeSession(opts ? { ...opts, workspaceDir: opts.workspaceDir ? store.requireActiveWorkspace(opts.workspaceDir) : undefined } : undefined));
  handleMain("code-session:update", (_ev, sessionId: string, patch: Parameters<DesktopStore["updateCodeSession"]>[1]) =>
    store.updateCodeSession(sessionId, patch.workspaceDir && patch.workspaceDir !== store.getCodeSession(sessionId)?.workspaceDir
      ? { ...patch, workspaceDir: store.requireActiveWorkspace(patch.workspaceDir) }
      : patch),
  );
  handleMain("code-session:delete", (_ev, sessionId: string) => store.deleteCodeSession(sessionId));

  handleMain("project:create", (_ev, input: { name: string; description: string; systemPrompt: string }) =>
    store.createProject(input),
  );
  handleMain("project:update", (_ev, projectId: string, patch: Parameters<DesktopStore["updateProject"]>[1]) => store.updateProject(projectId, patch));
  handleMain("project:delete", (_ev, projectId: string) => store.deleteProject(projectId));

  handleMain("project:pick-files", async (event, projectId: string) => {
    const owner = mainWindow ?? undefined;
    const openOpts: Electron.OpenDialogOptions = {
      title: "Attach Project Knowledge Files (Markdown, Code, PDF)",
      properties: ["openFile", "multiSelections"],
      filters: [
        {
          name: "Documents, PDF & Code",
          extensions: [
            "pdf",
            "md",
            "txt",
            "json",
            "yaml",
            "yml",
            "toml",
            "ts",
            "tsx",
            "js",
            "jsx",
            "py",
            "rs",
            "go",
            "java",
            "c",
            "cpp",
            "h",
            "css",
            "html",
            "sql",
            "sh",
          ],
        },
        { name: "All Files", extensions: ["*"] },
      ],
    };
    const res = owner ? await dialog.showOpenDialog(owner, openOpts) : await dialog.showOpenDialog(openOpts);
    if (res.canceled || res.filePaths.length === 0) return store.getProject(projectId) || null;
    assertMainSender(event);
    const files: Array<{ name: string; path: string; content: string; size: number }> = [];
    for (const fp of res.filePaths) {
      try {
        const doc = await readProjectDocumentFile(fp);
        if (doc) {
          files.push({
            name: doc.name,
            path: fp,
            content: doc.content,
            size: doc.size,
          });
        }
      } catch {
        // Fallback for non-PDF plain text files via readSafeFile
        try {
          const { content } = readSafeFile(canonicalWorkspace(path.dirname(fp)), path.basename(fp), 128_000);
          files.push({
            name: path.basename(fp),
            path: fp,
            content,
            size: Buffer.byteLength(content, "utf-8"),
          });
        } catch {
          // ignore unreadable file
        }
      }
    }
    return files.length > 0 ? store.addProjectFiles(projectId, files) : store.getProject(projectId) || null;
  });

  handleMain("project:pick-folder", async (event, projectId: string) => {
    const owner = mainWindow ?? undefined;
    const openOpts: Electron.OpenDialogOptions = {
      title: "Index Local Folder into Project Knowledge Base (RAG)",
      properties: ["openDirectory"],
    };
    const res = owner ? await dialog.showOpenDialog(owner, openOpts) : await dialog.showOpenDialog(openOpts);
    if (res.canceled || res.filePaths.length === 0) {
      return { project: store.getProject(projectId) || null, addedCount: 0, skippedCount: 0 };
    }
    assertMainSender(event);
    const imported = await importProjectFolder(res.filePaths[0]);
    store.updateProject(projectId, { folderPath: imported.canonicalDir, ragEnabled: true });
    const updated = imported.files.length > 0
      ? store.addProjectFiles(projectId, imported.files)
      : store.getProject(projectId) || null;
    return { project: updated, addedCount: imported.files.length, skippedCount: imported.skippedCount };
  });

  handleMain("project:search-rag", (_ev, projectId: string, query: string, topK = 5) => {
    const proj = store.getProject(projectId);
    if (!proj) return [];
    return searchProjectKnowledge(proj.files, query, Math.min(12, Math.max(1, Number(topK) || 5)));
  });

  handleMain("project:remove-file", (_ev, projectId: string, fileId: string) =>
    store.removeProjectFile(projectId, fileId),
  );

  handleMain(
    "chat:send",
    async (
      event,
      params: {
        threadId: string;
        content: string;
        attachments?: Attachment[];
        model?: string;
        effort?: EffortLevel;
        megaThink?: boolean;
      },
    ) => {
      const thread = store.getThread(params.threadId);
      if (!thread) {
        throw new Error(`Thread '${params.threadId}' not found`);
      }

      const model = params.model || thread.model;
      const effort = params.effort || thread.effort;
      const megaThink = params.megaThink ?? thread.megaThink;
      const provider = savedProviderForModel(model);
      if (provider) {
        try { await approveLegacyProvider(provider); } catch { /* An unbound key remains unavailable. */ }
      }
      assertMainSender(event);
      store.updateThread(thread.id, { model, effort, megaThink });

      const userMessage: ChatMessage = {
        id: `msg_${crypto.randomBytes(6).toString("hex")}`,
        role: "user",
        content: params.content,
        attachments: params.attachments,
        createdAt: Date.now(),
      };
      store.appendMessage(thread.id, userMessage);

      const historySnapshot = [...(store.getThread(thread.id)?.messages || [])];
      const assistantMessage: ChatMessage = {
        id: `msg_${crypto.randomBytes(6).toString("hex")}`,
        role: "assistant",
        content: "",
        thinking: "",
        model,
        effort,
        createdAt: Date.now(),
      };
      store.appendMessage(thread.id, assistantMessage);

      const streamId = `str_${crypto.randomBytes(6).toString("hex")}`;
      const project = thread.projectId ? store.getProject(thread.projectId) : undefined;
      const settings = store.getGatewaySettings();
      const sender = event.sender;

      let thinkingStartedAt: number | null = null;
      let thinkingEndedAt: number | null = null;

      void apiClient
        .streamConversation({
          streamId,
          threadId: thread.id,
          settings,
          model,
          effort,
          megaThink,
          history: historySnapshot,
          project,
          onEvent: (ev) => {
            if (ev.type === "thinking_delta" && thinkingStartedAt === null) {
              thinkingStartedAt = Date.now();
            }
            if (ev.type === "text_delta" && thinkingStartedAt !== null && thinkingEndedAt === null) {
              thinkingEndedAt = Date.now();
            }
            if (!sender.isDestroyed()) {
              sender.send("chat:stream-event", ev);
            }
          },
        })
        .then((finalRes) => {
          const thinkingMs =
            thinkingStartedAt !== null ? Math.max(200, (thinkingEndedAt || Date.now()) - thinkingStartedAt) : undefined;
          store.updateMessage(thread.id, assistantMessage.id, {
            content: finalRes.content,
            thinking: finalRes.thinking || undefined,
            thinkingMs,
            toolCalls: finalRes.toolCalls.length > 0 ? finalRes.toolCalls : undefined,
            ragCitations: finalRes.ragCitations && finalRes.ragCitations.length > 0 ? finalRes.ragCitations : undefined,
            metrics: finalRes.metrics,
            model: finalRes.routedModel || model,
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          store.updateMessage(thread.id, assistantMessage.id, {
            content: `Error: ${msg}`,
          });
        });

      return { streamId, userMessage, assistantMessage };
    },
  );

  handleMain("chat:stop", (_ev, streamId: string) => {
    apiClient.stopStream(streamId);
  });

  handleQuick("quick:appearance", () => {
    const { theme, language, defaultModel, defaultEffort } = store.getSettings();
    return { theme, language, defaultModel, defaultEffort };
  });
  handleQuick(
    "quick:promote",
    (input: QuickPrompt) => {
      if (!input || typeof input.prompt !== "string" || !input.prompt.trim() || input.prompt.length > 100_000 ||
          typeof input.model !== "string" || input.model.length > 512 ||
          !EFFORTS.includes(input.effort)) {
        throw new Error("Invalid Quick Entry prompt");
      }
      const payload: QuickPrompt = { prompt: input.prompt, model: input.model, effort: input.effort };
      if (quickWindow && !quickWindow.isDestroyed()) {
        quickWindow.hide();
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send("quick:promote-to-main", payload);
      } else {
        pendingQuickPrompt = payload;
        createMainWindow();
      }
    },
  );

  handleQuick("quick:close", () => {
    if (quickWindow && !quickWindow.isDestroyed()) {
      quickWindow.hide();
    }
  });

  handleMain("artifact:preview", (_event, html: string) => {
    if (typeof html !== "string" || Buffer.byteLength(html) > 2_000_000) throw new Error("Artifact is too large to preview");
    if (artifactPreviews.size >= 8) {
      const oldest = artifactPreviews.keys().next().value;
      if (oldest) artifactPreviews.delete(oldest);
    }
    const url = `${ARTIFACT_SCHEME}://preview/${crypto.randomUUID()}`;
    artifactPreviews.set(url, html);
    return url;
  });
  handleMain("artifact:release-preview", (_event, url: string) => { artifactPreviews.delete(url); });

  handleMain("artifact:save-file", async (event, defaultName: string, content: string) => {
    const owner = mainWindow ?? undefined;
    const saveOpts: Electron.SaveDialogOptions = {
      title: "Save Artifact",
      defaultPath: defaultName,
    };
    const res = owner ? await dialog.showSaveDialog(owner, saveOpts) : await dialog.showSaveDialog(saveOpts);
    if (res.canceled || !res.filePath) return null;
    assertMainSender(event);
    fs.writeFileSync(res.filePath, content, "utf-8");
    return res.filePath;
  });

  handleMain("mcp:list", () => ({
    configPath: mcpHost.configPath,
    servers: mcpHost.listStatus(),
  }));
  handleMain("mcp:save", (_ev, name: string, cfg: McpServerConfig) => mcpHost.upsertServer(name, cfg, approveMcpLaunch));
  handleMain("mcp:remove", (_ev, name: string) => mcpHost.removeServer(name));
  handleMain("mcp:reload", () => mcpHost.reloadAll(approveMcpLaunch));

  handleMain("code:pick-dir", async (event) => {
    const owner = mainWindow ?? undefined;
    const dirOpts: Electron.OpenDialogOptions = {
      title: "Select Project Folder",
      properties: ["openDirectory"],
    };
    const res = owner ? await dialog.showOpenDialog(owner, dirOpts) : await dialog.showOpenDialog(dirOpts);
    if (res.canceled || res.filePaths.length === 0) return null;
    assertMainSender(event);
    return store.selectWorkspace(res.filePaths[0]);
  });
  handleMain("code:activate-dir", (_ev, dir: string) => store.activateWorkspace(dir));

  handleMain("code:tree", (_ev, dir: string) => (dir ? readDirectoryTree(store.requireActiveWorkspace(dir)) : []));
  handleMain("code:read-file", (_ev, filePath: string) => readSafeFile(store.requireActiveWorkspace(), filePath));
  handleMain("code:git", (_ev, dir: string, baseBranch?: string) =>
    dir
      ? inspectWorkspaceGit(store.requireActiveWorkspace(dir), snapshotTracker, baseBranch)
      : {
          isGitRepo: false,
          mode: "snapshot" as const,
          branch: "",
          statusLines: [],
          diff: "",
          files: [],
          totalAdded: 0,
          totalRemoved: 0,
          canInitGit: false,
        },
  );
  handleMain("code:discard-file", (_ev, dir: string, relPath: string) =>
    discardWorkspaceFile(store.requireActiveWorkspace(dir), relPath, snapshotTracker),
  );
  handleMain("code:reset-baseline", (_ev, dir: string) => {
    snapshotTracker.resetBaseline(store.requireActiveWorkspace(dir));
    return inspectWorkspaceGit(store.requireActiveWorkspace(dir), snapshotTracker);
  });
  handleMain("code:init-git", (_ev, dir: string) => initWorkspaceGit(store.requireActiveWorkspace(dir), snapshotTracker));

  handleMain("code:instructions-get", (_ev, dir: string) => {
    const active = dir ? store.requireActiveWorkspace(dir) : "";
    return readWorkspaceInstructions(active);
  });
  handleMain(
    "code:instructions-save",
    (_ev, params: { dir: string; content: string; scope?: "repo" | "global" }) => {
      const scope = params.scope === "global" ? "global" : "repo";
      const active = scope === "repo"
        ? store.requireActiveWorkspace(params.dir)
        : (params.dir ? store.requireActiveWorkspace(params.dir) : "");
      return saveWorkspaceInstructions(active, params.content, scope);
    },
  );
  handleMain("code:instructions-init", (_ev, dir: string, save = false) => {
    const active = store.requireActiveWorkspace(dir);
    const draft = generateInitialAgentsMd(active);
    const snapshot = save
      ? saveWorkspaceInstructions(active, draft, "repo")
      : readWorkspaceInstructions(active);
    return { draft, snapshot };
  });

  handleMain("code:checkpoints-list", (_ev, dir: string) =>
    dir ? checkpointManager.list(store.requireActiveWorkspace(dir)) : [],
  );
  handleMain("code:checkpoint-rollback", async (event, dir: string, checkpointId: string) => {
    const active = store.requireActiveWorkspace(dir);
    const ckpt = checkpointManager.list(active).find((c) => c.id === checkpointId);
    if (!ckpt) {
      return { ok: false, restoredFiles: [], deletedFiles: [], error: "Checkpoint not found." };
    }
    try {
      await requireApproval(
        "Rollback workspace files to this checkpoint?",
        `Workspace: ${active}\nCheckpoint before: "${ckpt.prompt}"\nMode: ${ckpt.mode}\n\nAny file edits made after this checkpoint will be reverted.`,
      );
    } catch {
      return { ok: false, restoredFiles: [], deletedFiles: [], error: "Rollback cancelled by user." };
    }
    assertMainSender(event);
    store.requireActiveWorkspace(active);
    const res = await checkpointManager.rollback(active, checkpointId);
    if (res.ok) {
      snapshotTracker.resetBaseline(active);
    }
    return res;
  });

  handleMain("automations:list", (_ev, workspaceDir?: string) => {
    const dir = workspaceDir ? store.requireActiveWorkspace(workspaceDir) : undefined;
    return store.listAutomations(dir);
  });
  handleMain("automations:save", async (event, input: AutomationRuleInput) => {
    const dir = store.requireActiveWorkspace(input.workspaceDir);
    if (!input.prompt || !input.prompt.trim()) {
      throw new Error("Automation prompt or command is required");
    }
    const existing = input.id ? store.getAutomation(input.id) : undefined;
    const willEnable = input.enabled ?? existing?.enabled ?? false;
    const needsApproval =
      willEnable &&
      (!existing ||
        !existing.enabled ||
        existing.prompt !== input.prompt.trim() ||
        existing.kind !== input.kind ||
        existing.workspaceDir !== dir);
    if (needsApproval) {
      await requireApproval(
        "Enable scheduled local automation?",
        [
          `Name: ${input.name || "Local Automation"}`,
          `Workspace: ${dir}`,
          `Type: ${input.kind === "shell" ? "Shell command" : "XaLL Code Agent"}`,
          `Interval: every ${Math.max(1, Math.round(input.intervalMinutes || 60))} min`,
          `Permission mode: ${normalizePermissionMode(input.permissionMode)}`,
          "",
          input.prompt.trim().slice(0, 600),
        ].join("\n"),
      );
    }
    assertMainSender(event);
    store.requireActiveWorkspace(dir);
    const saved = store.upsertAutomation({
      ...input,
      workspaceDir: dir,
      permissionMode: normalizePermissionMode(input.permissionMode),
    });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("automations:changed", store.listAutomations());
    }
    return saved;
  });
  handleMain("automations:delete", (_ev, id: string) => {
    const ok = store.deleteAutomation(id);
    if (ok && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("automations:changed", store.listAutomations());
    }
    return ok;
  });
  handleMain("automations:run-now", async (event, id: string) => {
    const existing = store.getAutomation(id);
    if (!existing) return null;
    store.requireActiveWorkspace(existing.workspaceDir);
    if (!existing.enabled) {
      await requireApproval(
        "Run disabled automation once?",
        `Name: ${existing.name}\nWorkspace: ${existing.workspaceDir}\n\n${existing.prompt.slice(0, 600)}`,
      );
    }
    assertMainSender(event);
    return await automationScheduler.runNow(id);
  });

  handleMain(
    "code:run",
    async (
      event,
      params: {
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
      },
    ) => {
      const dir = store.requireActiveWorkspace(params.dir);
      if (typeof params.prompt !== "string" || !params.prompt.trim() || params.prompt.length > 100_000 || params.prompt.includes("\0") ||
          typeof params.modelSpec !== "string" || !/^[A-Za-z0-9][^\s\x00-\x1f\x7f]{0,511}$/.test(params.modelSpec) ||
          !EFFORTS.includes(params.effort) || (params.sessionId != null && !/^[A-Za-z0-9][a-zA-Z0-9_-]{0,255}$/.test(params.sessionId)) ||
          (params.files != null && (!Array.isArray(params.files) || params.files.length > 128 || params.files.some((file) => typeof file !== "string" || file.length > 4096)))) {
        throw new Error("Invalid Code agent request");
      }
      const isGitRepo = fs.existsSync(path.join(dir, ".git"));
      const plan = resolvePermissionPlan({
        mode: params.permissionMode,
        dir,
        isGitRepo,
        requestedWorktree: params.worktree,
      });

      if (plan.requiresHomeFullAutoApproval && !approvedHomeFullAutoRoots.has(dir)) {
        await requireApproval(
          "Allow Full-Auto mode in your Home directory (~)?",
          formatHomeFullAutoApprovalDetail(dir),
        );
        assertMainSender(event);
        store.requireActiveWorkspace(dir);
        approvedHomeFullAutoRoots.add(dir);
        approvedCodeRoots.add(dir);
      } else if (!approvedCodeRoots.has(dir)) {
        await requireApproval(
          "Allow the Code agent to run in this workspace?",
          `${dir}\nMode: ${plan.mode}\nThe local CLI can run commands with your user permissions. This approval lasts until you close the main window.`,
        );
        assertMainSender(event);
        store.requireActiveWorkspace(dir);
        approvedCodeRoots.add(dir);
      }
      const provider = savedProviderForModel(params.modelSpec);
      if (provider) await approveLegacyProvider(provider);
      assertMainSender(event);
      store.requireActiveWorkspace(dir);
      if (params.files?.length) snapshotTracker.trackFiles(dir, params.files);
      else snapshotTracker.ensureBaseline(dir);

      const runId = `run_${crypto.randomBytes(6).toString("hex")}`;
      let checkpointId: string | undefined;
      if (plan.allowCheckpoints) {
        const ckpt = await checkpointManager.captureBeforeRun({
          dir,
          runId,
          prompt: params.prompt,
        });
        checkpointId = ckpt?.id;
      }

      const instructions = readWorkspaceInstructions(dir);
      const worktreeRepoPrefix =
        plan.effectiveWorktree && instructions.repoExists && instructions.repoContent.trim()
          ? `[Workspace Instructions (${instructions.repoPath})]\n${instructions.repoContent.trim()}`
          : undefined;
      const sender = event.sender;
      const extProviders = store.listExternalProviders();
      const extraEnv = providerSecrets.buildCodeEnvOverrides(extProviders, params.modelSpec);
      if (provider) {
        syncExternalProvidersToXallConfig(extProviders);
      } else {
        const gw = store.getGatewaySettings();
        try {
          syncLocalGatewayToXallConfig(gw.apiUrl, gw.keyPath);
        } catch {
          // Non-fatal if CLI config does not exist yet
        }
      }
      codeRunner.startRun({
        ...params,
        runId,
        dir,
        worktree: plan.effectiveWorktree,
        agent: plan.cliAgent,
        systemPrefix: worktreeRepoPrefix,
        policyGuard: plan.promptGuard,
        extraEnv,
        onEvent: (ev) => {
          if (!sender.isDestroyed()) {
            sender.send("code:run-event", ev);
          }
        },
      });
      return {
        runId,
        checkpointId,
        effectiveWorktree: plan.effectiveWorktree,
        permissionMode: plan.mode,
      };
    },
  );
  handleMain("code:stop", (_ev, runId: string) => {
    codeRunner.stopRun(runId);
  });

  handleMain("code:shell-run", async (event, params: { dir: string; command: string; permissionMode?: PermissionMode }) => {
    const dir = store.requireActiveWorkspace(params.dir);
    if (normalizePermissionMode(params.permissionMode) === "read-only") {
      throw new Error("Shell commands are blocked in Read-Only permission mode.");
    }
    if (typeof params.command !== "string" || !params.command.trim() || params.command.length > 4096 ||
        /[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(params.command)) throw new Error("Invalid shell command");
    try {
      await requireApproval("Run this shell command?", `Workspace: ${dir}\n\n${params.command}`);
    } catch {
      return { taskId: null };
    }
    assertMainSender(event);
    store.requireActiveWorkspace(dir);
    const taskId = `sh_${crypto.randomBytes(6).toString("hex")}`;
    const sender = event.sender;
    shellRunner.startCommand({
      taskId,
      dir,
      command: params.command,
      onEvent: (ev) => {
        if (!sender.isDestroyed()) {
          sender.send("code:shell-event", ev);
        }
      },
    });
    return { taskId };
  });
  handleMain("code:shell-stop", (_ev, taskId: string) => {
    shellRunner.stopCommand(taskId);
  });

  handleMain("code:list-artifacts", (_ev, dir: string) => {
    return store.listWorkspaceNotes(dir ? store.requireActiveWorkspace(dir) : "__global__");
  });
  handleMain("code:save-note", (_ev, dir: string, title: string, content: string) =>
    store.addWorkspaceNote(dir === "__global__" ? dir : store.requireActiveWorkspace(dir), title, content),
  );
  handleMain("code:delete-note", (_ev, id: string, dir?: string) =>
    store.deleteWorkspaceNote(id, dir === "__global__" ? dir : store.requireActiveWorkspace(dir)));

  handleMain("code:side-list", (_ev, dir: string) => (dir ? store.listSideQuestions(store.requireActiveWorkspace(dir)) : []));
  handleMain("code:side-delete", (_ev, id: string) => store.deleteSideQuestion(id, store.requireActiveWorkspace()));
  handleMain(
    "code:side-ask",
    async (event, params: { dir: string; prompt: string; model?: string }) => {
      const dir = store.requireActiveWorkspace(params.dir);
      const settings = store.getGatewaySettings();
      const model = params.model || settings.defaultModel;
      const id = `sq_${crypto.randomBytes(6).toString("hex")}`;
      const title = params.prompt.trim().replace(/\s+/g, " ").slice(0, 56) || "Side question";
      try {
        const provider = savedProviderForModel(model);
        if (provider) await approveLegacyProvider(provider);
        assertMainSender(event);
        store.requireActiveWorkspace(dir);
        const res = await apiClient.askQuickQuestion({
          settings,
          model,
          prompt: params.prompt,
          workspaceDir: dir,
        });
        return store.upsertSideQuestion({
          id,
          workspaceDir: dir,
          title,
          prompt: params.prompt,
          answer: res.answer,
          thinking: res.thinking,
          model,
          status: "done",
          createdAt: Date.now(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return store.upsertSideQuestion({
          id,
          workspaceDir: dir,
          title,
          prompt: params.prompt,
          answer: `Error: ${msg}`,
          model,
          status: "error",
          createdAt: Date.now(),
        });
      }
    },
  );

  handleMain("skills:list", (_ev, workspaceDir?: string) => {
    const dir = optionalActiveWorkspace(workspaceDir);
    return listInstalledSkills(dir);
  });
  handleMain("skills:read", (_ev, skillId: string, workspaceDir?: string) => {
    const dir = optionalActiveWorkspace(workspaceDir);
    return readSkillContent(skillId, dir);
  });

  handleMain("store:fetch", async (_ev, opts?: { force?: boolean }) => {
    const settings = store.getSettings();
    return await skillStore.fetchMarketplace({
      repo: settings.skillsRegistryRepo,
      branch: settings.skillsRegistryBranch,
      force: opts?.force,
    });
  });

  handleMain("store:preview", async (_ev, skillPath: string) => {
    const settings = store.getSettings();
    return await skillStore.previewSkill({
      repo: settings.skillsRegistryRepo,
      branch: settings.skillsRegistryBranch,
      skillPath,
    });
  });

  handleMain(
    "store:install",
    async (
      event,
      params: { skill: StoreSkillItem; scope: SkillInstallScope; workspaceDir?: string },
    ) => {
      const { skillsRegistryRepo: repo, skillsRegistryBranch: branch } = store.getSettings();
      try {
        const workspaceDir = params.scope === "repo" ? store.requireActiveWorkspace(params.workspaceDir) : undefined;
        const catalog = await skillStore.fetchMarketplace({ repo, branch });
        const skill = catalog.skills.find((item) => item.id === params.skill.id);
        if (!skill) throw new Error("Skill is not in the configured marketplace");
        assertMainSender(event);
        if (workspaceDir) store.requireActiveWorkspace(workspaceDir);
        return await skillStore.installSkill({ repo, branch, skill, scope: params.scope, workspaceDir });
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    },
  );

  handleMain(
    "store:uninstall",
    (_ev, params: { skillId: string; scope: SkillInstallScope; workspaceDir?: string }) =>
      skillStore.uninstallSkill({
        skillId: params.skillId,
        scope: params.scope,
        workspaceDir: params.scope === "repo" ? store.requireActiveWorkspace(params.workspaceDir) : undefined,
      }),
  );

  handleMain("window:control", (event, action: "minimize" | "maximize" | "close") => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    if (action === "minimize") win.minimize();
    else if (action === "maximize") {
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    } else if (action === "close") {
      win.close();
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !isSmokeTest) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    if (argv.includes("--quick")) {
      createQuickWindow();
    } else {
      createMainWindow();
    }
  });

  app.whenReady().then(async () => {
    protocol.handle(ARTIFACT_SCHEME, (request) => {
      const html = request.method === "GET" ? artifactPreviews.get(request.url) : undefined;
      if (html === undefined) return new Response(null, { status: 404 });
      return new Response(html, { headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": `${ARTIFACT_CSP}; sandbox allow-scripts`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      } });
    });
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    registerIpcHandlers();
    setupTray();

    if (isSmokeTest) {
      setTimeout(() => {
        isQuitting = true;
        app.exit(0);
      }, 400);
      return;
    }

    if (startedQuick) {
      createQuickWindow();
    } else {
      createMainWindow();
      automationScheduler.start();
    }
  });

  app.on("before-quit", () => {
    isQuitting = true;
    for (const cmp of activeCompareStreams.values()) {
      cmp.aborted = true;
      apiClient.stopStream(cmp.streamIdA);
      apiClient.stopStream(cmp.streamIdB);
    }
    activeCompareStreams.clear();
    automationScheduler.shutdown();
    modelManager.shutdown();
    mcpHost.shutdown();
    codeRunner.shutdown();
    shellRunner.shutdown();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
