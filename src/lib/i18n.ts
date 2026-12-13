import type { AppLanguage, AppTheme, EffortLevel } from "./types";

export interface UiStrings {
  // Titlebar & window controls
  appName: string;
  minimize: string;
  maximize: string;
  close: string;

  // Sidebar
  workspaceNav: string;
  newChat: string;
  alreadyInNewChat: string;
  newCodeChat: string;
  alreadyInNewCodeChat: string;
  tabChat: string;
  tabProjects: string;
  tabCode: string;
  tabStore: string;
  filterChats: string;
  recentChats: string;
  noMatchingChats: string;
  deleteChat: string;
  filterCodeChats: string;
  recentCodeChats: string;
  noMatchingCodeChats: string;
  deleteCodeChat: string;
  checkingApi: string;
  apiOnline: string;
  apiGatewayBusy: string;
  apiOffline: string;
  refreshStatus: string;
  settingsAndMcp: string;
  mcpUnit: string;

  // Chat view
  heroTitle: string;
  heroSubtitle: string;
  starters: Array<{ title: string; desc: string; prompt: string }>;
  thinkingNow: string;
  thoughtFor: (secs: string) => string;
  reasoningTrace: string;
  toolInput: string;
  toolOutput: string;
  toolStatus: Record<"running" | "done" | "error", string>;
  generating: string;
  artifactOpenHint: string;
  copy: string;
  copied: string;

  // Composer
  composerPlaceholder: string;
  attachFiles: string;
  modelLabel: string;
  effortPrefix: string;
  effortLabel: string;
  megaThinkTitle: string;
  projectLabel: string;
  noProject: string;
  projectPrefix: string;
  stopGeneration: string;
  sendMessage: string;
  removeItem: (name: string) => string;

  // Models & Efforts
  modelDescriptions: Record<string, string>;
  effortLabels: Record<EffortLevel, string>;
  effortDescriptions: Record<EffortLevel, string>;

  // Artifacts pane
  preview: string;
  code: string;
  copySource: string;
  saveToFile: string;
  expandPane: string;
  restoreWidth: string;
  closePane: string;
  deleteArtifact: string;
  artifactVersion: string;

  // Projects view
  projectsTitle: string;
  projectsSubtitle: string;
  newProject: string;
  noProjectsYet: string;
  noDescription: string;
  filesCount: (n: number) => string;
  startChatInProject: string;
  saveChanges: string;
  saved: string;
  deleteProject: string;
  projectName: string;
  projectDescription: string;
  projectSystemPrompt: string;
  projectFilesHeading: (n: number) => string;
  attachLocalFiles: string;
  noProjectFiles: string;
  selectOrCreateProject: string;
  defaultNewProjectName: string;
  defaultNewProjectDesc: string;
  defaultNewProjectPrompt: string;

  // Code workspace
  codeTitle: string;
  changedCount: (n: number) => string;
  refresh: string;
  openFolder: string;
  filesHeading: string;
  noFilesVisible: string;
  gitStatusAndDiff: string;
  filePreview: string;
  gitDiffTab: string;
  fileTab: string;
  notGitRepo: string;
  workingTreeClean: (branch: string) => string;
  changedFilesLabel: string;
  clickFileHint: string;
  codeAgentTitle: string;
  running: string;
  idle: string;
  codeConsoleReady: string;
  codePromptPlaceholder: string;
  stopAgent: string;
  runCodeAgent: string;
  stoppedByUser: string;
  processExited: (code: number) => string;
  codeRecentRepos: string;
  codeToggleInspector: string;
  codeChangesTab: string;
  codeFilesTab: string;
  codeAllChanges: string;
  codeFilterFiles: string;
  codeAttachContext: string;
  codeDiscardFile: string;
  codeConfirmDiscard: string;
  codeCancel: string;
  codeContinueSession: string;
  codeContinueHint: string;
  codeWorktree: string;
  codeWorktreeHint: string;
  codeClearHistory: string;
  codeRerun: string;
  codeDoneBadge: string;
  codeFailedBadge: string;
  codeHeroTitle: string;
  codeHeroSubtitle: string;
  codeStarters: Array<{ title: string; desc: string; prompt: string }>;
  codeCopyDiff: string;
  codeOpenFile: string;
  codeNoDiffForFile: string;
  snapshotModeBadge: string;
  snapshotClean: string;
  snapshotResetBaseline: string;
  snapshotInitGit: string;
  snapshotLimitedHint: string;
  codeNoFolderTitle: string;
  codeNoFolderDesc: string;
  codeSaveArtifact: string;
  codeSavedArtifact: string;
  codeWorkTrace: string;
  codeThinkingLabel: string;
  codeToolsCount: (n: number) => string;
  codeRawLogLabel: string;
  codeWorkingStatus: string;
  // Code Overview right panel
  ovTitle: string;
  ovBack: string;
  ovReview: string;
  ovFiles: string;
  ovTerminal: string;
  ovExtensions: string;
  ovSkills: string;
  ovSkillsSearch: string;
  ovNoSkills: string;
  ovUseSkill: string;
  ovMcpSection: string;
  ovSubagents: string;
  ovSideQuestions: string;
  ovBackgroundTasks: string;
  ovArtifacts: string;
  ovSeeAll: string;
  ovShowLess: string;
  ovNoSubagents: string;
  ovNoSideQuestions: string;
  ovNoBackgroundTasks: string;
  ovNoArtifacts: string;
  ovLaunchSubagent: string;
  ovSubagentPlaceholder: string;
  ovAskSideQuestion: string;
  ovSideQuestionPlaceholder: string;
  ovTerminalPlaceholder: string;
  ovTerminalRun: string;
  ovTerminalEmpty: string;
  ovOpenMcpSettings: string;
  ovNoMcpConnected: string;
  ovNewNote: string;
  ovNoteTitlePlaceholder: string;
  ovNoteBodyPlaceholder: string;
  ovSaveNote: string;
  ovThinking: string;
  // Slash command menu
  slashMenuLabel: string;
  slashMenuKeysHint: string;
  slashCatPanel: string;
  slashCatAgent: string;
  slashCatWorkflow: string;
  slashCatSession: string;
  slashTriggerTitle: string;

  // Skills Store
  storeTitle: string;
  storeSubtitle: (count: number, repo: string) => string;
  storeFeaturedBadge: string;
  storeSearchPlaceholder: string;
  storeAllCategories: string;
  storeInstalledFilter: string;
  storeScopeGlobal: string;
  storeScopeRepo: string;
  storeInstall: string;
  storeInstalling: string;
  storeInstalled: string;
  storeUpdate: string;
  storeUninstall: string;
  storePreview: string;
  storeLoading: string;
  storeLoadError: string;
  storeRetry: string;
  storeEmptyMatch: string;
  storeFilesCount: (n: number) => string;
  storeOpenStore: string;
  storeRegistryRepoLabel: string;
  storePreviewLoading: string;
  storePreviewFilesTitle: string;
  storeInstalledIn: (scope: "global" | "repo") => string;

  // Settings dialog
  settingsTitle: string;
  tabAppearance: string;
  tabApi: string;
  tabMcp: string;
  tabQuick: string;
  languageHeading: string;
  languageHint: string;
  themeHeading: string;
  themeHint: string;
  themes: Record<AppTheme, { name: string; desc: string }>;
  apiUrlLabel: string;
  apiKeyPathLabel: string;
  defaultModelLabel: string;
  defaultEffortLabel: string;
  saveApiSettings: string;
  externalApisHeading: string;
  externalApisHint: string;
  externalApisEmpty: string;
  externalPresetsLabel: string;
  externalAddTitle: string;
  externalEditTitle: string;
  externalNameLabel: string;
  externalProtocolLabel: string;
  externalBaseUrlLabel: string;
  externalApiKeyLabel: string;
  externalApiKeySavedHint: (hint: string) => string;
  externalClearSavedKey: string;
  externalModelsLabel: string;
  externalModelsHint: string;
  externalTestBtn: string;
  externalTestingBtn: string;
  externalTestOk: (ms: number, count: number) => string;
  externalSaveBtn: string;
  externalCancelBtn: string;
  externalEditBtn: string;
  externalModelsCount: (n: number) => string;
  externalKeyStored: string;
  externalNoKey: string;
  externalUseFetchedModels: string;
  externalProtocolNames: Record<"openai-compatible" | "anthropic" | "gemini", string>;
  externalProtocolDescs: Record<"openai-compatible" | "anthropic" | "gemini", string>;
  closeBtn: string;
  mcpConfigPrefix: string;
  reloadAll: string;
  noMcpServers: string;
  mcpToolsCount: (n: number) => string;
  enable: string;
  disable: string;
  addMcpTitle: string;
  mcpNamePlaceholder: string;
  mcpCmdPlaceholder: string;
  mcpArgsPlaceholder: string;
  addAndConnect: string;
  quickEntryIntro: string;
  quickEntryHint: string;

  // Quick Entry
  quickPlaceholder: string;
  quickFooterHint: string;
  quickOpenAction: string;

  // v0.2.0: Models, Hardware Telemetry, Network Audit, Compare & RAG
  tabCompare: string;
  tabModels: string;
  branchBadge: string;
  forkFromHere: string;
  forkFromHereHint: string;
  ragSourcesCount: (n: number) => string;
  ragEnabledBadge: string;
  ragDisabledBadge: string;
  indexLocalFolder: string;
  ragFolderImported: (added: number, skipped: number) => string;
  ragTestPlaceholder: string;
  ragTestButton: string;
  modelsTitle: string;
  modelsSubtitle: string;
  gpuUnavailable: string;
  networkAuditTitle: string;
  zeroCloudBadge: string;
  cloudRequestsCount: (n: number) => string;
  localRequestsLabel: string;
  registryRequestsLabel: string;
  cloudRequestsLabel: string;
  inspectLog: string;
  hideLog: string;
  clearLog: string;
  noNetworkEvents: string;
  modelsFolderLabel: string;
  changeFolder: string;
  modelInstalled: string;
  downloadModel: string;
  resumeDownload: string;
  cancelDownload: string;
  deleteModel: string;
  verifyingSha256: string;
  downloadError: string;
  compareTitle: string;
  compareSubtitle: string;
  compareModeSequential: string;
  compareModeParallel: string;
  compareQueued: string;
  compareQueuedHint: string;
  compareEmptySlot: string;
  comparePlaceholder: string;
  runCompare: string;
  continueWithWinner: string;

  // v0.3.0: Workspace Memory (AGENTS.md), Permissions, Checkpoints, Compact/Status, Diff Comments & Automations
  agentsMdLabel: string;
  agentsMdLoaded: string;
  agentsMdMissing: string;
  agentsMdEditorTitle: string;
  agentsMdRepoTab: string;
  agentsMdGlobalTab: string;
  agentsMdGenerateBtn: string;
  agentsMdSaveBtn: string;
  agentsMdSavedNotice: string;
  agentsMdHint: string;
  permissionModeLabel: string;
  permissionLabels: Record<"read-only" | "workspace-write" | "full-auto", string>;
  permissionDescriptions: Record<"read-only" | "workspace-write" | "full-auto", string>;
  homeFullAutoBadge: string;
  undoCheckpointBtn: string;
  undoRolledBackBadge: string;
  undoRunningLabel: string;
  contextUsageTitle: (used: string, limit: string, pct: number) => string;
  compactingNow: string;
  compactDoneToast: (count: number, before: string, after: string) => string;
  compactNothingToDo: string;
  diffScopeUncommitted: string;
  diffScopeBasePrefix: string;
  diffAddComment: string;
  diffCommentPlaceholder: string;
  diffCommentSave: string;
  diffQueuedCount: (n: number) => string;
  diffSendCommentsToAgent: string;
  diffClearComments: string;
  ovAutomations: string;
  automationsEmpty: string;
  automationsCreateTitle: string;
  automationsNamePlaceholder: string;
  automationsPromptPlaceholder: string;
  automationsKindAgent: string;
  automationsKindShell: string;
  automationsIntervalLabel: string;
  automationsAddBtn: string;
  automationsRunNow: string;
  automationsNeverRan: string;
  automationsNextRun: (mins: number) => string;
  automationsLogsTitle: string;
}

function ruFilesWord(n: number): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return "файлов";
  if (mod10 === 1) return "файл";
  if (mod10 >= 2 && mod10 <= 4) return "файла";
  return "файлов";
}

function ruToolsWord(n: number): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return "инструментов";
  if (mod10 === 1) return "инструмент";
  if (mod10 >= 2 && mod10 <= 4) return "инструмента";
  return "инструментов";
}

const RU: UiStrings = {
  appName: "XaLL Desktop",
  minimize: "Свернуть окно",
  maximize: "Развернуть окно",
  close: "Закрыть окно",

  workspaceNav: "Навигация",
  newChat: "Новый чат",
  alreadyInNewChat: "Вы уже в новом пустом чате",
  newCodeChat: "Новый код-чат",
  alreadyInNewCodeChat: "Вы уже в новом пустом код-чате",
  tabChat: "Чат",
  tabProjects: "Проекты",
  tabCode: "Код",
  tabStore: "Магазин",
  filterChats: "Поиск чатов...",
  recentChats: "Недавние чаты",
  noMatchingChats: "Ничего не найдено.",
  deleteChat: "Удалить чат",
  filterCodeChats: "Поиск код-чатов...",
  recentCodeChats: "Недавние код-чаты",
  noMatchingCodeChats: "Код-чаты не найдены.",
  deleteCodeChat: "Удалить код-чат",
  checkingApi: "Проверка XaLL API...",
  apiOnline: "XaLL API · Онлайн",
  apiGatewayBusy: "Шлюз активен · GPU занят",
  apiOffline: "XaLL API недоступен",
  refreshStatus: "Обновить статус",
  settingsAndMcp: "Настройки и MCP",
  mcpUnit: "MCP",

  heroTitle: "Над чем поработаем сегодня?",
  heroSubtitle:
    "Локальное рассуждение на XaLLmi LeM и XaLLbi IoN через XaLL API с изолированными Артефактами, Проектами, Code Workspace и stdio MCP.",
  starters: [
    {
      title: "Создать интерактивный артефакт",
      desc: "Живой HTML/SVG-виджет с предпросмотром прямо в правой песочнице.",
      prompt: "Сделай интерактивный HTML/JS калькулятор скорости инференса (tok/s и задержка) как артефакт.",
    },
    {
      title: "Разобрать гонку в асинхронном коде",
      desc: "Найти утечку блокировок и предложить минимальный чистый фикс с LeM v2.",
      prompt: "Разбери, как правильно освобождать семафор в однопоточной asyncio-очереди GPU при обрыве SSE-клиента.",
    },
    {
      title: "Нарисовать схему в Mermaid",
      desc: "Визуализировать сервисы, границы IPC и потоки данных полностью оффлайн.",
      prompt: "Нарисуй Mermaid flowchart: Electron main -> preload -> XaLL API -> локальные stdio MCP серверы.",
    },
    {
      title: "Написать утилиту на Python",
      desc: "Чистый код с типизацией, защитой от краевых случаев и тестами pytest.",
      prompt: "Напиши потоковый JSONL-парсер на Python без зависимостей с тестами pytest.",
    },
  ],
  thinkingNow: "Думаю...",
  thoughtFor: (secs) => `Размышление: ${secs} с`,
  reasoningTrace: "Ход рассуждений",
  toolInput: "Входные параметры",
  toolOutput: "Результат",
  toolStatus: {
    running: "выполняется",
    done: "готово",
    error: "ошибка",
  },
  generating: "Генерация ответа...",
  artifactOpenHint: "Нажмите, чтобы открыть в песочнице",
  copy: "Копировать",
  copied: "Скопировано",

  composerPlaceholder: "Напишите XaLL... (Enter — отправить, Shift+Enter — новая строка, можно перетащить файлы)",
  attachFiles: "Прикрепить файлы или изображения",
  modelLabel: "Модель",
  effortPrefix: "Effort",
  effortLabel: "Уровень рассуждения (Effort)",
  megaThinkTitle: "Включить глубокий режим MegaThink",
  projectLabel: "Контекст проекта",
  noProject: "Без проекта",
  projectPrefix: "Проект",
  stopGeneration: "Остановить генерацию",
  sendMessage: "Отправить сообщение",
  removeItem: (name) => `Удалить ${name}`,

  modelDescriptions: {
    "xallbi-nam": "Флагман 73B MoA (Mixture of Architectures · 384 эксперта + MoD + MTP · кибербез и код)",
    "xallmi-lem": "Полная 9B (5.6 ГБ) — лучший быстрый код и точность (12+ ГБ VRAM)",
    "xallmi-hom": "Компактная 9B (4.4 ГБ · 256K) — длинный контекст на 8 ГБ GPU",
    "xallbi-ion": "Полная MoE (31 ГБ) — максимум знаний без сжатия (32+ ГБ RAM)",
    "xallbi-com": "Компактная MoE (18.5 ГБ · 512K) — для ноутбуков 16–32 ГБ RAM",
    "xall-auto": "Автовыбор между LeM и IoN",
  },
  effortLabels: {
    ultra_low: "Ultra Low",
    low: "Low",
    advanced: "Advanced",
    high: "High",
    mega: "Mega",
    ultra: "Ultra",
    over_ultra: "Over Ultra",
  },
  effortDescriptions: {
    ultra_low: "Мгновенный ответ без лишнего обдумывания",
    low: "Лёгкое рассуждение для простых вопросов",
    advanced: "Сбалансированная глубина анализа",
    high: "Рекомендуемый режим для кода и архитектуры",
    mega: "Глубокая пошаговая проработка",
    ultra: "Максимальный бюджет на сложные задачи",
    over_ultra: "Экстремальный поиск решений и верификация",
  },

  preview: "Превью",
  code: "Код",
  copySource: "Копировать исходник",
  saveToFile: "Сохранить в файл",
  expandPane: "Развернуть панель",
  restoreWidth: "Обычная ширина",
  closePane: "Закрыть панель артефакта",
  deleteArtifact: "Удалить артефакт",
  artifactVersion: "Версия артефакта",

  projectsTitle: "Проекты",
  projectsSubtitle: "Постоянные системные инструкции и локальные файлы знаний, автоматически подключаемые к чатам проекта.",
  newProject: "Новый проект",
  noProjectsYet: "Проектов пока нет. Создайте проект, чтобы закрепить инструкции и справочные файлы.",
  noDescription: "Без описания",
  filesCount: (n) => `${n} ${ruFilesWord(n)}`,
  startChatInProject: "Начать чат в проекте",
  saveChanges: "Сохранить",
  saved: "Сохранено",
  deleteProject: "Удалить проект",
  projectName: "Название проекта",
  projectDescription: "Описание",
  projectSystemPrompt: "Системные инструкции",
  projectFilesHeading: (n) => `Файлы знаний проекта (${n})`,
  attachLocalFiles: "Добавить файлы",
  noProjectFiles: "Файлы ещё не прикреплены. Добавьте спецификации, README или исходники, чтобы чаты всегда опирались на них.",
  selectOrCreateProject: "Выберите или создайте проект для редактирования инструкций и файлов.",
  defaultNewProjectName: "Новый проект",
  defaultNewProjectDesc: "Рабочее пространство с отдельными инструкциями и локальными файлами.",
  defaultNewProjectPrompt: "Отвечай кратко и по делу, сверяйся с прикреплёнными файлами проекта и указывай краевые случаи.",

  codeTitle: "Code Workspace",
  changedCount: (n) => `изм.: ${n}`,
  refresh: "Обновить",
  openFolder: "Открыть папку",
  filesHeading: "Файлы",
  noFilesVisible: "Файлы не найдены.",
  gitStatusAndDiff: "Git Status и Diff",
  filePreview: "Просмотр файла",
  gitDiffTab: "Git Diff",
  fileTab: "Файл",
  notGitRepo: "Выбранная папка не является Git-репозиторием.",
  workingTreeClean: (branch) => `Рабочее дерево чистое (ветка ${branch}).`,
  changedFilesLabel: "Изменённые файлы:",
  clickFileHint: "Нажмите на любой файл слева, чтобы открыть его содержимое.",
  codeAgentTitle: "XaLL Code Agent",
  running: "Работает",
  idle: "Ожидает",
  codeConsoleReady: "Готов к работе. Выберите репозиторий и запустите задачу через XaLL Code с живым просмотром Git Diff.\n",
  codePromptPlaceholder: "Поставьте задачу XaLL Code... (Enter — запустить, Shift+Enter — новая строка)",
  stopAgent: "Остановить",
  runCodeAgent: "Запустить",
  stoppedByUser: "\n[остановлено пользователем]\n",
  processExited: (code) => `\n[процесс завершился с кодом ${code}]\n`,
  codeRecentRepos: "Выбор репозитория",
  codeToggleInspector: "Показать или скрыть инспектор",
  codeChangesTab: "Изменения",
  codeFilesTab: "Файлы",
  codeAllChanges: "Все изменения",
  codeFilterFiles: "Поиск файлов...",
  codeAttachContext: "Добавить в контекст задачи",
  codeDiscardFile: "Откатить",
  codeConfirmDiscard: "Откатить файл?",
  codeCancel: "Отмена",
  codeContinueSession: "Продолжить",
  codeContinueHint: "Продолжить предыдущую сессию XaLL Code (--continue)",
  codeWorktree: "Worktree",
  codeWorktreeHint: "Изолировать изменения в отдельном Git worktree (--worktree)",
  codeClearHistory: "Очистить ленту",
  codeRerun: "Повторить",
  codeDoneBadge: "Готово",
  codeFailedBadge: "Ошибка",
  codeHeroTitle: "Агентская разработка в локальном репозитории",
  codeHeroSubtitle: "Ставьте задачи XaLL Code, прикрепляйте нужные @файлы из инспектора справа и сразу проверяйте каждый изменённый файл в Git Diff.",
  codeStarters: [
    {
      title: "Разобрать архитектуру",
      desc: "Быстро понять структуру модулей, точки входа и связи в репозитории.",
      prompt: "Изучи структуру этого репозитория и кратко распиши архитектуру, ключевые файлы и поток данных.",
    },
    {
      title: "Проверить текущие изменения",
      desc: "Аудит git diff на баги, краевые случаи, гонки и забытые проверки.",
      prompt: "Проверь текущий git diff в репозитории на баги, регрессии и краевые случаи. Предложи конкретные правки.",
    },
    {
      title: "Написать или починить тесты",
      desc: "Запустить тестовый раннер и добавить покрытие для ключевой логики.",
      prompt: "Найди тестовый раннер в проекте, запусти тесты и добавь недостающие unit-тесты на краевые случаи.",
    },
    {
      title: "Безопасный рефакторинг",
      desc: "Упростить сложные функции без изменения внешнего поведения.",
      prompt: "Найди самые перегруженные модули в проекте и предложи минимальный безопасный рефакторинг с проверкой сборки.",
    },
  ],
  codeCopyDiff: "Копировать diff",
  codeOpenFile: "Открыть файл",
  codeNoDiffForFile: "Для этого файла нет текстового diff (бинарный или слишком большой файл).",
  snapshotModeBadge: "Снимок",
  snapshotClean: "Изменений с момента открытия папки нет (режим локального снимка).",
  snapshotResetBaseline: "Обновить базу",
  snapshotInitGit: "Инициализировать Git",
  snapshotLimitedHint:
    "Большая или домашняя папка: отслеживаются только файлы верхнего уровня и @-прикреплённые. Выберите папку проекта для полного ревью.",
  codeNoFolderTitle: "Папка проекта не выбрана",
  codeNoFolderDesc:
    "Откройте папку с вашим проектом — XaLL Code покажет дерево файлов, Ревью (даже без Git), встроенный терминал и сохранит ваши артефакты и планы отдельно для этого проекта.",
  codeSaveArtifact: "Сохранить в Артефакты",
  codeSavedArtifact: "Сохранено в Артефакты",
  codeWorkTrace: "Ход работы",
  codeThinkingLabel: "Мысли",
  codeToolsCount: (n) => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return `${n} инструмент`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} инструмента`;
    return `${n} инструментов`;
  },
  codeRawLogLabel: "Журнал",
  codeWorkingStatus: "Выполняет задачу...",
  ovTitle: "Обзор",
  ovBack: "Обзор",
  ovReview: "Ревью",
  ovFiles: "Файлы",
  ovTerminal: "Терминал",
  ovExtensions: "Расширения",
  ovSkills: "Скиллы",
  ovSkillsSearch: "Фильтр скиллов...",
  ovNoSkills: "Установленные скиллы (~/.agents/skills) не найдены.",
  ovUseSkill: "Вставить /skill",
  ovMcpSection: "MCP-серверы",
  ovSubagents: "Субагенты",
  ovSideQuestions: "Боковые вопросы",
  ovBackgroundTasks: "Фоновые задачи",
  ovArtifacts: "Артефакты",
  ovSeeAll: "Показать все",
  ovShowLess: "Свернуть",
  ovNoSubagents: "Активных субагентов нет",
  ovNoSideQuestions: "Боковых вопросов пока нет",
  ovNoBackgroundTasks: "Фоновых задач пока нет",
  ovNoArtifacts: "Артефактов пока нет — сохраните результат запуска или нажмите +, чтобы создать план/заметку.",
  ovLaunchSubagent: "Запустить субагента",
  ovSubagentPlaceholder: "Задача для параллельного субагента (worktree)...",
  ovAskSideQuestion: "Спросить",
  ovSideQuestionPlaceholder: "Быстрый вопрос по коду (не сбивает основную задачу)...",
  ovTerminalPlaceholder: "Команда bash в репозитории (например, git status или pytest)...",
  ovTerminalRun: "Выполнить",
  ovTerminalEmpty: "Введите команду снизу — вывод будет стримиться сюда и сохранится в «Фоновых задачах».",
  ovOpenMcpSettings: "Настроить MCP",
  ovNoMcpConnected: "Нет подключённых MCP-серверов.",
  ovNewNote: "Новая заметка",
  ovNoteTitlePlaceholder: "Заголовок плана или заметки...",
  ovNoteBodyPlaceholder: "Markdown-содержимое...",
  ovSaveNote: "Сохранить заметку",
  ovThinking: "Ход мысли",
  slashMenuLabel: "Команды",
  slashMenuKeysHint: "↑↓ выбор · Tab вставка · Enter выполнить · Esc",
  slashCatPanel: "Панель",
  slashCatAgent: "Агенты и скиллы",
  slashCatWorkflow: "AI-воркфлоу",
  slashCatSession: "Сессия и режимы",
  slashTriggerTitle: "Открыть список / команд",

  storeTitle: "Магазин скиллов",
  storeSubtitle: (count, repo) => `${count} скиллов · GitHub: ${repo}`,
  storeFeaturedBadge: "Рекомендованный скилл",
  storeSearchPlaceholder: "Поиск по скиллам, тегам и темам...",
  storeAllCategories: "Все темы",
  storeInstalledFilter: "Установленные",
  storeScopeGlobal: "Глобально (~/.agents)",
  storeScopeRepo: "Репозиторий (.agents)",
  storeInstall: "Скачать",
  storeInstalling: "Скачивание...",
  storeInstalled: "Установлен",
  storeUpdate: "Обновить",
  storeUninstall: "Удалить",
  storePreview: "Открыть SKILL.md",
  storeLoading: "Загрузка каталога скиллов с GitHub...",
  storeLoadError: "Не удалось загрузить каталог скиллов",
  storeRetry: "Повторить",
  storeEmptyMatch: "По этому запросу скиллов не найдено.",
  storeFilesCount: (n) => `${n} ${ruFilesWord(n)}`,
  storeOpenStore: "Магазин скиллов",
  storeRegistryRepoLabel: "GitHub-репозиторий магазина скиллов (owner/repo)",
  storePreviewLoading: "Загрузка SKILL.md с GitHub...",
  storePreviewFilesTitle: "Файлы в пакете",
  storeInstalledIn: (scope) => (scope === "repo" ? "В текущем репо (.agents/skills)" : "Глобально (~/.agents/skills)"),

  settingsTitle: "Настройки XaLL Desktop",
  tabAppearance: "Внешний вид",
  tabApi: "API и провайдеры",
  tabMcp: "Локальный MCP",
  tabQuick: "Quick Entry (Niri)",
  languageHeading: "Язык интерфейса",
  languageHint: "Применяется мгновенно ко всем вкладкам и меню.",
  themeHeading: "Цветовая тема",
  themeHint: "Палитры настроены для комфортного многочасового чтения без засвета и галяции.",
  themes: {
    "warm-charcoal": {
      name: "Warm Charcoal",
      desc: "Тёплый графитовый уголь и приглушённый минеральный бирюзовый",
    },
    "linear-graphite": {
      name: "Linear Graphite",
      desc: "Чистый нейтральный графит с тончайшими разделителями",
    },
    "warm-paper": {
      name: "Warm Paper (Светлая)",
      desc: "Мягкая тёплая бумага и контрастные чернила для дневной работы",
    },
    system: {
      name: "Системная",
      desc: "Автоматически следует светлой или тёмной схеме ОС",
    },
  },
  apiUrlLabel: "URL шлюза XaLL API",
  apiKeyPathLabel: "Файл локального ключа API (читается только в main-процессе Electron)",
  defaultModelLabel: "Модель по умолчанию",
  defaultEffortLabel: "Уровень Effort по умолчанию",
  saveApiSettings: "Сохранить настройки XaLL API",
  externalApisHeading: "Сторонние API-провайдеры",
  externalApisHint:
    "Добавляйте OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, Groq или любой OpenAI-совместимый шлюз. Ключи хранятся локально в main-процессе (права 0600) и работают сразу в Чате и Коде.",
  externalApisEmpty: "Сторонние провайдеры пока не добавлены. Выберите пресет ниже или заполните форму вручную.",
  externalPresetsLabel: "Быстрый пресет:",
  externalAddTitle: "Добавить сторонний API",
  externalEditTitle: "Редактировать провайдера",
  externalNameLabel: "Название провайдера",
  externalProtocolLabel: "Протокол API",
  externalBaseUrlLabel: "Base URL",
  externalApiKeyLabel: "API-ключ",
  externalApiKeySavedHint: (hint) => `Ключ сохранён (${hint}). Оставьте поле пустым, чтобы не менять его.`,
  externalModelsLabel: "Модели (через запятую или с новой строки)",
  externalModelsHint: "Нажмите «Проверить и загрузить модели» или укажите ID моделей вручную.",
  externalTestBtn: "Проверить и загрузить модели",
  externalTestingBtn: "Проверка...",
  externalTestOk: (ms, count) => `Подключено (${ms} мс) · найдено моделей: ${count}`,
  externalSaveBtn: "Сохранить провайдера",
  externalCancelBtn: "Отмена",
  externalEditBtn: "Изменить",
  externalModelsCount: (n) => `${n} ${n === 1 ? "модель" : n >= 2 && n <= 4 ? "модели" : "моделей"}`,
  externalClearSavedKey: "Удалить сохранённый ключ при сохранении",
  externalKeyStored: "Ключ сохранён",
  externalNoKey: "Без ключа",
  externalUseFetchedModels: "Найдено на сервере (клик — добавить/убрать):",
  externalProtocolNames: {
    "openai-compatible": "OpenAI-compatible",
    anthropic: "Anthropic Messages",
    gemini: "Google Gemini",
  },
  externalProtocolDescs: {
    "openai-compatible": "OpenAI, OpenRouter, DeepSeek, Groq, xAI, LM Studio, vLLM",
    anthropic: "Anthropic (/v1/messages) и совместимые шлюзы",
    gemini: "Google AI Studio / Gemini API (v1beta)",
  },
  closeBtn: "Закрыть",
  mcpConfigPrefix: "Конфиг:",
  reloadAll: "Перезагрузить все",
  noMcpServers: "Локальные stdio MCP-серверы пока не добавлены. Используется стандартный формат mcpServers JSON.",
  mcpToolsCount: (n) => `${n} ${ruToolsWord(n)}`,
  enable: "Включить",
  disable: "Выключить",
  addMcpTitle: "Добавить локальный stdio MCP-сервер",
  mcpNamePlaceholder: "Имя (например, filesystem)",
  mcpCmdPlaceholder: "Команда (например, npx или python3)",
  mcpArgsPlaceholder: "Аргументы через пробел (например, -y @modelcontextprotocol/server-filesystem ~/projects)",
  addAndConnect: "Добавить и подключить",
  quickEntryIntro: "Композиторы Wayland ограничивают глобальный перехват клавиш приложениями. Привяжите хоткей в Niri для мгновенного вызова Quick Entry:",
  quickEntryHint: "Нажмите Enter в Quick Entry, чтобы сразу открыть запрос в новом чате, или Esc чтобы скрыть окно.",

  quickPlaceholder: "Спросите XaLL о чём угодно...",
  quickFooterHint: "Enter — отправить · Esc — закрыть",
  quickOpenAction: "Открыть в XaLL Desktop",

  tabCompare: "Арена",
  tabModels: "Модели",
  branchBadge: "Ветка",
  forkFromHere: "Ответвить",
  forkFromHereHint: "Создать новую ветку чата с этого сообщения",
  ragSourcesCount: (n) => `Источники RAG (${n})`,
  ragEnabledBadge: "RAG (BM25): вкл",
  ragDisabledBadge: "RAG: выкл",
  indexLocalFolder: "Папка (RAG)",
  ragFolderImported: (added, skipped) => `Проиндексировано: ${added} (пропущено: ${skipped})`,
  ragTestPlaceholder: "Проверить поиск по базе знаний проекта (BM25)...",
  ragTestButton: "Найти",
  modelsTitle: "Модели Xall-AI и Железо",
  modelsSubtitle: "Живая телеметрия GPU/VRAM, аудит приватности сети и загрузка официальных GGUF с проверкой SHA-256.",
  gpuUnavailable: "Дискретная GPU не обнаружена",
  networkAuditTitle: "Аудит сети и приватности",
  zeroCloudBadge: "0 байт в облако",
  cloudRequestsCount: (n) => `Облако: ${n} запр.`,
  localRequestsLabel: "Локально",
  registryRequestsLabel: "Реестры (HF/GH)",
  cloudRequestsLabel: "Облако",
  inspectLog: "Лог",
  hideLog: "Скрыть",
  clearLog: "Очистить",
  noNetworkEvents: "Исходящих запросов пока нет.",
  modelsFolderLabel: "Папка GGUF",
  changeFolder: "Выбрать папку",
  modelInstalled: "Установлена",
  downloadModel: "Скачать GGUF",
  resumeDownload: "Докачать",
  cancelDownload: "Отмена",
  deleteModel: "Удалить",
  verifyingSha256: "Проверка SHA-256...",
  downloadError: "Ошибка загрузки",
  compareTitle: "Локальная Арена — Сравнение моделей",
  compareSubtitle: "Отправьте один промпт в две модели бок о бок, сравните качество, tok/s и TTFT.",
  compareModeSequential: "Последовательно (защита 1 GPU)",
  compareModeParallel: "Параллельный стрим",
  compareQueued: "В очереди GPU",
  compareQueuedHint: "Ожидает освобождения локального GPU после Модели A...",
  compareEmptySlot: "Введите промпт ниже для сравнения.",
  comparePlaceholder: "Сравнить ответы двух моделей (Enter — запуск, Shift+Enter — перенос)...",
  runCompare: "Сравнить",
  continueWithWinner: "Продолжить в чате",

  agentsMdLabel: "AGENTS.md",
  agentsMdLoaded: "Память проекта активна",
  agentsMdMissing: "Создать AGENTS.md",
  agentsMdEditorTitle: "Память проекта — AGENTS.md",
  agentsMdRepoTab: "Репозиторий (AGENTS.md)",
  agentsMdGlobalTab: "Глобально (~/.config/xall/AGENTS.md)",
  agentsMdGenerateBtn: "Сгенерировать (/init)",
  agentsMdSaveBtn: "Сохранить",
  agentsMdSavedNotice: "Сохранено",
  agentsMdHint: "Инструкции из AGENTS.md автоматически подмешиваются в новые запуски XaLL Code.",
  permissionModeLabel: "Режим доступа",
  permissionLabels: {
    "read-only": "Только чтение",
    "workspace-write": "Запись в проект",
    "full-auto": "Полный автомат",
  },
  permissionDescriptions: {
    "read-only": "Анализ, ревью и планы — запись файлов и shell заблокированы",
    "workspace-write": "Правки в проекте + подтверждение shell-команд",
    "full-auto": "Автономное выполнение (авто-worktree в Git; защита ~ dotfiles)",
  },
  homeFullAutoBadge: "Защита ~ активна",
  undoCheckpointBtn: "Откатить",
  undoRolledBackBadge: "Откачено",
  undoRunningLabel: "Откат...",
  contextUsageTitle: (used, limit, pct) => `Контекст: ${used} / ${limit} (${pct}%) — нажмите для /status`,
  compactingNow: "Сжатие контекста...",
  compactDoneToast: (count, before, after) => `Сжато сообщений: ${count} (${before} → ${after} токенов)`,
  compactNothingToDo: "В диалоге пока слишком мало сообщений для сжатия (нужно минимум 3).",
  diffScopeUncommitted: "Незакоммиченные",
  diffScopeBasePrefix: "База",
  diffAddComment: "Комментарий к строке",
  diffCommentPlaceholder: "Что исправить или проверить на этой строке?",
  diffCommentSave: "Добавить",
  diffQueuedCount: (n) => `${n} ${n === 1 ? "замечание" : n >= 2 && n <= 4 ? "замечания" : "замечаний"}`,
  diffSendCommentsToAgent: "Отправить агенту",
  diffClearComments: "Очистить",
  ovAutomations: "Автоматизации",
  automationsEmpty: "Локальных расписаний пока нет. Создайте фоновую проверку тестов, линтера или ревью по таймеру.",
  automationsCreateTitle: "Новая автоматизация",
  automationsNamePlaceholder: "Название (например, Проверка тестов)",
  automationsPromptPlaceholder: "Промпт для агента или bash-команда...",
  automationsKindAgent: "Агент XaLL Code",
  automationsKindShell: "Shell-команда",
  automationsIntervalLabel: "Интервал",
  automationsAddBtn: "Создать",
  automationsRunNow: "Запустить сейчас",
  automationsNeverRan: "Ещё не запускалась",
  automationsNextRun: (mins) => (mins < 60 ? `каждые ${mins} мин` : `каждые ${Math.round(mins / 60)} ч`),
  automationsLogsTitle: "История запусков",
};

const EN: UiStrings = {
  appName: "XaLL Desktop",
  minimize: "Minimize window",
  maximize: "Maximize window",
  close: "Close window",

  workspaceNav: "Workspace navigation",
  newChat: "New chat",
  alreadyInNewChat: "Already in an empty new chat",
  newCodeChat: "New code chat",
  alreadyInNewCodeChat: "Already in an empty new code chat",
  tabChat: "Chat",
  tabProjects: "Projects",
  tabCode: "Code",
  tabStore: "Store",
  filterChats: "Filter chats...",
  recentChats: "Recent chats",
  noMatchingChats: "No matching conversations.",
  deleteChat: "Delete chat",
  filterCodeChats: "Filter code chats...",
  recentCodeChats: "Recent code chats",
  noMatchingCodeChats: "No matching code chats.",
  deleteCodeChat: "Delete code chat",
  checkingApi: "Checking XaLL API...",
  apiOnline: "XaLL API · Online",
  apiGatewayBusy: "Gateway up · GPU busy",
  apiOffline: "XaLL API offline",
  refreshStatus: "Refresh status",
  settingsAndMcp: "Settings & MCP",
  mcpUnit: "MCP",

  heroTitle: "What are we building today?",
  heroSubtitle:
    "Local-first reasoning powered by XaLLmi LeM & XaLLbi IoN over XaLL API, with live sandboxed Artifacts, Projects, Code Workspace, and stdio MCP tools.",
  starters: [
    {
      title: "Build an interactive artifact",
      desc: "Generate a live HTML/SVG widget rendered inside the split-pane sandbox.",
      prompt: "Create an interactive HTML/JS benchmarking calculator comparing latency and tokens/sec as an artifact.",
    },
    {
      title: "Audit a tricky race condition",
      desc: "Reason through concurrency, locks, and clean minimal patches with LeM v2.",
      prompt: "Review how a single-GPU asyncio queue should handle client disconnects during SSE streaming without leaking locks.",
    },
    {
      title: "Draw a Mermaid architecture diagram",
      desc: "Visualize services, IPC boundaries, and data flows cleanly offline.",
      prompt: "Draw a Mermaid flowchart showing Electron main process, preload bridge, XaLL API gateway, and stdio MCP servers.",
    },
    {
      title: "Write a clean Python utility",
      desc: "Fast production-ready script with full typing and pytest test cases.",
      prompt: "Write a zero-dependency Python JSONL streaming parser with backpressure and unit tests.",
    },
  ],
  thinkingNow: "Thinking...",
  thoughtFor: (secs) => `Thought for ${secs}s`,
  reasoningTrace: "Reasoning trace",
  toolInput: "Input",
  toolOutput: "Output",
  toolStatus: {
    running: "running",
    done: "done",
    error: "error",
  },
  generating: "Generating response...",
  artifactOpenHint: "Click to open in sandbox",
  copy: "Copy",
  copied: "Copied",

  composerPlaceholder: "Message XaLL... (Enter to send, Shift+Enter for newline, or drop files)",
  attachFiles: "Attach files or images",
  modelLabel: "Model",
  effortPrefix: "Effort",
  effortLabel: "Reasoning effort",
  megaThinkTitle: "Enable deep MegaThink reasoning",
  projectLabel: "Project context",
  noProject: "No project",
  projectPrefix: "Project",
  stopGeneration: "Stop generation",
  sendMessage: "Send message",
  removeItem: (name) => `Remove ${name}`,

  modelDescriptions: {
    "xallbi-nam": "Flagship 73B MoA (Mixture of Architectures · 384 experts + MoD + MTP · pentest & code)",
    "xallmi-lem": "Full 9B (5.6 GB) — sharpest fast coding & accuracy (12+ GB VRAM)",
    "xallmi-hom": "Compact 9B (4.4 GB · 256K) — long context on 8 GB GPU",
    "xallbi-ion": "Full MoE (31 GB) — full 4-bit weights & knowledge (32+ GB RAM)",
    "xallbi-com": "Compact MoE (18.5 GB · 512K) — long context for 16–32 GB RAM laptops",
    "xall-auto": "Automatic routing between LeM and IoN",
  },
  effortLabels: {
    ultra_low: "Ultra Low",
    low: "Low",
    advanced: "Advanced",
    high: "High",
    mega: "Mega",
    ultra: "Ultra",
    over_ultra: "Over Ultra",
  },
  effortDescriptions: {
    ultra_low: "Instant answer with minimal overhead",
    low: "Light reasoning for quick questions",
    advanced: "Balanced analytical depth",
    high: "Recommended default for coding tasks",
    mega: "Deep step-by-step analysis",
    ultra: "Extended budget for hard problems",
    over_ultra: "Maximum verification depth",
  },

  preview: "Preview",
  code: "Code",
  copySource: "Copy source",
  saveToFile: "Save to file",
  expandPane: "Expand pane",
  restoreWidth: "Restore width",
  closePane: "Close artifact pane",
  deleteArtifact: "Delete artifact",
  artifactVersion: "Artifact version",

  projectsTitle: "Projects",
  projectsSubtitle: "Reusable system instructions and local knowledge files automatically injected into project chats.",
  newProject: "New project",
  noProjectsYet: "No projects yet. Create one to attach persistent instructions and local reference files.",
  noDescription: "No description",
  filesCount: (n) => `${n} ${n === 1 ? "file" : "files"}`,
  startChatInProject: "Start chat in this project",
  saveChanges: "Save changes",
  saved: "Saved",
  deleteProject: "Delete project",
  projectName: "Project name",
  projectDescription: "Description",
  projectSystemPrompt: "Custom system instructions",
  projectFilesHeading: (n) => `Project knowledge files (${n})`,
  attachLocalFiles: "Attach local files",
  noProjectFiles: "No files attached yet. Add specs, READMEs, or source files so every chat stays grounded.",
  selectOrCreateProject: "Select or create a project to edit instructions and attach files.",
  defaultNewProjectName: "New Project",
  defaultNewProjectDesc: "Custom workspace with dedicated instructions and local files.",
  defaultNewProjectPrompt: "Be concise, verify assumptions against attached project files, and highlight edge cases.",

  codeTitle: "Code Workspace",
  changedCount: (n) => `${n} changed`,
  refresh: "Refresh",
  openFolder: "Open folder",
  filesHeading: "Files",
  noFilesVisible: "No files visible.",
  gitStatusAndDiff: "Git Status & Diff",
  filePreview: "File Preview",
  gitDiffTab: "Git Diff",
  fileTab: "File",
  notGitRepo: "Selected folder is not a Git repository.",
  workingTreeClean: (branch) => `Working tree clean on branch ${branch}.`,
  changedFilesLabel: "Changed files:",
  clickFileHint: "Click any file in the explorer to inspect its contents.",
  codeAgentTitle: "XaLL Code Agent",
  running: "Running",
  idle: "Idle",
  codeConsoleReady: "Ready. Select a local repository and run XaLL Code tasks with live diff inspection.\n",
  codePromptPlaceholder: "Assign a coding task to XaLL Code... (Enter to run, Shift+Enter for newline)",
  stopAgent: "Stop",
  runCodeAgent: "Run",
  stoppedByUser: "\n[stopped by user]\n",
  processExited: (code) => `\n[process exited with code ${code}]\n`,
  codeRecentRepos: "Switch repository",
  codeToggleInspector: "Toggle inspector panel",
  codeChangesTab: "Changes",
  codeFilesTab: "Files",
  codeAllChanges: "All changes",
  codeFilterFiles: "Filter files...",
  codeAttachContext: "Attach file to task context",
  codeDiscardFile: "Discard",
  codeConfirmDiscard: "Discard changes?",
  codeCancel: "Cancel",
  codeContinueSession: "Continue",
  codeContinueHint: "Continue the previous XaLL Code session (--continue)",
  codeWorktree: "Worktree",
  codeWorktreeHint: "Run isolated in a new Git worktree (--worktree)",
  codeClearHistory: "Clear runs",
  codeRerun: "Rerun",
  codeDoneBadge: "Done",
  codeFailedBadge: "Failed",
  codeHeroTitle: "Agentic coding inside your local repository",
  codeHeroSubtitle: "Delegate tasks to XaLL Code, attach @files from the inspector on the right, and review every per-file Git diff live.",
  codeStarters: [
    {
      title: "Map repository architecture",
      desc: "Inspect modules, entry points, and IPC/API boundaries quickly.",
      prompt: "Analyze this repository structure and summarize its architecture, key modules, and data flow.",
    },
    {
      title: "Review current git diff",
      desc: "Audit uncommitted changes for bugs, edge cases, and regressions.",
      prompt: "Review the current git diff for bugs, regressions, and edge cases, and propose minimal fixes.",
    },
    {
      title: "Run & expand tests",
      desc: "Execute the test suite and add targeted edge-case coverage.",
      prompt: "Detect the project test runner, run the test suite, and add missing unit tests for edge cases.",
    },
    {
      title: "Safe refactor pass",
      desc: "Simplify complex functions while verifying build and tests stay green.",
      prompt: "Identify the most complex module and perform a minimal safe refactor while keeping build and tests green.",
    },
  ],
  codeCopyDiff: "Copy diff",
  codeOpenFile: "Open file",
  codeNoDiffForFile: "No text diff available for this file (binary or too large).",
  snapshotModeBadge: "Snapshot",
  snapshotClean: "No changes since folder opened (local snapshot mode).",
  snapshotResetBaseline: "Accept baseline",
  snapshotInitGit: "Initialize Git",
  snapshotLimitedHint:
    "Broad or home directory detected: tracking top-level & @-attached files only. Open a specific project folder for full recursive review.",
  codeNoFolderTitle: "No project folder selected",
  codeNoFolderDesc:
    "Open a project folder to inspect files, run Review diffs (even without Git), use the built-in terminal, and store plans & artifacts scoped to that workspace.",
  codeSaveArtifact: "Save to Artifacts",
  codeSavedArtifact: "Saved to Artifacts",
  codeWorkTrace: "Execution trace",
  codeThinkingLabel: "Thinking",
  codeToolsCount: (n) => (n === 1 ? "1 tool" : `${n} tools`),
  codeRawLogLabel: "Log",
  codeWorkingStatus: "Working on task...",
  ovTitle: "Overview",
  ovBack: "Overview",
  ovReview: "Review",
  ovFiles: "Files",
  ovTerminal: "Terminal",
  ovExtensions: "Extensions",
  ovSkills: "Skills",
  ovSkillsSearch: "Filter skills...",
  ovNoSkills: "No installed skills found in ~/.agents/skills.",
  ovUseSkill: "Insert /skill",
  ovMcpSection: "MCP Servers",
  ovSubagents: "Subagents",
  ovSideQuestions: "Side Questions",
  ovBackgroundTasks: "Background Tasks",
  ovArtifacts: "Artifacts",
  ovSeeAll: "See all",
  ovShowLess: "Show less",
  ovNoSubagents: "No subagents yet",
  ovNoSideQuestions: "No side questions yet",
  ovNoBackgroundTasks: "No background tasks yet",
  ovNoArtifacts: "No artifacts yet — save a run output or click + to create a plan or note.",
  ovLaunchSubagent: "Launch subagent",
  ovSubagentPlaceholder: "Task for a parallel worktree subagent...",
  ovAskSideQuestion: "Ask",
  ovSideQuestionPlaceholder: "Quick side question (won't interrupt main task)...",
  ovTerminalPlaceholder: "Shell command in repo (e.g. git status or pytest)...",
  ovTerminalRun: "Run",
  ovTerminalEmpty: "Run a command below — live output streams here and stays tracked in Background Tasks.",
  ovOpenMcpSettings: "Configure MCP",
  ovNoMcpConnected: "No MCP servers connected.",
  ovNewNote: "New note",
  ovNoteTitlePlaceholder: "Plan or note title...",
  ovNoteBodyPlaceholder: "Markdown content...",
  ovSaveNote: "Save note",
  ovThinking: "Thinking",
  slashMenuLabel: "Commands",
  slashMenuKeysHint: "↑↓ select · Tab fill · Enter run · Esc",
  slashCatPanel: "Panel",
  slashCatAgent: "Agents & Skills",
  slashCatWorkflow: "AI Workflows",
  slashCatSession: "Session & Modes",
  slashTriggerTitle: "Open / slash commands",

  storeTitle: "Skills Store",
  storeSubtitle: (count, repo) => `${count} skills · GitHub: ${repo}`,
  storeFeaturedBadge: "Recommended Skill",
  storeSearchPlaceholder: "Search skills, tags, and themes...",
  storeAllCategories: "All themes",
  storeInstalledFilter: "Installed",
  storeScopeGlobal: "Global (~/.agents)",
  storeScopeRepo: "Repository (.agents)",
  storeInstall: "Download",
  storeInstalling: "Downloading...",
  storeInstalled: "Installed",
  storeUpdate: "Update",
  storeUninstall: "Remove",
  storePreview: "Preview SKILL.md",
  storeLoading: "Fetching skills catalog from GitHub...",
  storeLoadError: "Failed to load skills catalog",
  storeRetry: "Retry",
  storeEmptyMatch: "No skills match your filter.",
  storeFilesCount: (n) => `${n} ${n === 1 ? "file" : "files"}`,
  storeOpenStore: "Skills Store",
  storeRegistryRepoLabel: "Skills Store GitHub Repository (owner/repo)",
  storePreviewLoading: "Loading SKILL.md from GitHub...",
  storePreviewFilesTitle: "Bundled files",
  storeInstalledIn: (scope) => (scope === "repo" ? "In current repo (.agents/skills)" : "Global (~/.agents/skills)"),

  settingsTitle: "XaLL Desktop Settings",
  tabAppearance: "Appearance",
  tabApi: "API & Providers",
  tabMcp: "Local MCP",
  tabQuick: "Quick Entry (Niri)",
  languageHeading: "Interface language",
  languageHint: "Applies immediately across all tabs and menus.",
  themeHeading: "Color theme",
  themeHint: "Palettes tuned for long reading sessions without glare or halation.",
  themes: {
    "warm-charcoal": {
      name: "Warm Charcoal",
      desc: "Warm dark charcoal & muted mineral teal",
    },
    "linear-graphite": {
      name: "Linear Graphite",
      desc: "Pure neutral graphite with whisper-thin hairlines",
    },
    "warm-paper": {
      name: "Warm Paper (Light)",
      desc: "Soft alabaster daylight canvas & warm ink",
    },
    system: {
      name: "System",
      desc: "Automatically follows OS light or dark preference",
    },
  },
  apiUrlLabel: "XaLL API Gateway URL",
  apiKeyPathLabel: "Local API Key File (read in Electron main process only)",
  defaultModelLabel: "Default Model",
  defaultEffortLabel: "Default Effort",
  saveApiSettings: "Save XaLL API settings",
  externalApisHeading: "Third-Party API Providers",
  externalApisHint:
    "Connect OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, Groq, or any OpenAI-compatible gateway. Keys stay in the Electron main process (mode 0600) and appear in both Chat and Code.",
  externalApisEmpty: "No third-party providers configured yet. Pick a preset below or enter a custom endpoint.",
  externalPresetsLabel: "Quick preset:",
  externalAddTitle: "Add third-party API",
  externalEditTitle: "Edit provider",
  externalNameLabel: "Provider name",
  externalProtocolLabel: "API Protocol",
  externalBaseUrlLabel: "Base URL",
  externalApiKeyLabel: "API Key",
  externalApiKeySavedHint: (hint) => `Key stored (${hint}). Leave blank to keep the existing key.`,
  externalModelsLabel: "Models (comma or newline separated)",
  externalModelsHint: "Click 'Test & fetch models' or enter model IDs manually.",
  externalTestBtn: "Test & fetch models",
  externalTestingBtn: "Testing...",
  externalTestOk: (ms, count) => `Connected (${ms} ms) · ${count} models discovered`,
  externalSaveBtn: "Save provider",
  externalCancelBtn: "Cancel",
  externalEditBtn: "Edit",
  externalModelsCount: (n) => `${n} ${n === 1 ? "model" : "models"}`,
  externalClearSavedKey: "Clear stored key on save",
  externalKeyStored: "Key stored",
  externalNoKey: "No key",
  externalUseFetchedModels: "Discovered models (click to toggle):",
  externalProtocolNames: {
    "openai-compatible": "OpenAI-compatible",
    anthropic: "Anthropic Messages",
    gemini: "Google Gemini",
  },
  externalProtocolDescs: {
    "openai-compatible": "OpenAI, OpenRouter, DeepSeek, Groq, xAI, LM Studio, vLLM",
    anthropic: "Anthropic (/v1/messages) & compatible gateways",
    gemini: "Google AI Studio / Gemini API (v1beta)",
  },
  closeBtn: "Close",
  mcpConfigPrefix: "Config:",
  reloadAll: "Reload all",
  noMcpServers: "No local stdio MCP servers registered yet. Uses standard mcpServers JSON schema.",
  mcpToolsCount: (n) => `${n} ${n === 1 ? "tool" : "tools"}`,
  enable: "Enable",
  disable: "Disable",
  addMcpTitle: "Add local stdio MCP server",
  mcpNamePlaceholder: "Name (e.g. filesystem)",
  mcpCmdPlaceholder: "Command (e.g. npx or python3)",
  mcpArgsPlaceholder: "Arguments separated by spaces (e.g. -y @modelcontextprotocol/server-filesystem ~/projects)",
  addAndConnect: "Add & connect",
  quickEntryIntro: "Wayland compositors restrict global key grabbing by apps. Bind a native Niri shortcut to summon Quick Entry instantaneously:",
  quickEntryHint: "Press Enter inside Quick Entry to promote your prompt straight into a new streaming XaLL chat, or Esc to hide it.",

  quickPlaceholder: "Ask XaLL anything...",
  quickFooterHint: "Enter to ask · Esc to dismiss",
  quickOpenAction: "Open in XaLL Desktop",

  tabCompare: "Compare",
  tabModels: "Models",
  branchBadge: "Branch",
  forkFromHere: "Fork",
  forkFromHereHint: "Branch a new chat thread from this message",
  ragSourcesCount: (n) => `RAG Sources (${n})`,
  ragEnabledBadge: "RAG (BM25): On",
  ragDisabledBadge: "RAG: Off",
  indexLocalFolder: "Index Folder",
  ragFolderImported: (added, skipped) => `Indexed ${added} files (${skipped} skipped)`,
  ragTestPlaceholder: "Test BM25 retrieval against project knowledge...",
  ragTestButton: "Search",
  modelsTitle: "Xall-AI Models & Hardware",
  modelsSubtitle: "Live GPU/VRAM telemetry, zero-telemetry network audit, and 1-click verified Hugging Face GGUF downloads.",
  gpuUnavailable: "No discrete GPU detected",
  networkAuditTitle: "Privacy Network Audit",
  zeroCloudBadge: "0 bytes to cloud",
  cloudRequestsCount: (n) => `Cloud: ${n} req`,
  localRequestsLabel: "Local",
  registryRequestsLabel: "Registries (HF/GH)",
  cloudRequestsLabel: "Cloud",
  inspectLog: "Inspect log",
  hideLog: "Hide",
  clearLog: "Clear",
  noNetworkEvents: "No outbound requests recorded yet.",
  modelsFolderLabel: "Models folder",
  changeFolder: "Change folder",
  modelInstalled: "Installed",
  downloadModel: "Download GGUF",
  resumeDownload: "Resume",
  cancelDownload: "Cancel",
  deleteModel: "Delete",
  verifyingSha256: "Verifying SHA-256...",
  downloadError: "Download failed",
  compareTitle: "Local Arena — Side-by-Side Compare",
  compareSubtitle: "Run the same prompt across two models side-by-side and compare output quality, tok/s, and TTFT.",
  compareModeSequential: "Sequential (single-GPU safe)",
  compareModeParallel: "Parallel stream",
  compareQueued: "GPU queued",
  compareQueuedHint: "Waiting for local GPU slot after Model A completes...",
  compareEmptySlot: "Enter a prompt below to compare both models.",
  comparePlaceholder: "Compare two models side-by-side (Enter to run, Shift+Enter for newline)...",
  runCompare: "Compare",
  continueWithWinner: "Continue in Chat",

  agentsMdLabel: "AGENTS.md",
  agentsMdLoaded: "Project memory active",
  agentsMdMissing: "Create AGENTS.md",
  agentsMdEditorTitle: "Project Memory — AGENTS.md",
  agentsMdRepoTab: "Workspace (AGENTS.md)",
  agentsMdGlobalTab: "Global (~/.config/xall/AGENTS.md)",
  agentsMdGenerateBtn: "Generate (/init)",
  agentsMdSaveBtn: "Save",
  agentsMdSavedNotice: "Saved",
  agentsMdHint: "Instructions in AGENTS.md are injected automatically into new XaLL Code sessions.",
  permissionModeLabel: "Permissions",
  permissionLabels: {
    "read-only": "Read-Only",
    "workspace-write": "Workspace-Write",
    "full-auto": "Full-Auto",
  },
  permissionDescriptions: {
    "read-only": "Inspect, plan & review only — edits and shell blocked",
    "workspace-write": "Edit inside workspace + confirm shell commands",
    "full-auto": "Autonomous execution (auto-worktree in Git; ~ dotfiles protected)",
  },
  homeFullAutoBadge: "~ Guard active",
  undoCheckpointBtn: "Undo",
  undoRolledBackBadge: "Rolled back",
  undoRunningLabel: "Rolling back...",
  contextUsageTitle: (used, limit, pct) => `Context: ${used} / ${limit} (${pct}%) — click for /status`,
  compactingNow: "Compacting context...",
  compactDoneToast: (count, before, after) => `Compacted ${count} messages (${before} → ${after} tokens)`,
  compactNothingToDo: "Too few messages to compact yet (at least 3 required).",
  diffScopeUncommitted: "Uncommitted",
  diffScopeBasePrefix: "Base",
  diffAddComment: "Add line review comment",
  diffCommentPlaceholder: "What should the agent fix or check on this line?",
  diffCommentSave: "Add",
  diffQueuedCount: (n) => `${n} ${n === 1 ? "comment" : "comments"}`,
  diffSendCommentsToAgent: "Send to Agent",
  diffClearComments: "Clear",
  ovAutomations: "Automations",
  automationsEmpty: "No local automations yet. Schedule recurring test checks, lints, or agent reviews.",
  automationsCreateTitle: "New automation",
  automationsNamePlaceholder: "Name (e.g. Hourly test check)",
  automationsPromptPlaceholder: "Agent prompt or shell command...",
  automationsKindAgent: "XaLL Code Agent",
  automationsKindShell: "Shell Command",
  automationsIntervalLabel: "Interval",
  automationsAddBtn: "Create",
  automationsRunNow: "Run now",
  automationsNeverRan: "Never ran",
  automationsNextRun: (mins) => (mins < 60 ? `every ${mins}m` : `every ${Math.round(mins / 60)}h`),
  automationsLogsTitle: "Run history",
};

export function getStrings(lang: AppLanguage | undefined): UiStrings {
  return lang === "en" ? EN : RU;
}
