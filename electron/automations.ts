import { randomUUID } from "node:crypto";
import fs from "node:fs";
import type { AutomationRule, AutomationRunLog } from "../src/lib/types";
import { runSubagentOnce, ShellTaskRunner } from "./codeRunner";
import { resolvePermissionPlan } from "./permissionPolicy";
import { readWorkspaceInstructions } from "./workspaceMemory";

export interface AutomationStoreAdapter {
  listAutomations(workspaceDir?: string): AutomationRule[];
  getAutomation(id: string): AutomationRule | undefined;
  recordAutomationRun(
    id: string,
    patch: {
      lastStatus: "running" | "done" | "error";
      lastRunAt?: number;
      nextRunAt?: number;
      runLog?: AutomationRunLog;
    },
  ): AutomationRule | null;
}

export type AutomationExecutor = (
  rule: AutomationRule,
  signal: AbortSignal,
) => Promise<{ ok: boolean; exitCode: number; output: string }>;

const TICK_INTERVAL_MS = 30_000;
const MAX_OUTPUT_CHARS = 12_000;

function runShellOnce(
  dir: string,
  command: string,
  signal: AbortSignal,
  timeoutMs = 120_000,
): Promise<{ ok: boolean; exitCode: number; output: string }> {
  return new Promise((resolve) => {
    const runner = new ShellTaskRunner();
    const taskId = `auto_sh_${randomUUID().slice(0, 8)}`;
    let output = "";
    let finished = false;

    const finish = (ok: boolean, exitCode: number, extra?: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      runner.shutdown();
      const text = extra ? `${output}\n${extra}`.trim() : output.trim();
      resolve({ ok, exitCode, output: text.slice(0, MAX_OUTPUT_CHARS) || "(no output)" });
    };

    const onAbort = () => {
      runner.stopCommand(taskId);
      finish(false, 130, "[automation cancelled]");
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });

    const timer = setTimeout(() => {
      runner.stopCommand(taskId);
      finish(false, 124, "[automation timed out]");
    }, timeoutMs);

    try {
      runner.startCommand({
        taskId,
        dir,
        command,
        onEvent: (ev) => {
          if (ev.type === "stdout" || ev.type === "stderr") {
            if (output.length < MAX_OUTPUT_CHARS) {
              output += (ev.chunk || "").slice(0, MAX_OUTPUT_CHARS - output.length);
            }
          } else if (ev.type === "error") {
            finish(false, 1, ev.chunk || "Shell error");
          } else if (ev.type === "exit") {
            const code = ev.exitCode ?? 0;
            finish(code === 0, code);
          }
        },
      });
    } catch (err) {
      finish(false, 1, err instanceof Error ? err.message : String(err));
    }
  });
}

export const defaultAutomationExecutor: AutomationExecutor = async (rule, signal) => {
  if (!rule.workspaceDir || !fs.existsSync(rule.workspaceDir)) {
    return { ok: false, exitCode: 1, output: `Workspace directory not found: ${rule.workspaceDir}` };
  }

  const isGitRepo = fs.existsSync(`${rule.workspaceDir}/.git`);
  const plan = resolvePermissionPlan({
    mode: rule.permissionMode,
    dir: rule.workspaceDir,
    isGitRepo,
    requestedWorktree: rule.permissionMode === "full-auto" && isGitRepo,
  });

  if (rule.kind === "shell") {
    if (!plan.allowShell) {
      return {
        ok: false,
        exitCode: 1,
        output: "Shell automation blocked in Read-Only permission mode.",
      };
    }
    return await runShellOnce(rule.workspaceDir, rule.prompt, signal);
  }

  const instructions = readWorkspaceInstructions(rule.workspaceDir);
  const fullPrompt = [
    plan.promptGuard,
    instructions.combined,
    `[Scheduled Automation: ${rule.name}]\n${rule.prompt}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return await runSubagentOnce({
    dir: rule.workspaceDir,
    prompt: fullPrompt,
    modelSpec: rule.modelSpec,
    effort: "high",
    worktree: plan.effectiveWorktree,
    agent: plan.cliAgent,
    signal,
    timeoutMs: 240_000,
  });
};

export class AutomationScheduler {
  private store: AutomationStoreAdapter;
  private executor: AutomationExecutor;
  private onChange?: (rules: AutomationRule[]) => void;
  private timer: NodeJS.Timeout | null = null;
  private activeControllers = new Map<string, AbortController>();

  constructor(params: {
    store: AutomationStoreAdapter;
    executor?: AutomationExecutor;
    onChange?: (rules: AutomationRule[]) => void;
  }) {
    this.store = params.store;
    this.executor = params.executor || defaultAutomationExecutor;
    this.onChange = params.onChange;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.triggerDue();
    }, TICK_INTERVAL_MS);
    this.timer.unref?.();
  }

  shutdown(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const ctrl of this.activeControllers.values()) {
      ctrl.abort();
    }
    this.activeControllers.clear();
  }

  isRunning(id: string): boolean {
    return this.activeControllers.has(id);
  }

  async triggerDue(now = Date.now()): Promise<number> {
    const rules = this.store.listAutomations();
    let triggered = 0;
    for (const rule of rules) {
      if (!rule.enabled) continue;
      if (this.activeControllers.has(rule.id)) continue;
      const dueAt = rule.nextRunAt ?? (rule.lastRunAt ? rule.lastRunAt + rule.intervalMinutes * 60_000 : now);
      if (dueAt <= now) {
        triggered += 1;
        void this.runNow(rule.id);
      }
    }
    return triggered;
  }

  async runNow(id: string): Promise<AutomationRule | null> {
    const rule = this.store.getAutomation(id);
    if (!rule) return null;
    if (this.activeControllers.has(id)) return rule;

    const ctrl = new AbortController();
    this.activeControllers.set(id, ctrl);
    const startedAt = Date.now();
    this.store.recordAutomationRun(id, {
      lastStatus: "running",
      lastRunAt: startedAt,
    });
    this.emitChange();

    try {
      const res = await this.executor(rule, ctrl.signal);
      const finishedAt = Date.now();
      const log: AutomationRunLog = {
        id: `arun_${randomUUID().slice(0, 8)}`,
        startedAt,
        finishedAt,
        status: res.ok ? "done" : "error",
        exitCode: res.exitCode,
        output: res.output.slice(0, MAX_OUTPUT_CHARS),
      };
      const updated = this.store.recordAutomationRun(id, {
        lastStatus: log.status,
        lastRunAt: finishedAt,
        nextRunAt: rule.enabled ? finishedAt + Math.max(1, rule.intervalMinutes) * 60_000 : undefined,
        runLog: log,
      });
      this.emitChange();
      return updated;
    } catch (err) {
      const finishedAt = Date.now();
      const log: AutomationRunLog = {
        id: `arun_${randomUUID().slice(0, 8)}`,
        startedAt,
        finishedAt,
        status: "error",
        exitCode: 1,
        output: err instanceof Error ? err.message : String(err),
      };
      const updated = this.store.recordAutomationRun(id, {
        lastStatus: "error",
        lastRunAt: finishedAt,
        nextRunAt: rule.enabled ? finishedAt + Math.max(1, rule.intervalMinutes) * 60_000 : undefined,
        runLog: log,
      });
      this.emitChange();
      return updated;
    } finally {
      this.activeControllers.delete(id);
    }
  }

  private emitChange(): void {
    if (this.onChange) {
      this.onChange(this.store.listAutomations());
    }
  }
}
