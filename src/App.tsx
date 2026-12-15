import { Minus, Square, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArtifactPane } from "./components/ArtifactPane";
import { ChatView } from "./components/ChatView";
import { CodeWorkspace } from "./components/CodeWorkspace";
import { CompareView } from "./components/CompareView";
import { Composer, EFFORT_KEYS } from "./components/Composer";
import { ModelsView } from "./components/ModelsView";
import { ProjectsView } from "./components/ProjectsView";
import { QuickEntry } from "./components/QuickEntry";
import { SettingsDialog } from "./components/SettingsDialog";
import { Sidebar } from "./components/Sidebar";
import { SkillsStoreView } from "./components/SkillsStoreView";
import { XaLLMark } from "./components/XaLLMark";
import { extractThreadArtifacts } from "./lib/artifacts";
import { computeThreadContextUsage, formatCompactTokens } from "./lib/contextBudget";
import { createBrowserDemoBridge } from "./lib/demoBridge";
import { getStrings } from "./lib/i18n";
import {
  buildSlashHelpMarkdown,
  buildWorkflowPrompt,
  type ParsedSlashCommand,
} from "./lib/slashCommands";
import type {
  ApiHealth,
  AppLanguage,
  AppSettings,
  AppTheme,
  ArtifactItem,
  Attachment,
  ChatThread,
  CodeSession,
  EffortLevel,
  HardwareSnapshot,
  McpServerConfig,
  McpServerStatus,
  ModelItemStatus,
  NavTab,
  NetworkAuditSnapshot,
  Project,
  SkillEntry,
  XaLLDesktopBridge,
} from "./lib/types";

export function App() {
  const bridge = useMemo<XaLLDesktopBridge>(() => window.xallDesktop ?? createBrowserDemoBridge(), []);

  const [ready, setReady] = useState(false);
  const [workspaceError, setWorkspaceError] = useState("");
  const [isQuickMode, setIsQuickMode] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>("chat");
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [codeSessions, setCodeSessions] = useState<CodeSession[]>([]);
  const [activeCodeSessionId, setActiveCodeSessionId] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    apiUrl: "http://127.0.0.1:8787",
    keyPath: "",
    defaultModel: "xallmi-lem",
    defaultEffort: "high",
    megaThink: false,
    workspaceDir: "",
    recentWorkspaces: [],
    theme: "warm-charcoal",
    language: "ru",
  });

  const [health, setHealth] = useState<ApiHealth | null>(null);
  const [hardware, setHardware] = useState<HardwareSnapshot | null>(null);
  const [audit, setAudit] = useState<NetworkAuditSnapshot | null>(null);
  const [modelsDir, setModelsDir] = useState("");
  const [officialModels, setOfficialModels] = useState<ModelItemStatus[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<"appearance" | "api" | "mcp" | "quick">("appearance");
  const [demoOpenDropdown, setDemoOpenDropdown] = useState<string | null>(null);
  const [demoSlashOpen, setDemoSlashOpen] = useState(false);
  const [mcpConfigPath, setMcpConfigPath] = useState("~/.config/xall-desktop/mcp.json");
  const [mcpServers, setMcpServers] = useState<McpServerStatus[]>([]);
  const [skills, setSkills] = useState<SkillEntry[]>([]);

  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);
  const [isCompacting, setIsCompacting] = useState(false);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [artifactDismissed, setArtifactDismissed] = useState(false);

  const streamMetaRef = useRef<{ streamId: string; threadId: string; assistantMsgId: string } | null>(null);
  const codeRunOwnerRef = useRef<Map<string, string>>(new Map());
  const codeSessionsRef = useRef<CodeSession[]>([]);
  codeSessionsRef.current = codeSessions;

  const refreshHealth = useCallback(async () => {
    const h = await bridge.getApiHealth();
    setHealth(h);
  }, [bridge]);

  const refreshHardwareAndAudit = useCallback(async () => {
    const [hw, au] = await Promise.all([bridge.getHardwareSnapshot(), bridge.getNetworkAudit()]);
    setHardware(hw);
    setAudit(au);
  }, [bridge]);

  const refreshOfficialModels = useCallback(async () => {
    const res = await bridge.listOfficialModels();
    setModelsDir(res.modelsDir);
    setOfficialModels(res.models);
  }, [bridge]);

  const refreshMcp = useCallback(async () => {
    const res = await bridge.listMcpServers();
    setMcpConfigPath(res.configPath);
    setMcpServers(res.servers);
  }, [bridge]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const init = await bridge.getInitialState();
      if (!mounted) return;
      const firstWorkspace = init.codeSessions?.[0]?.workspaceDir;
      if (!init.isQuickMode && firstWorkspace && firstWorkspace !== init.settings.workspaceDir) {
        try {
          init.settings = await bridge.activateWorkspaceDir(firstWorkspace);
        } catch {
          if (mounted) setWorkspaceError("Select the saved session’s folder again to use its workspace.");
        }
      }
      if (!mounted) return;
      setThreads(init.threads);
      setCodeSessions(init.codeSessions || []);
      setProjects(init.projects);
      setSettings(init.settings);
      setIsQuickMode(init.isQuickMode);
      setActiveThreadId(init.threads[0]?.id ?? null);
      setActiveCodeSessionId(init.codeSessions?.[0]?.id ?? null);

      const urlParams = new URLSearchParams(window.location.search);
      const qTheme = urlParams.get("theme") as AppTheme | null;
      const qLang = urlParams.get("lang") as AppLanguage | null;
      const resolvedTheme: AppTheme =
        qTheme === "warm-charcoal" || qTheme === "linear-graphite" || qTheme === "warm-paper" || qTheme === "system"
          ? qTheme
          : init.settings.theme || "warm-charcoal";
      const resolvedLang: AppLanguage = qLang === "ru" || qLang === "en" ? qLang : init.settings.language || "ru";
      document.documentElement.dataset.theme = resolvedTheme;
      document.documentElement.lang = resolvedLang;
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) {
        meta.setAttribute(
          "content",
          resolvedTheme === "warm-paper" ? "light" : resolvedTheme === "system" ? "light dark" : "dark",
        );
      }
      if (qTheme || qLang) {
        setSettings((prev) => ({
          ...prev,
          theme: resolvedTheme,
          language: resolvedLang,
        }));
      }
      const qTab = urlParams.get("tab");
      if (qTab === "projects" || qTab === "code" || qTab === "chat" || qTab === "store" || qTab === "models" || qTab === "compare") {
        setActiveTab(qTab);
      }
      const qDialog = urlParams.get("dialog");
      if (qDialog === "settings" || qDialog === "api" || qDialog === "mcp" || qDialog === "appearance") {
        setSettingsInitialTab(qDialog === "api" || qDialog === "mcp" ? qDialog : "appearance");
        setSettingsOpen(true);
      }
      const qDrop = urlParams.get("openDropdown");
      if (qDrop) {
        setDemoOpenDropdown(qDrop);
      }
      if (urlParams.get("slashDemo") === "1") {
        setDemoSlashOpen(true);
      }
      setReady(true);

      if (!init.isQuickMode) {
        void refreshHealth();
        void refreshHardwareAndAudit();
        void refreshOfficialModels();
        void refreshMcp();
        void bridge.listSkills(init.settings.workspaceDir || undefined).then((list) => {
          if (mounted) setSkills(list);
        });
      }
    })();

    return () => {
      mounted = false;
    };
  }, [bridge, refreshHealth, refreshHardwareAndAudit, refreshOfficialModels, refreshMcp]);

  // Sync selected theme & language to <html> and <meta name="color-scheme">
  useEffect(() => {
    const theme = settings.theme || "warm-charcoal";
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = settings.language || "ru";
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute("content", theme === "warm-paper" ? "light" : theme === "system" ? "light dark" : "dark");
    }
  }, [settings.theme, settings.language]);

  const t = useMemo(() => getStrings(settings.language), [settings.language]);

  // Periodic health & hardware telemetry poll while running
  useEffect(() => {
    if (isQuickMode) return;
    const id = setInterval(() => {
      void refreshHealth();
      void refreshHardwareAndAudit();
    }, 15_000);
    return () => clearInterval(id);
  }, [isQuickMode, refreshHealth, refreshHardwareAndAudit]);

  // Listen to Hugging Face model download progress events
  useEffect(() => {
    if (isQuickMode) return;
    return bridge.onModelDownloadEvent((ev) => {
      setOfficialModels((prev) =>
        prev.map((m) => {
          if (m.id !== ev.modelId) return m;
          const installed = ev.status === "done" ? true : m.installed;
          return {
            ...m,
            installed,
            localPath: ev.localPath || m.localPath,
            localSizeBytes: ev.status === "done" ? ev.downloadedBytes : m.localSizeBytes,
            partialBytes: ev.status === "done" ? 0 : ev.downloadedBytes,
            activeProgress: ev.status === "done" ? undefined : ev,
          };
        }),
      );
      if (ev.status === "done" || ev.status === "error" || ev.status === "cancelled") {
        void refreshOfficialModels();
        void refreshHardwareAndAudit();
      }
    });
  }, [bridge, isQuickMode, refreshOfficialModels, refreshHardwareAndAudit]);

  // Listen to SSE stream events from Electron main process
  useEffect(() => {
    return bridge.onStreamEvent((ev) => {
      const meta = streamMetaRef.current;
      if (!meta || meta.streamId !== ev.streamId) return;

      if (ev.type === "thinking_delta" && ev.delta) {
        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== meta.threadId) return t;
            return {
              ...t,
              messages: t.messages.map((m) =>
                m.id === meta.assistantMsgId ? { ...m, thinking: (m.thinking || "") + ev.delta } : m,
              ),
            };
          }),
        );
      } else if (ev.type === "text_delta" && ev.delta) {
        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== meta.threadId) return t;
            return {
              ...t,
              messages: t.messages.map((m) =>
                m.id === meta.assistantMsgId ? { ...m, content: m.content + ev.delta } : m,
              ),
            };
          }),
        );
      } else if (ev.type === "routed" && ev.routedModel) {
        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== meta.threadId) return t;
            return {
              ...t,
              messages: t.messages.map((m) =>
                m.id === meta.assistantMsgId ? { ...m, model: ev.routedModel } : m,
              ),
            };
          }),
        );
      } else if ((ev.type === "tool_start" || ev.type === "tool_result") && ev.toolCall) {
        const tc = ev.toolCall;
        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== meta.threadId) return t;
            return {
              ...t,
              messages: t.messages.map((m) => {
                if (m.id !== meta.assistantMsgId) return m;
                const existing = m.toolCalls || [];
                const found = existing.some((item) => item.id === tc.id);
                const nextCalls = found
                  ? existing.map((item) => (item.id === tc.id ? tc : item))
                  : [...existing, tc];
                return { ...m, toolCalls: nextCalls };
              }),
            };
          }),
        );
      } else if (ev.type === "rag_citations" && ev.ragCitations) {
        const cites = ev.ragCitations;
        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== meta.threadId) return t;
            return {
              ...t,
              messages: t.messages.map((m) =>
                m.id === meta.assistantMsgId ? { ...m, ragCitations: cites } : m,
              ),
            };
          }),
        );
      } else if (ev.type === "error") {
        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== meta.threadId) return t;
            return {
              ...t,
              messages: t.messages.map((m) =>
                m.id === meta.assistantMsgId
                  ? { ...m, content: m.content || `Error: ${ev.error || "Unknown API error"}` }
                  : m,
              ),
            };
          }),
        );
        streamMetaRef.current = null;
        setActiveStreamId(null);
        void refreshHardwareAndAudit();
      } else if (ev.type === "done") {
        if (ev.metrics) {
          const finalMetrics = ev.metrics;
          setThreads((prev) =>
            prev.map((t) => {
              if (t.id !== meta.threadId) return t;
              return {
                ...t,
                messages: t.messages.map((m) =>
                  m.id === meta.assistantMsgId ? { ...m, metrics: finalMetrics } : m,
                ),
              };
            }),
          );
        }
        streamMetaRef.current = null;
        setActiveStreamId(null);
        void refreshHardwareAndAudit();
      }
    });
  }, [bridge, refreshHardwareAndAudit]);

  const sendToThread = useCallback(
    async (
      threadId: string,
      content: string,
      attachments: Attachment[],
      opts?: { model?: string; effort?: EffortLevel; megaThink?: boolean },
    ) => {
      const res = await bridge.sendMessage({
        threadId,
        content,
        attachments,
        model: opts?.model,
        effort: opts?.effort,
        megaThink: opts?.megaThink,
      });

      streamMetaRef.current = {
        streamId: res.streamId,
        threadId,
        assistantMsgId: res.assistantMessage.id,
      };
      setActiveStreamId(res.streamId);
      setArtifactDismissed(false);

      setThreads((prev) =>
        prev.map((t) => {
          if (t.id !== threadId) return t;
          const nextTitle =
            t.title === "New chat" && content.trim()
              ? content.trim().replace(/\s+/g, " ").slice(0, 56)
              : t.title;
          return {
            ...t,
            title: nextTitle,
            model: opts?.model || t.model,
            effort: opts?.effort || t.effort,
            megaThink: opts?.megaThink ?? t.megaThink,
            messages: [...t.messages, res.userMessage, res.assistantMessage],
            updatedAt: Date.now(),
          };
        }),
      );
    },
    [bridge],
  );

  // Listen to Quick Entry promotions into Main window
  useEffect(() => {
    if (isQuickMode) return;
    return bridge.onQuickPromote((payload) => {
      void (async () => {
        const created = await bridge.createThread({
          model: payload.model,
          effort: payload.effort,
        });
        setThreads((prev) => [created, ...prev]);
        setActiveThreadId(created.id);
        setActiveTab("chat");
        await sendToThread(created.id, payload.prompt, [], {
          model: payload.model,
          effort: payload.effort,
        });
      })();
    });
  }, [bridge, isQuickMode, sendToThread]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || threads[0] || null,
    [threads, activeThreadId],
  );

  const activeCodeSession = useMemo(
    () => codeSessions.find((s) => s.id === activeCodeSessionId) || codeSessions[0] || null,
    [codeSessions, activeCodeSessionId],
  );

  const mutateCodeSession = useCallback(
    (sessionId: string, updater: (prev: CodeSession) => CodeSession, persist = false) => {
      setCodeSessions((prev) =>
        prev.map((sess) => {
          if (sess.id !== sessionId) return sess;
          const next = updater(sess);
          if (persist) {
            void bridge.updateCodeSession(sessionId, {
              title: next.title,
              workspaceDir: next.workspaceDir,
              xallSessionId: next.xallSessionId,
              modelSpec: next.modelSpec,
              effort: next.effort,
              megaThink: next.megaThink,
              worktree: next.worktree,
              permissionMode: next.permissionMode,
              runs: next.runs,
            });
          }
          return next;
        }),
      );
    },
    [bridge],
  );

  // Persistent listener for Code agent events so background runs keep streaming even across tab/session switches
  useEffect(() => {
    if (isQuickMode) return;
    return bridge.onCodeRunEvent((ev) => {
      const ownerSessionId = codeRunOwnerRef.current.get(ev.runId);
      if (!ownerSessionId) return;

      const shouldPersist = ev.type === "exit" || ev.type === "error" || ev.type === "session";
      mutateCodeSession(
        ownerSessionId,
        (sess) => {
          if (ev.type === "session" && ev.sessionId) {
            return { ...sess, xallSessionId: ev.sessionId, updatedAt: Date.now() };
          }
          const nextRuns = sess.runs.map((r) => {
            if (r.id !== ev.runId) return r;
            if (ev.type === "reasoning") {
              const text = (ev.chunk || "").trim();
              return {
                ...r,
                thinking: text ? [...r.thinking, text] : r.thinking,
                thinkingMs: r.thinkingMs + (ev.thinkingMs || 0),
              };
            }
            if (ev.type === "tool" && ev.toolStep) {
              const existingIdx = r.tools.findIndex((item) => item.id === ev.toolStep!.id);
              const nextTools =
                existingIdx >= 0
                  ? r.tools.map((item, idx) => (idx === existingIdx ? ev.toolStep! : item))
                  : [...r.tools, ev.toolStep];
              return { ...r, tools: nextTools };
            }
            if (ev.type === "answer") {
              const text = ev.chunk || "";
              return {
                ...r,
                answer: r.answer && text ? `${r.answer}\n\n${text}` : r.answer || text,
              };
            }
            if (ev.type === "stdout" || ev.type === "stderr") {
              return { ...r, output: r.output + (ev.chunk || "") };
            }
            if (ev.type === "error") {
              const msg = ev.chunk || "";
              return {
                ...r,
                errorText: r.errorText ? `${r.errorText}\n${msg}` : msg,
                output: r.output + (msg ? `${msg}\n` : ""),
                status: "error" as const,
                finishedAt: Date.now(),
              };
            }
            const code = ev.exitCode ?? 0;
            const nextStatus = r.status === "error" || code !== 0 ? ("error" as const) : ("done" as const);
            const fallbackAnswer =
              nextStatus === "done" && !r.answer.trim() && r.tools.length === 0 && r.thinking.length > 0
                ? r.thinking[r.thinking.length - 1].trim()
                : r.answer;
            return {
              ...r,
              answer: fallbackAnswer,
              status: nextStatus,
              exitCode: code,
              finishedAt: Date.now(),
            };
          });
          return { ...sess, runs: nextRuns, updatedAt: Date.now() };
        },
        shouldPersist,
      );

      if (ev.type === "exit") {
        codeRunOwnerRef.current.delete(ev.runId);
      }
    });
  }, [bridge, isQuickMode, mutateCodeSession]);

  const registerCodeRunOwner = useCallback((runId: string, sessionId: string) => {
    codeRunOwnerRef.current.set(runId, sessionId);
  }, []);

  const activeProject = useMemo(
    () => (activeThread?.projectId ? projects.find((p) => p.id === activeThread.projectId) : undefined),
    [activeThread, projects],
  );

  const threadArtifacts = useMemo<ArtifactItem[]>(() => {
    if (!activeThread) return [];
    return extractThreadArtifacts(activeThread.messages).allArtifacts;
  }, [activeThread]);

  const activeArtifact = useMemo<ArtifactItem | null>(() => {
    if (artifactDismissed || threadArtifacts.length === 0) return null;
    if (selectedArtifactId) {
      const found = threadArtifacts.find((a) => a.id === selectedArtifactId);
      if (found) return found;
    }
    return threadArtifacts[threadArtifacts.length - 1];
  }, [artifactDismissed, threadArtifacts, selectedArtifactId]);

  const artifactVersions = useMemo<ArtifactItem[]>(() => {
    if (!activeArtifact) return [];
    return threadArtifacts.filter((a) => a.identifier === activeArtifact.identifier);
  }, [activeArtifact, threadArtifacts]);

  const isOnEmptyNewChat = Boolean(
    activeTab === "chat" && activeThread && activeThread.messages.length === 0,
  );

  const isOnEmptyNewCodeChat = Boolean(
    activeTab === "code" && activeCodeSession && activeCodeSession.runs.length === 0,
  );

  const handleNewCodeChat = useCallback(async () => {
    const targetDir = settings.workspaceDir || "";
    // Never spawn duplicate empty code chats if already in one
    if (activeCodeSession && activeCodeSession.runs.length === 0) {
      setActiveTab("code");
      return;
    }
    const existingEmpty = codeSessions.find(
      (item) => item.runs.length === 0 && (item.workspaceDir || "") === targetDir,
    );
    if (existingEmpty) {
      setActiveCodeSessionId(existingEmpty.id);
      setActiveTab("code");
      return;
    }
    const created = await bridge.createCodeSession({ workspaceDir: targetDir });
    setCodeSessions((prev) => [created, ...prev]);
    setActiveCodeSessionId(created.id);
    setActiveTab("code");
  }, [bridge, activeCodeSession, codeSessions, settings.workspaceDir]);

  const activateCodeSession = useCallback(async (target: CodeSession) => {
    setWorkspaceError("");
    if (target.workspaceDir && target.workspaceDir !== settings.workspaceDir) {
      try {
        const next = await bridge.activateWorkspaceDir(target.workspaceDir);
        setSettings(next);
        void bridge.listSkills(next.workspaceDir).then(setSkills);
      } catch (error) {
        setWorkspaceError(error instanceof Error ? error.message : String(error));
      }
    }
    setActiveCodeSessionId(target.id);
    setActiveTab("code");
  }, [bridge, settings.workspaceDir]);

  const handleSelectCodeSession = useCallback((sessionId: string) => {
    const target = codeSessionsRef.current.find((item) => item.id === sessionId);
    if (target) void activateCodeSession(target);
  }, [activateCodeSession]);

  const handleDeleteCodeSession = useCallback(
    async (sessionId: string) => {
      await bridge.deleteCodeSession(sessionId);
      const remaining = codeSessions.filter((item) => item.id !== sessionId);
      if (remaining.length === 0) {
        const fresh = await bridge.createCodeSession({ workspaceDir: settings.workspaceDir || "" });
        setCodeSessions([fresh]);
        setActiveCodeSessionId(fresh.id);
        return;
      }
      setCodeSessions(remaining);
      if (activeCodeSessionId === sessionId) {
        await activateCodeSession(remaining[0]);
      }
    },
    [bridge, codeSessions, activeCodeSessionId, settings.workspaceDir, activateCodeSession],
  );

  const handleNewChat = useCallback(
    async (projectId: string | null = null) => {
      // Never spawn duplicate empty chats if already in an empty new chat
      if (activeThread && activeThread.messages.length === 0) {
        if (projectId !== null && activeThread.projectId !== projectId) {
          const updated = await bridge.updateThread(activeThread.id, { projectId });
          if (updated) {
            setThreads((prev) => prev.map((item) => (item.id === updated.id ? { ...item, projectId } : item)));
          }
        }
        setActiveTab("chat");
        return;
      }

      // Reuse an existing empty chat matching projectId if one already sits at top
      const existingEmpty = threads.find((item) => item.messages.length === 0 && item.projectId === projectId);
      if (existingEmpty) {
        setActiveThreadId(existingEmpty.id);
        setSelectedArtifactId(null);
        setArtifactDismissed(false);
        setActiveTab("chat");
        return;
      }

      const created = await bridge.createThread({ projectId });
      setThreads((prev) => [created, ...prev]);
      setActiveThreadId(created.id);
      setSelectedArtifactId(null);
      setArtifactDismissed(false);
      setActiveTab("chat");
    },
    [bridge, activeThread, threads],
  );

  // Global Ctrl+N / Cmd+N shortcut to open a new chat (or new code chat when on Code tab)
  useEffect(() => {
    if (isQuickMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        if (activeTab === "code") {
          void handleNewCodeChat();
        } else {
          void handleNewChat(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isQuickMode, activeTab, handleNewChat, handleNewCodeChat]);

  const handleDeleteThread = async (threadId: string) => {
    await bridge.deleteThread(threadId);
    const remaining = threads.filter((item) => item.id !== threadId);
    if (remaining.length === 0) {
      const fresh = await bridge.createThread({ projectId: null });
      setThreads([fresh]);
      setActiveThreadId(fresh.id);
      setSelectedArtifactId(null);
      setArtifactDismissed(false);
      return;
    }
    setThreads(remaining);
    if (activeThreadId === threadId) {
      setActiveThreadId(remaining[0].id);
      setSelectedArtifactId(null);
      setArtifactDismissed(false);
    }
  };

  const handleUpdateActiveThread = async (
    patch: Partial<Pick<ChatThread, "model" | "effort" | "megaThink" | "projectId">>,
  ) => {
    if (!activeThread) return;
    const updated = await bridge.updateThread(activeThread.id, patch);
    if (updated) {
      setThreads((prev) => prev.map((t) => (t.id === updated.id ? { ...t, ...patch } : t)));
    }
  };

  const handleSend = async (content: string, attachments: Attachment[]) => {
    let target = activeThread;
    if (!target) {
      target = await bridge.createThread();
      setThreads((prev) => [target!, ...prev]);
      setActiveThreadId(target.id);
    }
    await sendToThread(target.id, content, attachments, {
      model: target.model,
      effort: target.effort,
      megaThink: target.megaThink,
    });
  };

  const handleChatSlashCommand = async (cmd: ParsedSlashCommand): Promise<boolean> => {
    const { command, args } = cmd;
    const lang = settings.language || "ru";

    if (command === "new" || command === "clear") {
      await handleNewChat(activeThread?.projectId ?? null);
      return true;
    }
    if (command === "code") {
      setActiveTab("code");
      return true;
    }
    if (command === "projects") {
      setActiveTab("projects");
      return true;
    }
    if (command === "store") {
      setActiveTab("store");
      return true;
    }
    if (command === "settings") {
      setSettingsInitialTab("appearance");
      setSettingsOpen(true);
      return true;
    }
    if (command === "mcp") {
      setSettingsInitialTab("mcp");
      setSettingsOpen(true);
      return true;
    }
    if (command === "megathink") {
      if (activeThread) {
        await handleUpdateActiveThread({ megaThink: !activeThread.megaThink });
      }
      return true;
    }
    if (command === "model") {
      if (activeThread) {
        const low = args.toLowerCase();
        const cycle = ["xallbi-nam", "xallmi-lem", "xallmi-hom", "xallbi-ion", "xallbi-com"];
        const curIdx = cycle.indexOf(activeThread.model);
        const nextModel =
          low.includes("nam") || low.includes("73") || low.includes("moa")
            ? "xallbi-nam"
            : low.includes("com")
              ? "xallbi-com"
              : low.includes("ion") || low.includes("35")
                ? "xallbi-ion"
                : low.includes("hom")
                  ? "xallmi-hom"
                  : low.includes("auto")
                    ? "xall-auto"
                    : low.includes("lem") || low.includes("9")
                      ? "xallmi-lem"
                      : cycle[(curIdx + 1) % cycle.length];
        await handleUpdateActiveThread({ model: nextModel });
      }
      return true;
    }
    if (command === "effort") {
      const normalized = args.toLowerCase() as EffortLevel;
      if (activeThread && EFFORT_KEYS.includes(normalized)) {
        await handleUpdateActiveThread({ effort: normalized });
      }
      return true;
    }
    if (command === "status") {
      if (activeThread) {
        const budget = computeThreadContextUsage(activeThread.messages, activeThread.model);
        const gpuLine = hardware?.gpus?.[0]
          ? `${hardware.gpus[0].name} (${(hardware.gpus[0].usedMb / 1024).toFixed(1)} / ${(hardware.gpus[0].totalMb / 1024).toFixed(1)} GB VRAM)`
          : t.gpuUnavailable;
        const auditLine = audit
          ? audit.cloudRequests === 0
            ? `${t.zeroCloudBadge} (${t.localRequestsLabel}: ${audit.localRequests})`
            : `${t.localRequestsLabel}: ${audit.localRequests} · ${t.cloudRequestsCount(audit.cloudRequests)}`
          : "—";
        const md =
          lang === "ru"
            ? [
                "### Статус сессии XaLL Desktop",
                `- **Модель:** \`${activeThread.model}\` (Effort: \`${activeThread.effort}\`${activeThread.megaThink ? ", MegaThink" : ""})`,
                `- **Контекст:** \`${budget.formattedUsed} / ${budget.formattedLimit}\` (**${budget.pct}%**) · сообщений: **${activeThread.messages.length}**`,
                `- **GPU / VRAM:** ${gpuLine}`,
                `- **Приватность сети:** ${auditLine}`,
                budget.pct >= 60 ? "\n> Совет: введите `/compact` для сжатия ранней истории и освобождения контекста." : "",
              ].filter(Boolean).join("\n")
            : [
                "### XaLL Desktop Session Status",
                `- **Model:** \`${activeThread.model}\` (Effort: \`${activeThread.effort}\`${activeThread.megaThink ? ", MegaThink" : ""})`,
                `- **Context Window:** \`${budget.formattedUsed} / ${budget.formattedLimit}\` (**${budget.pct}%**) · messages: **${activeThread.messages.length}**`,
                `- **GPU / VRAM:** ${gpuLine}`,
                `- **Network Privacy:** ${auditLine}`,
                budget.pct >= 60 ? "\n> Tip: run `/compact` to compress older turns and reclaim context window." : "",
              ].filter(Boolean).join("\n");
        const statusMsg = {
          id: `sys_status_${Date.now()}`,
          role: "assistant" as const,
          content: md,
          createdAt: Date.now(),
        };
        setThreads((prev) =>
          prev.map((thr) =>
            thr.id === activeThread.id ? { ...thr, messages: [...thr.messages, statusMsg] } : thr,
          ),
        );
      }
      return true;
    }
    if (command === "compact") {
      if (!activeThread || isCompacting) return true;
      if (activeThread.messages.length < 3) {
        const noticeMsg = {
          id: `sys_cmp_${Date.now()}`,
          role: "assistant" as const,
          content: t.compactNothingToDo,
          createdAt: Date.now(),
        };
        setThreads((prev) =>
          prev.map((thr) =>
            thr.id === activeThread.id ? { ...thr, messages: [...thr.messages, noticeMsg] } : thr,
          ),
        );
        return true;
      }
      setIsCompacting(true);
      try {
        const res = await bridge.compactThread({
          threadId: activeThread.id,
          keepRecent: 4,
          focusNote: args || undefined,
        });
        if (res.thread) {
          const updatedThread = res.thread;
          const infoLine = t.compactDoneToast(
            res.compactedCount,
            formatCompactTokens(res.beforeTokens),
            formatCompactTokens(res.afterTokens),
          );
          const withNote = {
            ...updatedThread,
            messages: updatedThread.messages.map((m, idx) =>
              idx === 0 && m.isCompactSummary
                ? { ...m, content: `> **${infoLine}**\n\n${m.content}` }
                : m,
            ),
          };
          setThreads((prev) => prev.map((thr) => (thr.id === updatedThread.id ? withNote : thr)));
        }
      } finally {
        setIsCompacting(false);
      }
      return true;
    }
    if (command === "help") {
      if (activeThread) {
        const helpMsg = {
          id: `sys_help_${Date.now()}`,
          role: "assistant" as const,
          content: buildSlashHelpMarkdown("chat", lang),
          createdAt: Date.now(),
        };
        setThreads((prev) =>
          prev.map((thr) =>
            thr.id === activeThread.id ? { ...thr, messages: [...thr.messages, helpMsg] } : thr,
          ),
        );
      }
      return true;
    }
    if (command === "subagent" || command === "skill") {
      setActiveTab("code");
      return true;
    }

    const workflow = buildWorkflowPrompt(command, args, lang);
    if (workflow) {
      await handleSend(workflow, []);
      return true;
    }

    return false;
  };

  if (!ready) {
    return null;
  }

  if (isQuickMode) {
    return (
      <QuickEntry
        t={t}
        defaultModel={settings.defaultModel}
        defaultEffort={settings.defaultEffort}
        onPromote={(payload) => void bridge.promoteQuickPrompt(payload)}
        onClose={() => void bridge.closeQuickWindow()}
      />
    );
  }

  const connectedMcpCount = mcpServers.filter((s) => s.connected).length;

  return (
    <div className="app-shell">
      <header className="titlebar">
        <div className="titlebar-left">
          <div className="titlebar-brand">
            <XaLLMark size={16} />
            <span>{t.appName}</span>
          </div>
        </div>

        <div className="titlebar-right">
          <div className="titlebar-actions">
            <button
              type="button"
              className="win-btn"
              onClick={() => void bridge.windowControl("minimize")}
              aria-label={t.minimize}
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="win-btn"
              onClick={() => void bridge.windowControl("maximize")}
              aria-label={t.maximize}
            >
              <Square size={12} />
            </button>
            <button
              type="button"
              className="win-btn close"
              onClick={() => void bridge.windowControl("close")}
              aria-label={t.close}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      </header>

      <div className="workspace-body">
        <Sidebar
          t={t}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          threads={threads}
          activeThreadId={activeThread?.id ?? null}
          codeSessions={codeSessions}
          activeCodeSessionId={activeCodeSession?.id ?? null}
          projects={projects}
          externalProviders={settings.externalProviders || []}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          canCreateNewChat={!isOnEmptyNewChat}
          canCreateNewCodeChat={!isOnEmptyNewCodeChat}
          onNewChat={() => void handleNewChat(null)}
          onNewCodeChat={() => void handleNewCodeChat()}
          onSelectThread={(id) => {
            setActiveThreadId(id);
            setSelectedArtifactId(null);
            setArtifactDismissed(false);
          }}
          onDeleteThread={(id) => void handleDeleteThread(id)}
          onSelectCodeSession={handleSelectCodeSession}
          onDeleteCodeSession={(id) => void handleDeleteCodeSession(id)}
          health={health}
          hardware={hardware}
          audit={audit}
          onRefreshHealth={() => {
            void refreshHealth();
            void refreshHardwareAndAudit();
          }}
          onOpenSettings={() => {
            setSettingsInitialTab("appearance");
            setSettingsOpen(true);
          }}
          mcpCount={connectedMcpCount}
        />

        <main className="main-stage">
          {activeTab === "chat" && activeThread ? (
            <>
              <section className="chat-column" aria-label={t.tabChat}>
                <ChatView
                  t={t}
                  thread={activeThread}
                  project={activeProject}
                  externalProviders={settings.externalProviders || []}
                  isStreaming={Boolean(activeStreamId)}
                  activeArtifactId={activeArtifact?.id ?? null}
                  canCreateNewChat={!isOnEmptyNewChat}
                  onNewChat={() => void handleNewChat(activeThread.projectId)}
                  onForkFromMessage={(messageId) => {
                    void (async () => {
                      const forked = await bridge.forkThread(activeThread.id, messageId);
                      if (forked) {
                        setThreads((prev) => [forked, ...prev]);
                        setActiveThreadId(forked.id);
                        setSelectedArtifactId(null);
                        setArtifactDismissed(false);
                      }
                    })();
                  }}
                  onSelectArtifact={(art) => {
                    setSelectedArtifactId(art.id);
                    setArtifactDismissed(false);
                  }}
                  onQuickStarter={(prompt) => void handleSend(prompt, [])}
                />
                <Composer
                  t={t}
                  language={settings.language || "ru"}
                  skills={skills}
                  model={activeThread.model}
                  effort={activeThread.effort}
                  megaThink={activeThread.megaThink}
                  projectId={activeThread.projectId}
                  projects={projects}
                  externalProviders={settings.externalProviders || []}
                  contextBudget={computeThreadContextUsage(activeThread.messages, activeThread.model)}
                  isStreaming={Boolean(activeStreamId)}
                  isCompacting={isCompacting}
                  demoOpenDropdown={demoOpenDropdown}
                  demoSlashOpen={demoSlashOpen}
                  onModelChange={(model) => void handleUpdateActiveThread({ model })}
                  onEffortChange={(effort) => void handleUpdateActiveThread({ effort })}
                  onMegaThinkChange={(megaThink) => void handleUpdateActiveThread({ megaThink })}
                  onProjectChange={(projectId) => void handleUpdateActiveThread({ projectId })}
                  onShowStatus={() => void handleChatSlashCommand({ command: "status", args: "", raw: "/status" })}
                  onSlashCommand={handleChatSlashCommand}
                  onSend={(c, a) => void handleSend(c, a)}
                  onStop={() => {
                    if (activeStreamId) void bridge.stopStream(activeStreamId);
                  }}
                />
              </section>

              {activeArtifact ? (
                <ArtifactPane
                  t={t}
                  artifact={activeArtifact}
                  versions={artifactVersions}
                  theme={settings.theme}
                  onSelectVersion={(id) => setSelectedArtifactId(id)}
                  onSaveFile={(name, content) => void bridge.saveArtifactFile(name, content)}
                  onDelete={async (art) => {
                    const updated = await bridge.deleteThreadArtifact(
                      activeThread.id,
                      art.messageId,
                      art.id,
                    );
                    if (updated) {
                      setThreads((prev) =>
                        prev.map((thr) => (thr.id === updated.id ? updated : thr)),
                      );
                      setSelectedArtifactId(null);
                    }
                  }}
                  onClose={() => setArtifactDismissed(true)}
                />
              ) : null}
            </>
          ) : null}

          {activeTab === "compare" ? (
            <CompareView
              t={t}
              projects={projects}
              externalProviders={settings.externalProviders || []}
              defaultEffort={settings.defaultEffort}
              onStartCompare={(params) => bridge.compareModels(params)}
              onStopCompare={(id) => bridge.stopCompare(id)}
              onSubscribeCompare={(cb) => bridge.onCompareEvent(cb)}
              onPromoteWinner={async (params) => {
                const created = await bridge.promoteCompareWinner(params);
                setThreads((prev) => [created, ...prev]);
                setActiveThreadId(created.id);
                setSelectedArtifactId(null);
                setArtifactDismissed(false);
                setActiveTab("chat");
              }}
            />
          ) : null}

          {activeTab === "models" ? (
            <ModelsView
              t={t}
              lang={settings.language || "ru"}
              hardware={hardware}
              audit={audit}
              modelsDir={modelsDir}
              models={officialModels}
              onRefreshHardware={() => void refreshHardwareAndAudit()}
              onRefreshModels={() => void refreshOfficialModels()}
              onPickModelsDir={() => {
                void bridge.pickModelsDir().then((dir) => {
                  if (dir) {
                    setModelsDir(dir);
                    void refreshOfficialModels();
                  }
                });
              }}
              onDownloadModel={(modelId) => {
                void bridge.startModelDownload(modelId);
              }}
              onCancelDownload={(modelId) => {
                void bridge.cancelModelDownload(modelId);
              }}
              onDeleteModel={(modelId) => {
                void bridge.deleteOfficialModel(modelId).then(() => void refreshOfficialModels());
              }}
              onClearAudit={() => {
                void bridge.clearNetworkAudit().then(setAudit);
              }}
            />
          ) : null}

          {activeTab === "projects" ? (
            <ProjectsView
              t={t}
              projects={projects}
              onCreateProject={async (input) => {
                const created = await bridge.createProject(input);
                setProjects((prev) => [created, ...prev]);
                return created;
              }}
              onUpdateProject={async (id, patch) => {
                const updated = await bridge.updateProject(id, patch);
                if (updated) {
                  setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
                }
              }}
              onDeleteProject={async (id) => {
                await bridge.deleteProject(id);
                setProjects((prev) => prev.filter((p) => p.id !== id));
                setThreads((prev) => prev.map((t) => (t.projectId === id ? { ...t, projectId: null } : t)));
              }}
              onPickFiles={async (id) => {
                const updated = await bridge.pickProjectFiles(id);
                if (updated) {
                  setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
                }
              }}
              onPickFolder={async (id) => {
                const res = await bridge.pickProjectFolder(id);
                if (res.project) {
                  setProjects((prev) => prev.map((p) => (p.id === id ? res.project! : p)));
                }
                return { addedCount: res.addedCount, skippedCount: res.skippedCount };
              }}
              onSearchRag={(id, query) => bridge.searchProjectRag(id, query, 5)}
              onRemoveFile={async (id, fileId) => {
                const updated = await bridge.removeProjectFile(id, fileId);
                if (updated) {
                  setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
                }
              }}
              onStartChatInProject={(projectId) => void handleNewChat(projectId)}
            />
          ) : null}

          {activeTab === "code" && activeCodeSession ? (
            <CodeWorkspace
              t={t}
              language={settings.language || "ru"}
              bridge={bridge}
              session={activeCodeSession}
              initialDir={workspaceError ? "" : settings.workspaceDir}
              workspaceError={workspaceError}
              recentDirs={settings.recentWorkspaces || []}
              mcpServers={mcpServers}
              externalProviders={settings.externalProviders || []}
              defaultModel={settings.defaultModel}
              demoSlashOpen={demoSlashOpen}
              onMutateSession={mutateCodeSession}
              onRegisterRunOwner={registerCodeRunOwner}
              onOpenSettings={() => {
                setSettingsInitialTab("appearance");
                setSettingsOpen(true);
              }}
              onOpenMcpSettings={() => {
                setSettingsInitialTab("mcp");
                setSettingsOpen(true);
              }}
              onOpenStore={() => setActiveTab("store")}
              onWorkspaceDirChanged={(next) => {
                const dir = next.workspaceDir;
                setWorkspaceError("");
                setSettings(next);
                mutateCodeSession(activeCodeSession.id, (prev) => ({ ...prev, workspaceDir: dir }), true);
                void bridge.listSkills(dir).then(setSkills);
              }}
            />
          ) : null}

          {activeTab === "store" ? (
            <SkillsStoreView
              t={t}
              language={settings.language || "ru"}
              bridge={bridge}
              installedSkills={skills}
              workspaceDir={settings.workspaceDir}
              registryRepo={settings.skillsRegistryRepo || "mibuchik/xall-skills"}
              onSkillsChanged={async () => {
                const refreshed = await bridge.listSkills(settings.workspaceDir || undefined);
                setSkills(refreshed);
              }}
            />
          ) : null}
        </main>
      </div>

      <SettingsDialog
        t={t}
        open={settingsOpen}
        initialTab={settingsInitialTab}
        settings={settings}
        mcpConfigPath={mcpConfigPath}
        mcpServers={mcpServers}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={async (patch) => {
          const next = await bridge.saveSettings(patch);
          setSettings(next);
          void refreshHealth();
        }}
        onSaveExternalProvider={async (input) => {
          const nextProviders = await bridge.saveExternalProvider(input);
          setSettings((prev) => ({ ...prev, externalProviders: nextProviders }));
        }}
        onDeleteExternalProvider={async (providerId) => {
          const nextProviders = await bridge.deleteExternalProvider(providerId);
          setSettings((prev) => ({ ...prev, externalProviders: nextProviders }));
        }}
        onTestExternalProvider={(input) => bridge.testExternalProvider(input)}
        onSaveMcpServer={async (name: string, cfg: McpServerConfig) => {
          const next = await bridge.saveMcpServer(name, cfg);
          setMcpServers(next);
        }}
        onRemoveMcpServer={async (name: string) => {
          const next = await bridge.removeMcpServer(name);
          setMcpServers(next);
        }}
        onReloadMcp={async () => {
          const next = await bridge.reloadMcpServers();
          setMcpServers(next);
        }}
      />
    </div>
  );
}
