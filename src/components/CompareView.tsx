import {
  ArrowRight,
  BrainCircuit,
  Columns2,
  Send,
  Sparkles,
  Square,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { formatChatMessageModelLabel, makeExternalChatModelValue } from "../lib/externalProviders";
import type { UiStrings } from "../lib/i18n";
import { renderMarkdownToRawHtml, safeSetHTML } from "../lib/sanitize";
import type {
  CompareStreamEvent,
  EffortLevel,
  ExternalApiProvider,
  MessageMetrics,
  Project,
} from "../lib/types";
import { EFFORT_KEYS } from "./Composer";
import { SelectMenu } from "./SelectMenu";

function SafeProse({ markdown }: { markdown: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    void safeSetHTML(el, renderMarkdownToRawHtml(markdown));
  }, [markdown]);
  return <div ref={ref} className="prose" />;
}

interface SlotState {
  status: "idle" | "queued" | "streaming" | "done" | "error";
  routedModel?: string;
  thinking: string;
  content: string;
  error?: string;
  metrics?: MessageMetrics;
}

const EMPTY_SLOT: SlotState = { status: "idle", thinking: "", content: "" };

interface CompareViewProps {
  t: UiStrings;
  projects: Project[];
  externalProviders: ExternalApiProvider[];
  defaultEffort: EffortLevel;
  onStartCompare: (params: {
    prompt: string;
    modelA: string;
    modelB: string;
    effort: EffortLevel;
    megaThink: boolean;
    projectId?: string | null;
  }) => Promise<{ compareId: string; mode: "parallel" | "sequential" }>;
  onStopCompare: (compareId: string) => Promise<void>;
  onSubscribeCompare: (cb: (ev: CompareStreamEvent) => void) => () => void;
  onPromoteWinner: (params: {
    prompt: string;
    answer: string;
    thinking?: string;
    model: string;
    effort: EffortLevel;
    metrics?: MessageMetrics;
    projectId?: string | null;
  }) => Promise<void>;
}

function formatMetricsBadge(m?: MessageMetrics): string {
  if (!m) return "";
  const parts: string[] = [];
  if (m.tokensPerSec) parts.push(`${m.tokensPerSec} t/s`);
  if (m.ttftMs) parts.push(`TTFT ${m.ttftMs < 1000 ? `${m.ttftMs} ms` : `${(m.ttftMs / 1000).toFixed(2)}s`}`);
  if (m.outputTokens) parts.push(`${m.outputTokens} tok`);
  if (m.isLocal !== undefined) parts.push(m.isLocal ? "Local" : "Cloud");
  return parts.join(" · ");
}

export function CompareView({
  t,
  projects,
  externalProviders,
  defaultEffort,
  onStartCompare,
  onStopCompare,
  onSubscribeCompare,
  onPromoteWinner,
}: CompareViewProps) {
  const [modelA, setModelA] = useState("xallmi-hom");
  const [modelB, setModelB] = useState("xallbi-ion");
  const [effort, setEffort] = useState<EffortLevel>(defaultEffort);
  const [megaThink, setMegaThink] = useState(false);
  const [projectId, setProjectId] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [lastPrompt, setLastPrompt] = useState("");
  const [compareId, setCompareId] = useState<string | null>(null);
  const [execMode, setExecMode] = useState<"parallel" | "sequential" | null>(null);
  const [slotA, setSlotA] = useState<SlotState>(EMPTY_SLOT);
  const [slotB, setSlotB] = useState<SlotState>(EMPTY_SLOT);

  const activeCompareRef = useRef<string | null>(null);
  activeCompareRef.current = compareId;

  const modelOptions = useMemo(() => {
    const builtIn = [
      { value: "xallbi-nam", label: "XaLLbi NaM (73B MoA)", description: t.modelDescriptions["xallbi-nam"] },
      { value: "xallmi-hom", label: "XaLLmi HoM", description: t.modelDescriptions["xallmi-hom"] },
      { value: "xallmi-lem", label: "XaLLmi LeM", description: t.modelDescriptions["xallmi-lem"] },
      { value: "xallbi-com", label: "XaLLbi CoM", description: t.modelDescriptions["xallbi-com"] },
      { value: "xallbi-ion", label: "XaLLbi IoN", description: t.modelDescriptions["xallbi-ion"] },
      { value: "xall-auto", label: "XaLL Auto", description: t.modelDescriptions["xall-auto"] },
    ];
    const ext = externalProviders
      .filter((p) => p.enabled)
      .flatMap((p) =>
        p.models.map((mid) => ({
          value: makeExternalChatModelValue(p.id, mid),
          label: `${mid} (${p.name})`,
          description: `${p.name} · ${p.protocol}`,
        })),
      );
    return [...builtIn, ...ext];
  }, [t.modelDescriptions, externalProviders]);
  const effortOptions = useMemo(
    () => EFFORT_KEYS.map((k) => ({ value: k, label: t.effortLabels[k], description: t.effortDescriptions[k] })),
    [t.effortLabels, t.effortDescriptions],
  );
  const projectOptions = useMemo(
    () => [{ value: "", label: t.noProject }, ...projects.map((p) => ({ value: p.id, label: p.name }))],
    [projects, t.noProject],
  );

  useEffect(() => {
    return onSubscribeCompare((ev) => {
      if (ev.compareId !== activeCompareRef.current) return;
      const updateSlot = (setter: React.Dispatch<React.SetStateAction<SlotState>>) => {
        setter((prev) => {
          if (ev.type === "queued") return { ...prev, status: "queued" };
          if (ev.type === "routed") return { ...prev, status: "streaming", routedModel: ev.routedModel };
          if (ev.type === "thinking_delta" && ev.delta) {
            return { ...prev, status: "streaming", thinking: prev.thinking + ev.delta };
          }
          if (ev.type === "text_delta" && ev.delta) {
            return { ...prev, status: "streaming", content: prev.content + ev.delta };
          }
          if (ev.type === "done") return { ...prev, status: "done", metrics: ev.metrics ?? prev.metrics };
          if (ev.type === "error") return { ...prev, status: "error", error: ev.error || "Unknown error" };
          return prev;
        });
      };
      if (ev.slot === "a") updateSlot(setSlotA);
      else updateSlot(setSlotB);
    });
  }, [onSubscribeCompare]);

  const isRunning =
    slotA.status === "streaming" ||
    slotA.status === "queued" ||
    slotB.status === "streaming" ||
    slotB.status === "queued";

  const handleRun = async () => {
    const trimmed = prompt.trim();
    if (!trimmed || isRunning) return;
    setLastPrompt(trimmed);
    setSlotA({ status: "streaming", thinking: "", content: "" });
    setSlotB({ status: "streaming", thinking: "", content: "" });
    const res = await onStartCompare({
      prompt: trimmed,
      modelA,
      modelB,
      effort,
      megaThink,
      projectId: projectId || null,
    });
    setCompareId(res.compareId);
    setExecMode(res.mode);
  };

  const handleStop = async () => {
    if (!compareId) return;
    await onStopCompare(compareId);
    setSlotA((s) => (s.status === "streaming" || s.status === "queued" ? { ...s, status: "done" } : s));
    setSlotB((s) => (s.status === "streaming" || s.status === "queued" ? { ...s, status: "done" } : s));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleRun();
    }
  };

  const renderColumn = (slot: SlotState, selectedModel: string, label: string) => {
    const modelTitle = formatChatMessageModelLabel(slot.routedModel || selectedModel, externalProviders);
    const metricsText = formatMetricsBadge(slot.metrics);
    return (
      <div className="compare-col">
        <div className="compare-col-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <span className="chip accent">{label}</span>
            <strong style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {modelTitle}
            </strong>
          </div>
          {slot.status === "queued" ? <span className="chip warn">{t.compareQueued}</span> : null}
          {slot.status === "streaming" ? <span className="chip accent">{t.generating}</span> : null}
          {slot.status === "done" && metricsText ? <span className="telemetry-inline-pill">{metricsText}</span> : null}
        </div>

        <div className="compare-col-body scroller">
          {slot.thinking ? (
            <details className="compare-think" open={slot.status === "streaming" && !slot.content}>
              <summary>
                <BrainCircuit size={13} />
                {t.reasoningTrace}
              </summary>
              <pre className="scroller">{slot.thinking}</pre>
            </details>
          ) : null}

          {slot.error ? (
            <div style={{ color: "var(--danger)", fontSize: 13 }}>{slot.error}</div>
          ) : slot.content ? (
            <SafeProse markdown={slot.content} />
          ) : slot.status === "queued" ? (
            <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{t.compareQueuedHint}</div>
          ) : slot.status === "streaming" ? (
            <div className="shimmer-text" style={{ fontSize: 13 }}>{t.generating}</div>
          ) : (
            <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{t.compareEmptySlot}</div>
          )}
        </div>

        {slot.status === "done" && slot.content ? (
          <div className="compare-col-foot">
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                void onPromoteWinner({
                  prompt: lastPrompt,
                  answer: slot.content,
                  thinking: slot.thinking || undefined,
                  model: selectedModel,
                  effort,
                  metrics: slot.metrics,
                  projectId: projectId || null,
                })
              }
            >
              {t.continueWithWinner}
              <ArrowRight size={13} />
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <section className="view-pane" aria-label={t.compareTitle}>
      <header className="view-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Columns2 size={18} color="var(--accent)" />
            {t.compareTitle}
          </h1>
          <p>{t.compareSubtitle}</p>
        </div>
        {execMode ? (
          <span className="chip">
            <Zap size={12} />
            {execMode === "sequential" ? t.compareModeSequential : t.compareModeParallel}
          </span>
        ) : null}
      </header>

      <div className="compare-toolbar">
        <SelectMenu
          value={modelA}
          options={modelOptions}
          onChange={setModelA}
          ariaLabel="Model A"
          prefix="A:"
          variant="field"
        />
        <span style={{ color: "var(--text-muted)", fontSize: 12, fontWeight: 600 }}>VS</span>
        <SelectMenu
          value={modelB}
          options={modelOptions}
          onChange={setModelB}
          ariaLabel="Model B"
          prefix="B:"
          variant="field"
        />
        <SelectMenu
          value={effort}
          options={effortOptions}
          onChange={setEffort}
          ariaLabel={t.effortLabel}
          prefix={t.effortPrefix}
          variant="field"
        />
        {projects.length > 0 ? (
          <SelectMenu
            value={projectId}
            options={projectOptions}
            onChange={setProjectId}
            ariaLabel={t.projectLabel}
            prefix={t.projectPrefix}
            variant="field"
          />
        ) : null}
        <button
          type="button"
          className={`btn-secondary ${megaThink ? "active-toggle" : ""}`}
          aria-pressed={megaThink}
          onClick={() => setMegaThink((v) => !v)}
          title={t.megaThinkTitle}
        >
          <Sparkles size={13} />
          MegaThink
        </button>
      </div>

      <div className="compare-grid">
        {renderColumn(slotA, modelA, "Model A")}
        {renderColumn(slotB, modelB, "Model B")}
      </div>

      <div className="compare-composer">
        <textarea
          className="field-textarea"
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t.comparePlaceholder}
          disabled={isRunning}
        />
        {isRunning ? (
          <button type="button" className="btn-secondary" onClick={() => void handleStop()}>
            <Square size={14} />
            {t.stopGeneration}
          </button>
        ) : (
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleRun()}
            disabled={!prompt.trim()}
          >
            <Send size={14} />
            {t.runCompare}
          </button>
        )}
      </div>
    </section>
  );
}
