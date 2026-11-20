import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell, Tray } from "electron";
import {
  maskApiKey,
  normalizeBaseUrl,
  slugifyProviderId,
} from "../src/lib/externalProviders";
import type {
  AppSettings,
  Attachment,
  ChatMessage,
  EffortLevel,
  ExternalApiProvider,
  ExternalApiProviderInput,
  ExternalApiTestInput,
  InitialStatePayload,
  McpServerConfig,
  SkillInstallScope,
  StoreSkillItem,
} from "../src/lib/types";
import { XaLLApiClient } from "./apiClient";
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
import { McpHost } from "./mcpHost";
import { ProviderSecretsStore, syncExternalProvidersToXallConfig } from "./providerSecrets";
import { SkillStoreClient } from "./skillStore";
import { DesktopStore } from "./store";

// Native Wayland rendering on Linux (Niri / Sway / Hyprland / GNOME)
if (process.platform === "linux") {
  app.commandLine.appendSwitch("ozone-platform-hint", "auto");
  app.commandLine.appendSwitch("enable-features", "UseOzonePlatform,WaylandWindowDecorations");
}

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const isSmokeTest = process.argv.includes("--smoke-exit");
const startedQuick = process.argv.includes("--quick");

const store = new DesktopStore();
const providerSecrets = new ProviderSecretsStore();
const apiClient = new XaLLApiClient(providerSecrets);
const mcpHost = new McpHost();
const codeRunner = new CodeAgentRunner();
const shellRunner = new ShellTaskRunner();
const snapshotTracker = new WorkspaceSnapshotTracker();
const skillStore = new SkillStoreClient();

let mainWindow: BrowserWindow | null = null;
let quickWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let pendingQuickPrompt: { prompt: string; model: string; effort: EffortLevel } | null = null;

function appRoot(): string {
  return path.resolve(__dirname, "..");
}

function brandIconPath(size: 64 | 192 | 512 = 512): string {
  return path.join(appRoot(), "assets", "brand", "png", `xall-icon-${size}.png`);
}

function preloadPath(): string {
  return path.join(__dirname, "preload.cjs");
}

function rendererUrl(query?: string): string {
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    return query ? `${process.env.VITE_DEV_SERVER_URL}?${query}` : process.env.VITE_DEV_SERVER_URL;
  }
  const indexHtml = path.join(appRoot(), "dist", "index.html");
  const fileUrl = new URL(`file://${indexHtml}`);
  if (query) fileUrl.search = query;
  return fileUrl.toString();
}

function hardenWebContents(win: BrowserWindow): void {
  win.webContents.on("will-navigate", (event, url) => {
    const allowedPrefix = isDev && process.env.VITE_DEV_SERVER_URL ? process.env.VITE_DEV_SERVER_URL : "file://";
    if (!url.startsWith(allowedPrefix)) {
      event.preventDefault();
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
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
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: true,
    },
  });

  hardenWebContents(win);
  win.once("ready-to-show", () => {
    win.show();
    if (pendingQuickPrompt) {
      win.webContents.send("quick:promote-to-main", pendingQuickPrompt);
      pendingQuickPrompt = null;
    }
  });
  win.on("closed", () => {
    mainWindow = null;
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
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });

  hardenWebContents(win);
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
  ipcMain.handle("app:get-initial-state", (event): InitialStatePayload => {
    const isQuick = Boolean(quickWindow && event.sender === quickWindow.webContents);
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
      isQuickMode: isQuick,
    };
  });

  ipcMain.handle("app:get-api-health", () => apiClient.checkHealth(store.getSettings()));

  ipcMain.handle("app:save-settings", (_ev, patch: Partial<AppSettings>) => store.updateSettings(patch));

  ipcMain.handle("providers:list", () => store.listExternalProviders());

  ipcMain.handle("providers:save", (_ev, input: ExternalApiProviderInput): ExternalApiProvider[] => {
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

    let hasKey = existing?.hasKey ?? false;
    let keyHint = existing?.keyHint;

    if (input.clearApiKey) {
      providerSecrets.deleteKey(id);
      hasKey = false;
      keyHint = undefined;
    } else if (typeof input.apiKey === "string" && input.apiKey.trim()) {
      const cleanKey = input.apiKey.trim();
      providerSecrets.setKey(id, cleanKey);
      hasKey = true;
      keyHint = maskApiKey(cleanKey);
    } else {
      // Re-verify secret existence on disk
      const storedKey = providerSecrets.getKey(id);
      hasKey = Boolean(storedKey);
      if (storedKey && !keyHint) keyHint = maskApiKey(storedKey);
    }

    const record: ExternalApiProvider = {
      id,
      name: input.name.trim() || "Custom API",
      protocol: input.protocol,
      baseUrl: normalizeBaseUrl(input.baseUrl, input.protocol),
      models: cleanModels,
      enabled: input.enabled ?? existing?.enabled ?? true,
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

  ipcMain.handle("providers:delete", (_ev, providerId: string): ExternalApiProvider[] => {
    providerSecrets.deleteKey(providerId);
    const next = store.deleteExternalProvider(providerId);
    try {
      syncExternalProvidersToXallConfig(next);
    } catch {
      // Non-fatal if xall CLI config is absent
    }
    return next;
  });

  ipcMain.handle("providers:test", (_ev, input: ExternalApiTestInput) =>
    apiClient.testExternalProvider(input),
  );

  ipcMain.handle(
    "thread:create",
    (_ev, opts?: { projectId?: string | null; title?: string; model?: string; effort?: EffortLevel }) =>
      store.createThread(opts),
  );
  ipcMain.handle("thread:update", (_ev, threadId: string, patch) => store.updateThread(threadId, patch));
  ipcMain.handle("thread:delete", (_ev, threadId: string) => store.deleteThread(threadId));
  ipcMain.handle(
    "thread:delete-artifact",
    (_ev, threadId: string, messageId: string, artifactId: string) =>
      store.deleteThreadArtifact(threadId, messageId, artifactId),
  );

  ipcMain.handle("code-session:create", (_ev, opts) => store.createCodeSession(opts));
  ipcMain.handle("code-session:update", (_ev, sessionId: string, patch) =>
    store.updateCodeSession(sessionId, patch),
  );
  ipcMain.handle("code-session:delete", (_ev, sessionId: string) => store.deleteCodeSession(sessionId));

  ipcMain.handle("project:create", (_ev, input: { name: string; description: string; systemPrompt: string }) =>
    store.createProject(input),
  );
  ipcMain.handle("project:update", (_ev, projectId: string, patch) => store.updateProject(projectId, patch));
  ipcMain.handle("project:delete", (_ev, projectId: string) => store.deleteProject(projectId));

  ipcMain.handle("project:pick-files", async (_ev, projectId: string) => {
    const owner = mainWindow || BrowserWindow.getFocusedWindow() || undefined;
    const openOpts: Electron.OpenDialogOptions = {
      title: "Attach Project Knowledge Files",
      properties: ["openFile", "multiSelections"],
      filters: [
        {
          name: "Text & Code",
          extensions: [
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
    const files = res.filePaths.map((fp) => {
      const { content } = readSafeFile(fp, 128_000);
      return {
        name: path.basename(fp),
        path: fp,
        content,
        size: Buffer.byteLength(content, "utf-8"),
      };
    });
    return store.addProjectFiles(projectId, files);
  });

  ipcMain.handle("project:remove-file", (_ev, projectId: string, fileId: string) =>
    store.removeProjectFile(projectId, fileId),
  );

  ipcMain.handle(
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
      const settings = store.getSettings();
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

  ipcMain.handle("chat:stop", (_ev, streamId: string) => {
    apiClient.stopStream(streamId);
  });

  ipcMain.handle(
    "quick:promote",
    (_ev, payload: { prompt: string; model: string; effort: EffortLevel }) => {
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

  ipcMain.handle("quick:close", () => {
    if (quickWindow && !quickWindow.isDestroyed()) {
      quickWindow.hide();
    }
  });

  ipcMain.handle("artifact:save-file", async (_ev, defaultName: string, content: string) => {
    const owner = mainWindow || BrowserWindow.getFocusedWindow() || undefined;
    const saveOpts: Electron.SaveDialogOptions = {
      title: "Save Artifact",
      defaultPath: defaultName,
    };
    const res = owner ? await dialog.showSaveDialog(owner, saveOpts) : await dialog.showSaveDialog(saveOpts);
    if (res.canceled || !res.filePath) return null;
    fs.writeFileSync(res.filePath, content, "utf-8");
    return res.filePath;
  });

  ipcMain.handle("mcp:list", () => ({
    configPath: mcpHost.configPath,
    servers: mcpHost.listStatus(),
  }));
  ipcMain.handle("mcp:save", (_ev, name: string, cfg: McpServerConfig) => mcpHost.upsertServer(name, cfg));
  ipcMain.handle("mcp:remove", (_ev, name: string) => mcpHost.removeServer(name));
  ipcMain.handle("mcp:reload", () => mcpHost.reloadAll());

  ipcMain.handle("code:pick-dir", async () => {
    const owner = mainWindow || BrowserWindow.getFocusedWindow() || undefined;
    const dirOpts: Electron.OpenDialogOptions = {
      title: "Select Project Folder",
      properties: ["openDirectory"],
    };
    const res = owner ? await dialog.showOpenDialog(owner, dirOpts) : await dialog.showOpenDialog(dirOpts);
    if (res.canceled || res.filePaths.length === 0) return null;
    const dir = res.filePaths[0];
    store.updateSettings({ workspaceDir: dir });
    return dir;
  });

  ipcMain.handle("code:tree", (_ev, dir: string) => (dir ? readDirectoryTree(dir) : []));
  ipcMain.handle("code:read-file", (_ev, filePath: string) => readSafeFile(filePath));
  ipcMain.handle("code:git", (_ev, dir: string) =>
    dir
      ? inspectWorkspaceGit(dir, snapshotTracker)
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
  ipcMain.handle("code:discard-file", (_ev, dir: string, relPath: string) =>
    discardWorkspaceFile(dir, relPath, snapshotTracker),
  );
  ipcMain.handle("code:reset-baseline", (_ev, dir: string) => {
    snapshotTracker.resetBaseline(dir);
    return inspectWorkspaceGit(dir, snapshotTracker);
  });
  ipcMain.handle("code:init-git", (_ev, dir: string) => initWorkspaceGit(dir, snapshotTracker));

  ipcMain.handle(
    "code:run",
    (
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
      },
    ) => {
      if (params.files && params.files.length > 0) {
        snapshotTracker.trackFiles(params.dir, params.files);
      } else {
        snapshotTracker.ensureBaseline(params.dir);
      }
      const runId = `run_${crypto.randomBytes(6).toString("hex")}`;
      const sender = event.sender;
      const extProviders = store.listExternalProviders();
      if (extProviders.some((p) => p.enabled)) {
        try {
          syncExternalProvidersToXallConfig(extProviders);
        } catch {
          // Best-effort sync before CLI invocation
        }
      }
      codeRunner.startRun({
        runId,
        ...params,
        extraEnv: providerSecrets.buildCodeEnvOverrides(extProviders),
        onEvent: (ev) => {
          if (!sender.isDestroyed()) {
            sender.send("code:run-event", ev);
          }
        },
      });
      return { runId };
    },
  );
  ipcMain.handle("code:stop", (_ev, runId: string) => {
    codeRunner.stopRun(runId);
  });

  ipcMain.handle("code:shell-run", (event, params: { dir: string; command: string }) => {
    const taskId = `sh_${crypto.randomBytes(6).toString("hex")}`;
    const sender = event.sender;
    shellRunner.startCommand({
      taskId,
      dir: params.dir,
      command: params.command,
      onEvent: (ev) => {
        if (!sender.isDestroyed()) {
          sender.send("code:shell-event", ev);
        }
      },
    });
    return { taskId };
  });
  ipcMain.handle("code:shell-stop", (_ev, taskId: string) => {
    shellRunner.stopCommand(taskId);
  });

  ipcMain.handle("code:list-artifacts", (_ev, dir: string) => {
    if (!dir) return [];
    return store.listWorkspaceNotes(dir);
  });
  ipcMain.handle("code:save-note", (_ev, dir: string, title: string, content: string) =>
    store.addWorkspaceNote(dir, title, content),
  );
  ipcMain.handle("code:delete-note", (_ev, id: string) => store.deleteWorkspaceNote(id));

  ipcMain.handle("code:side-list", (_ev, dir: string) => store.listSideQuestions(dir));
  ipcMain.handle("code:side-delete", (_ev, id: string) => store.deleteSideQuestion(id));
  ipcMain.handle(
    "code:side-ask",
    async (_ev, params: { dir: string; prompt: string; model?: string }) => {
      const settings = store.getSettings();
      const model = params.model || settings.defaultModel;
      const id = `sq_${crypto.randomBytes(6).toString("hex")}`;
      const title = params.prompt.trim().replace(/\s+/g, " ").slice(0, 56) || "Side question";
      try {
        const res = await apiClient.askQuickQuestion({
          settings,
          model,
          prompt: params.prompt,
          workspaceDir: params.dir,
        });
        return store.upsertSideQuestion({
          id,
          workspaceDir: params.dir,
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
          workspaceDir: params.dir,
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

  ipcMain.handle("skills:list", (_ev, workspaceDir?: string) => {
    const dir = workspaceDir || store.getSettings().workspaceDir || undefined;
    return listInstalledSkills(dir);
  });
  ipcMain.handle("skills:read", (_ev, skillId: string, workspaceDir?: string) => {
    const dir = workspaceDir || store.getSettings().workspaceDir || undefined;
    return readSkillContent(skillId, dir);
  });

  ipcMain.handle("store:fetch", async (_ev, opts?: { force?: boolean }) => {
    const settings = store.getSettings();
    return await skillStore.fetchMarketplace({
      repo: settings.skillsRegistryRepo,
      branch: settings.skillsRegistryBranch,
      force: opts?.force,
    });
  });

  ipcMain.handle("store:preview", async (_ev, skillPath: string) => {
    const settings = store.getSettings();
    return await skillStore.previewSkill({
      repo: settings.skillsRegistryRepo,
      branch: settings.skillsRegistryBranch,
      skillPath,
    });
  });

  ipcMain.handle(
    "store:install",
    async (
      _ev,
      params: { skill: StoreSkillItem; scope: SkillInstallScope; workspaceDir?: string },
    ) => {
      const settings = store.getSettings();
      return await skillStore.installSkill({
        repo: settings.skillsRegistryRepo,
        branch: settings.skillsRegistryBranch,
        skill: params.skill,
        scope: params.scope,
        workspaceDir: params.workspaceDir || settings.workspaceDir,
      });
    },
  );

  ipcMain.handle(
    "store:uninstall",
    (_ev, params: { skillId: string; scope: SkillInstallScope; workspaceDir?: string }) => {
      const settings = store.getSettings();
      return skillStore.uninstallSkill({
        skillId: params.skillId,
        scope: params.scope,
        workspaceDir: params.workspaceDir || settings.workspaceDir,
      });
    },
  );

  ipcMain.handle("window:control", (event, action: "minimize" | "maximize" | "close") => {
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
    registerIpcHandlers();
    void mcpHost.reloadAll();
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
    }
  });

  app.on("before-quit", () => {
    isQuitting = true;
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
