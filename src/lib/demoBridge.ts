import type {
  ApiHealth,
  AppSettings,
  ChatMessage,
  ChatThread,
  CodeFileNode,
  CodeGitState,
  CodeRunEvent,
  McpServerStatus,
  Project,
  ShellTaskEvent,
  SideQuestionRecord,
  SkillEntry,
  StreamEvent,
  WorkspaceArtifactEntry,
  XaLLDesktopBridge,
} from "./types";

const DEMO_HTML_ARTIFACT = `<!doctype html>
<html lang="en">
<head>
<style>
  body {
    font-family: "Inter", "Geist", system-ui, sans-serif;
    background: light-dark(#f5f3ee, #1f1e1c);
    color: light-dark(#1f1e1b, #ecebe4);
    margin: 0;
    padding: 28px;
  }
  .card {
    background: light-dark(#ffffff, #272623);
    border: 1px solid light-dark(rgba(31,30,27,0.10), rgba(255,250,238,0.09));
    border-radius: 16px;
    padding: 24px;
    max-width: 540px;
    margin: 0 auto;
  }
  .eyebrow {
    color: light-dark(#2c7a84, #6db5be);
    font-size: 11px;
    letter-spacing: .1em;
    text-transform: uppercase;
    font-weight: 600;
  }
  h1 { margin: 8px 0 4px; font-size: 19px; font-weight: 560; letter-spacing: -0.02em; }
  p { margin: 0 0 20px; color: light-dark(#5c5950, #aba89f); font-size: 13.5px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px; }
  .metric {
    background: light-dark(#f5f3ee, #1f1e1c);
    border: 1px solid light-dark(rgba(31,30,27,0.08), rgba(255,250,238,0.06));
    border-radius: 12px;
    padding: 13px;
  }
  .label { font-size: 11.5px; color: light-dark(#848076, #7c7971); }
  .val { font-size: 20px; font-weight: 560; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .val.accent { color: light-dark(#2c7a84, #6db5be); }
  .bar-wrap { height: 6px; background: light-dark(#e8e4dc, #34322e); border-radius: 99px; overflow: hidden; margin-top: 10px; }
  .bar { height: 100%; width: 78%; background: light-dark(#2c7a84, #6db5be); transition: width .25s ease; }
  button {
    background: light-dark(#2c7a84, #6db5be);
    color: light-dark(#faf9f6, #111819);
    border: 0;
    border-radius: 9px;
    padding: 8px 14px;
    font-weight: 560;
    font-size: 12.5px;
    cursor: pointer;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="eyebrow">XaLL Local Telemetry</div>
    <h1>Single-GPU Inference Queue</h1>
    <p>Sandboxed interactive HTML artifact running with zero parent DOM access.</p>
    <div class="grid">
      <div class="metric"><div class="label">Active Model</div><div class="val accent" style="font-size:15px">LeM v2</div></div>
      <div class="metric"><div class="label">Throughput</div><div class="val" id="tps">64.2 t/s</div></div>
      <div class="metric"><div class="label">Context</div><div class="val">64K</div></div>
    </div>
    <div class="bar-wrap"><div class="bar" id="bar"></div></div>
    <div style="margin-top:16px;display:flex;justify-content:space-between;align-items:center">
      <span style="font-size:12px;color:light-dark(#848076,#7c7971)">TurboQuant KV · Q5_K_M</span>
      <button id="pulse">Simulate Burst</button>
    </div>
  </div>
  <script>
    const btn = document.getElementById("pulse");
    const tps = document.getElementById("tps");
    const bar = document.getElementById("bar");
    let step = 0;
    const states = [
      ["64.2 t/s", "78%"],
      ["71.8 t/s", "91%"],
      ["58.4 t/s", "68%"]
    ];
    btn.addEventListener("click", () => {
      step = (step + 1) % states.length;
      tps.textContent = states[step][0];
      bar.style.width = states[step][1];
    });
  </script>
</body>
</html>`;

export function createBrowserDemoBridge(): XaLLDesktopBridge {
  const now = Date.now();
  let settings: AppSettings = {
    apiUrl: "http://127.0.0.1:8787",
    keyPath: "~/.config/xall-api/personal.key",
    defaultModel: "xallmi-lem",
    defaultEffort: "high",
    megaThink: false,
    workspaceDir: "~/projects/xall-desktop",
    recentWorkspaces: ["~/projects/xall-desktop", "~/projects/xall-api", "~/projects/xall-ai"],
    theme: "warm-charcoal",
    language: "ru",
  };

  let projects: Project[] = [
    {
      id: "prj_demo_1",
      name: "XaLL Runtime Architecture",
      description: "System prompt & design notes for local inference gateway and desktop client.",
      systemPrompt:
        "Act as a principal systems engineer. Keep outputs concise, verify edge cases, and emit interactive previews using <xall-artifact> when helpful.",
      files: [
        {
          id: "pf_1",
          name: "gateway-spec.md",
          content: "# XaLL API Gateway\nExposes /v1/messages, /v1/chat/completions, and /v1/responses on 127.0.0.1:8787.",
          size: 108,
          addedAt: now - 3600_000,
        },
        {
          id: "pf_2",
          name: "effort-tiers.json",
          content: '{"levels":["ultra_low","low","advanced","high","mega","ultra","over_ultra"]}',
          size: 78,
          addedAt: now - 1800_000,
        },
      ],
      createdAt: now - 7200_000,
      updatedAt: now - 1800_000,
    },
  ];

  let threads: ChatThread[] = [
    {
      id: "thr_demo_1",
      title: "Build interactive GPU telemetry card",
      projectId: "prj_demo_1",
      model: "xallmi-lem",
      effort: "high",
      megaThink: false,
      createdAt: now - 600_000,
      updatedAt: now - 60_000,
      messages: [
        {
          id: "msg_u1",
          role: "user",
          content: "Check local gateway status via MCP and render a live telemetry preview card as an interactive artifact.",
          createdAt: now - 300_000,
        },
        {
          id: "msg_a1",
          role: "assistant",
          model: "xallmi-lem",
          effort: "high",
          thinking:
            "1. Query local gateway status via the registered stdio MCP tool.\n2. Confirm single-GPU queue lease and 64K TurboQuant context.\n3. Emit a self-contained HTML artifact using the official XaLL dark slate palette (#090d16 / #68d0dd) so it renders cleanly inside the isolated sandbox iframe.",
          thinkingMs: 1420,
          toolCalls: [
            {
              id: "toolu_demo_1",
              serverName: "xall-local",
              toolName: "gateway_status",
              input: { endpoint: "http://127.0.0.1:8787/v1/status" },
              output: '{"gateway":"ok","upstream":"xall-turbo","active_model":"xallmi-lem","ctx":65536}',
              status: "done",
            },
          ],
          content:
            "Verified the local **XaLL API** gateway on `127.0.0.1:8787` — `xallmi-lem` is healthy with a 64K TurboQuant context window.\n\nI built an isolated interactive preview card in the Artifacts pane on the right. Click **Simulate Burst** inside the sandbox to test state updates.\n\n" +
            `<xall-artifact identifier="gpu-telemetry" type="html" title="Single-GPU Queue Telemetry">${DEMO_HTML_ARTIFACT}</xall-artifact>`,
          createdAt: now - 290_000,
        },
      ],
    },
    {
      id: "thr_demo_2",
      title: "Refactor Anthropic SSE parser edge cases",
      projectId: null,
      model: "xallbi-ion",
      effort: "mega",
      megaThink: true,
      createdAt: now - 86_400_000,
      updatedAt: now - 86_400_000,
      messages: [],
    },
  ];

  let mcpServers: McpServerStatus[] = [
    {
      name: "filesystem",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", "~/projects"],
      disabled: false,
      connected: true,
      tools: [
        {
          serverName: "filesystem",
          name: "read_file",
          fullName: "mcp__filesystem__read_file",
          description: "Read a UTF-8 file from an allowed local workspace directory.",
          inputSchema: { type: "object", properties: { path: { type: "string" } } },
        },
        {
          serverName: "filesystem",
          name: "search_files",
          fullName: "mcp__filesystem__search_files",
          description: "Search filenames matching a glob pattern.",
          inputSchema: { type: "object", properties: { pattern: { type: "string" } } },
        },
      ],
    },
  ];

  const streamListeners = new Set<(ev: StreamEvent) => void>();
  const codeListeners = new Set<(ev: CodeRunEvent) => void>();
  const shellListeners = new Set<(ev: ShellTaskEvent) => void>();

  let sideQuestions: SideQuestionRecord[] = [
    {
      id: "sq_demo_1",
      workspaceDir: "~/projects/xall-desktop",
      title: "Проверка генерации кода и streaming SSE",
      prompt: "Как гарантировать, что AbortController освободит GPU-слот при обрыве SSE?",
      thinking: "Check finally block in apiClient.ts and SingleGPUQueue lease release on CancelledError.",
      answer: "В `electron/apiClient.ts` `AbortController` удаляется в `finally`, а на стороне `xall-api` FastAPI генератор освобождает семафор `SingleGPUQueue` внутри `finally` при `asyncio.CancelledError`.",
      model: "xallmi-lem",
      status: "done",
      createdAt: now - 420_000,
    },
    {
      id: "sq_demo_2",
      workspaceDir: "~/projects/xall-desktop",
      title: "Model Identification And Capabilities",
      prompt: "Какие уровни Effort поддерживает XaLL API?",
      answer: "Поддерживаются 7 уровней: `ultra_low`, `low`, `advanced`, `high`, `mega`, `ultra`, `over_ultra` + флаг `mega_think`.",
      model: "xallmi-lem",
      status: "done",
      createdAt: now - 900_000,
    },
    {
      id: "sq_demo_3",
      workspaceDir: "~/projects/xall-desktop",
      title: "Изоляция blob iframe для Артефактов",
      prompt: "Почему нельзя добавлять allow-same-origin к allow-scripts?",
      answer: "Комбинация `allow-scripts allow-same-origin` позволяет коду внутри iframe снять свой же атрибут `sandbox` и получить доступ к родительскому DOM.",
      model: "xallmi-lem",
      status: "done",
      createdAt: now - 1600_000,
    },
  ];

  let workspaceArtifacts: WorkspaceArtifactEntry[] = [
    {
      id: "note_demo_1",
      title: "Xall Code Overview Panel Plan",
      relPath: "plans/overview_panel.md",
      source: "note",
      updatedAt: now - 120_000,
      content: "# Overview Panel\n\n- Review (per-file Git Diff)\n- Files (searchable tree + line numbers)\n- Terminal (live bash runner)\n- Side Questions & Subagents",
    },
    {
      id: "repo:README.md",
      title: "README",
      relPath: "README.md",
      fullPath: "/demo/README.md",
      source: "repo",
      updatedAt: now - 3600_000,
      content: "# XaLL Desktop\n\nNative Linux/Wayland AI workspace for XaLLmi LeM and XaLLbi IoN.",
    },
    {
      id: "note_demo_2",
      title: "Xall Animations Plan",
      relPath: "plans/animations.md",
      source: "note",
      updatedAt: now - 5400_000,
      content: "# Expressive Spring Motion\n\nUses `@starting-style`, `transition-behavior: allow-discrete`, `overlay`, and inline `linear()` springs.",
    },
  ];

  const demoTree: CodeFileNode[] = [
    {
      name: "electron",
      path: "/demo/electron",
      relPath: "electron",
      isDir: true,
      children: [
        { name: "main.ts", path: "/demo/electron/main.ts", relPath: "electron/main.ts", isDir: false },
        { name: "apiClient.ts", path: "/demo/electron/apiClient.ts", relPath: "electron/apiClient.ts", isDir: false },
        { name: "mcpHost.ts", path: "/demo/electron/mcpHost.ts", relPath: "electron/mcpHost.ts", isDir: false },
      ],
    },
    {
      name: "src",
      path: "/demo/src",
      relPath: "src",
      isDir: true,
      children: [
        { name: "App.tsx", path: "/demo/src/App.tsx", relPath: "src/App.tsx", isDir: false },
        { name: "ArtifactPane.tsx", path: "/demo/src/ArtifactPane.tsx", relPath: "src/ArtifactPane.tsx", isDir: false },
      ],
    },
    { name: "package.json", path: "/demo/package.json", relPath: "package.json", isDir: false },
  ];

  const apiDiff = `diff --git a/electron/apiClient.ts b/electron/apiClient.ts
@@ -174,6 +174,8 @@
   const body = {
     model,
     effort,
+    mega_think: megaThink,
+    stream: true,
     messages: anthMessages,
   };`;

  const paneDiff = `diff --git a/src/components/ArtifactPane.tsx b/src/components/ArtifactPane.tsx
@@ -34,4 +34,5 @@
-  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
+  const url = URL.createObjectURL(
+    new Blob([html], { type: "text/html;charset=utf-8" }),
+  );`;

  const demoGit: CodeGitState = {
    isGitRepo: true,
    branch: "main",
    statusLines: ["M  electron/apiClient.ts", "M  src/components/ArtifactPane.tsx"],
    diff: `${apiDiff}\n${paneDiff}`,
    files: [
      { path: "electron/apiClient.ts", status: "M", added: 2, removed: 0, diff: apiDiff },
      { path: "src/components/ArtifactPane.tsx", status: "M", added: 3, removed: 1, diff: paneDiff },
    ],
    totalAdded: 5,
    totalRemoved: 1,
  };

  return {
    async getInitialState() {
      const params = new URLSearchParams(window.location.search);
      return {
        threads,
        projects,
        settings,
        isQuickMode: params.get("mode") === "quick",
      };
    },
    async getApiHealth(): Promise<ApiHealth> {
      return {
        gatewayReachable: true,
        upstreamReachable: true,
        models: ["xallmi-lem", "xallbi-ion", "xall-auto"],
        hasKey: true,
      };
    },
    async saveSettings(patch) {
      settings = { ...settings, ...patch };
      return settings;
    },
    async createThread(opts) {
      const t: ChatThread = {
        id: `thr_${Date.now()}`,
        title: opts?.title || "New chat",
        projectId: opts?.projectId ?? null,
        model: opts?.model || settings.defaultModel,
        effort: opts?.effort || settings.defaultEffort,
        megaThink: settings.megaThink,
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      threads = [t, ...threads];
      return t;
    },
    async updateThread(id, patch) {
      const t = threads.find((item) => item.id === id);
      if (!t) return null;
      Object.assign(t, patch, { updatedAt: Date.now() });
      return { ...t };
    },
    async deleteThread(id) {
      threads = threads.filter((t) => t.id !== id);
      return true;
    },
    async createProject(input) {
      const p: Project = {
        id: `prj_${Date.now()}`,
        ...input,
        files: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      projects = [p, ...projects];
      return p;
    },
    async updateProject(id, patch) {
      const p = projects.find((item) => item.id === id);
      if (!p) return null;
      Object.assign(p, patch, { updatedAt: Date.now() });
      return { ...p };
    },
    async deleteProject(id) {
      projects = projects.filter((p) => p.id !== id);
      return true;
    },
    async pickProjectFiles(projectId) {
      return projects.find((p) => p.id === projectId) || null;
    },
    async removeProjectFile(projectId, fileId) {
      const p = projects.find((item) => item.id === projectId);
      if (!p) return null;
      p.files = p.files.filter((f) => f.id !== fileId);
      return { ...p };
    },
    async sendMessage(params) {
      const streamId = `str_${Date.now()}`;
      const userMessage: ChatMessage = {
        id: `msg_u_${Date.now()}`,
        role: "user",
        content: params.content,
        attachments: params.attachments,
        createdAt: Date.now(),
      };
      const assistantMessage: ChatMessage = {
        id: `msg_a_${Date.now()}`,
        role: "assistant",
        content: "",
        thinking: "",
        model: params.model || settings.defaultModel,
        effort: params.effort || settings.defaultEffort,
        createdAt: Date.now(),
      };
      setTimeout(() => {
        for (const cb of streamListeners) {
          cb({ streamId, threadId: params.threadId, type: "thinking_delta", delta: "Analyzing prompt in preview mode..." });
          cb({
            streamId,
            threadId: params.threadId,
            type: "text_delta",
            delta: "Browser preview mode active. Launch `xall-desktop` via Electron to stream live tokens from `XaLL API`.",
          });
          cb({ streamId, threadId: params.threadId, type: "done" });
        }
      }, 120);
      return { streamId, userMessage, assistantMessage };
    },
    async stopStream() {},
    onStreamEvent(cb) {
      streamListeners.add(cb);
      return () => streamListeners.delete(cb);
    },
    onQuickPromote() {
      return () => {};
    },
    async promoteQuickPrompt() {},
    async closeQuickWindow() {},
    async saveArtifactFile() {
      return null;
    },
    async listMcpServers() {
      return { configPath: "~/.config/xall-desktop/mcp.json", servers: mcpServers };
    },
    async saveMcpServer(name, cfg) {
      mcpServers = [
        ...mcpServers.filter((s) => s.name !== name),
        { name, command: cfg.command, args: cfg.args || [], disabled: Boolean(cfg.disabled), connected: !cfg.disabled, tools: [] },
      ];
      return mcpServers;
    },
    async removeMcpServer(name) {
      mcpServers = mcpServers.filter((s) => s.name !== name);
      return mcpServers;
    },
    async reloadMcpServers() {
      return mcpServers;
    },
    async pickWorkspaceDir() {
      return settings.workspaceDir;
    },
    async getWorkspaceTree() {
      return demoTree;
    },
    async readWorkspaceFile(fp) {
      return {
        content: `// Preview of ${fp}\nexport const XALL_GATEWAY = "http://127.0.0.1:8787";\n`,
        truncated: false,
      };
    },
    async getWorkspaceGit() {
      return demoGit;
    },
    async discardWorkspaceFile() {
      return { ok: true };
    },
    async runCodeAgent({ prompt }) {
      const runId = `run_${Date.now()}`;
      setTimeout(() => {
        for (const cb of codeListeners) {
          cb({ runId, type: "stdout", chunk: `[xall-code] Running task: ${prompt}\n` });
          cb({ runId, type: "exit", exitCode: 0 });
        }
      }, 150);
      return { runId };
    },
    async stopCodeAgent() {},
    onCodeRunEvent(cb) {
      codeListeners.add(cb);
      return () => codeListeners.delete(cb);
    },
    async runShellCommand({ command }) {
      const taskId = `sh_${Date.now()}`;
      setTimeout(() => {
        for (const cb of shellListeners) {
          cb({ taskId, type: "stdout", chunk: `$ ${command}\n4 passed (8 tests) in 0.34s\n` });
          cb({ taskId, type: "exit", exitCode: 0 });
        }
      }, 120);
      return { taskId };
    },
    async stopShellCommand() {},
    onShellEvent(cb) {
      shellListeners.add(cb);
      return () => shellListeners.delete(cb);
    },
    async listWorkspaceArtifacts() {
      return workspaceArtifacts;
    },
    async saveWorkspaceNote(_dir, title, content) {
      const entry: WorkspaceArtifactEntry = {
        id: `note_${Date.now()}`,
        title,
        relPath: `notes/${title}.md`,
        source: "note",
        updatedAt: Date.now(),
        content,
      };
      workspaceArtifacts = [entry, ...workspaceArtifacts];
      return entry;
    },
    async listSideQuestions() {
      return sideQuestions;
    },
    async askSideQuestion({ dir, prompt, model }) {
      const rec: SideQuestionRecord = {
        id: `sq_${Date.now()}`,
        workspaceDir: dir,
        title: prompt.slice(0, 52),
        prompt,
        answer: "Demo preview answer. Run inside Electron with XaLL API active for live answers.",
        model: model || settings.defaultModel,
        status: "done",
        createdAt: Date.now(),
      };
      sideQuestions = [rec, ...sideQuestions];
      return rec;
    },
    async deleteSideQuestion(id) {
      sideQuestions = sideQuestions.filter((q) => q.id !== id);
      return true;
    },
    async listSkills(): Promise<SkillEntry[]> {
      return [
        {
          id: "clean-code-engineer",
          name: "clean-code-engineer",
          description: "Стандарты чистого и надёжного production-кода с самопроверкой и защитой от ошибок.",
          source: "global",
          filePath: "~/.agents/skills/clean-code-engineer/SKILL.md",
        },
        {
          id: "diagnosing-bugs",
          name: "diagnosing-bugs",
          description: "Систематическая диагностика сложных багов и регрессий производительности.",
          source: "global",
          filePath: "~/.agents/skills/diagnosing-bugs/SKILL.md",
        },
        {
          id: "dispatching-parallel-agents",
          name: "dispatching-parallel-agents",
          description: "Распределение независимых подзадач по параллельным субагентам без конфликтов.",
          source: "global",
          filePath: "~/.agents/skills/dispatching-parallel-agents/SKILL.md",
        },
        {
          id: "ui-ux-pro-max",
          name: "ui-ux-pro-max",
          description: "Дизайн-системы, типографика, палитры, доступность и микро-анимации интерфейсов.",
          source: "global",
          filePath: "~/.agents/skills/ui-ux-pro-max/SKILL.md",
        },
      ];
    },
    async readSkill(skillId: string) {
      const list = await this.listSkills();
      const found = list.find((s) => s.id === skillId);
      if (!found) return null;
      return {
        skill: found,
        content: `# ${found.name}\n\n${found.description}\n\n## Правила работы\n- Проверяй первопричины напрямую в коде.\n- Запускай сборку и тесты перед завершением задачи.`,
      };
    },
    async windowControl() {},
  };
}
