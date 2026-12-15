import { ArrowUp, BrainCircuit, Gauge, Paperclip, Slash, Square, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from "react";
import type { ContextBudgetSnapshot } from "../lib/contextBudget";
import type { UiStrings } from "../lib/i18n";
import {
  getSlashSuggestions,
  parseSlashInput,
  type ParsedSlashCommand,
  type SlashSuggestionItem,
} from "../lib/slashCommands";
import {
  makeExternalChatModelValue,
  protocolBadgeLabel,
} from "../lib/externalProviders";
import type {
  AppLanguage,
  Attachment,
  EffortLevel,
  ExternalApiProvider,
  Project,
  SkillEntry,
} from "../lib/types";
import { SelectMenu, type SelectOption } from "./SelectMenu";
import { SlashCommandMenu } from "./SlashCommandMenu";

export const MODEL_OPTIONS = [
  { value: "xallbi-nam", label: "XaLLbi NaM (73B MoA · 1M Flagship)" },
  { value: "xallmi-lem", label: "XaLLmi LeM (9B Full)" },
  { value: "xallmi-hom", label: "XaLLmi HoM (9B Compact · 256K)" },
  { value: "xallbi-ion", label: "XaLLbi IoN (Full)" },
  { value: "xallbi-com", label: "XaLLbi CoM (Compact · 512K)" },
  { value: "xall-auto", label: "XaLL Auto" },
];

export const EFFORT_KEYS: EffortLevel[] = [
  "ultra_low",
  "low",
  "advanced",
  "high",
  "mega",
  "ultra",
  "over_ultra",
];

export function buildModelSelectOptions(
  t: UiStrings,
  externalProviders: readonly ExternalApiProvider[] = [],
): Array<SelectOption<string>> {
  const base: Array<SelectOption<string>> = MODEL_OPTIONS.map((m) => ({
    value: m.value,
    label: m.label,
    description: t.modelDescriptions[m.value],
  }));
  for (const prov of externalProviders) {
    if (!prov.enabled) continue;
    const proto = protocolBadgeLabel(prov.protocol);
    for (const modelId of prov.models) {
      base.push({
        value: makeExternalChatModelValue(prov.id, modelId),
        label: modelId,
        description: `${prov.name} · ${proto}`,
      });
    }
  }
  return base;
}

export function buildEffortSelectOptions(t: UiStrings): Array<SelectOption<EffortLevel>> {
  return EFFORT_KEYS.map((key) => ({
    value: key,
    label: t.effortLabels[key],
    description: t.effortDescriptions[key],
  }));
}

interface ComposerProps {
  t: UiStrings;
  language: AppLanguage;
  skills: SkillEntry[];
  model: string;
  effort: EffortLevel;
  megaThink: boolean;
  projectId: string | null;
  projects: Project[];
  externalProviders?: ExternalApiProvider[];
  contextBudget?: ContextBudgetSnapshot;
  isStreaming: boolean;
  isCompacting?: boolean;
  demoOpenDropdown?: string | null;
  demoSlashOpen?: boolean;
  onModelChange: (model: string) => void;
  onEffortChange: (effort: EffortLevel) => void;
  onMegaThinkChange: (next: boolean) => void;
  onProjectChange: (projectId: string | null) => void;
  onShowStatus?: () => void;
  onSlashCommand: (cmd: ParsedSlashCommand) => Promise<boolean> | boolean;
  onSend: (content: string, attachments: Attachment[]) => void;
  onStop: () => void;
}

async function readBrowserFile(file: File): Promise<Attachment> {
  const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  if (file.type.startsWith("image/")) {
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.readAsDataURL(file);
    });
    return { id, name: file.name, mimeType: file.type, size: file.size, dataUrl };
  }
  const textContent = await file.text();
  return {
    id,
    name: file.name,
    mimeType: file.type || "text/plain",
    size: file.size,
    textContent: textContent.slice(0, 64_000),
  };
}

export function Composer({
  t,
  language,
  skills,
  model,
  effort,
  megaThink,
  projectId,
  projects,
  externalProviders = [],
  contextBudget,
  isStreaming,
  isCompacting = false,
  demoOpenDropdown,
  demoSlashOpen,
  onModelChange,
  onEffortChange,
  onMegaThinkChange,
  onProjectChange,
  onShowStatus,
  onSlashCommand,
  onSend,
  onStop,
}: ComposerProps) {
  const [text, setText] = useState(demoSlashOpen ? "/" : "");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashActiveIdx, setSlashActiveIdx] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const slashSuggestions = useMemo(
    () =>
      slashDismissed
        ? []
        : getSlashSuggestions({
            input: text,
            scope: "chat",
            language,
            skills,
          }),
    [text, slashDismissed, language, skills],
  );
  const slashOpen = slashSuggestions.length > 0;

  useEffect(() => {
    setSlashActiveIdx(0);
  }, [text]);

  const modelOptions = useMemo(
    () => buildModelSelectOptions(t, externalProviders),
    [t, externalProviders],
  );
  const effortOptions = buildEffortSelectOptions(t);
  const projectOptions: Array<SelectOption<string>> = [
    { value: "", label: t.noProject },
    ...projects.map((p) => ({
      value: p.id,
      label: p.name,
      description: p.description || undefined,
    })),
  ];

  const executeOrSubmit = async (rawText: string) => {
    const trimmed = rawText.trim();
    if ((!trimmed && attachments.length === 0) || isStreaming) return;
    const parsed = parseSlashInput(trimmed);
    if (parsed) {
      const handled = await onSlashCommand(parsed);
      if (handled) {
        setText("");
        setSlashDismissed(false);
        return;
      }
    }
    onSend(trimmed, attachments);
    setText("");
    setAttachments([]);
    setSlashDismissed(false);
  };

  const submit = () => {
    void executeOrSubmit(text);
  };

  const selectSlashItem = (item: SlashSuggestionItem, fromTab = false) => {
    if (!fromTab && item.executeOnEnter) {
      void executeOrSubmit(item.insertText);
      return;
    }
    setText(item.insertText);
    setSlashDismissed(false);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashActiveIdx((prev) => (prev + 1) % slashSuggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashActiveIdx((prev) => (prev - 1 + slashSuggestions.length) % slashSuggestions.length);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const item = slashSuggestions[slashActiveIdx];
        if (item) selectSlashItem(item, true);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        const item = slashSuggestions[slashActiveIdx];
        if (item) selectSlashItem(item, false);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const loaded = await Promise.all(Array.from(files).slice(0, 6).map(readBrowserFile));
    setAttachments((prev) => [...prev, ...loaded]);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    void addFiles(e.target.files);
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    void addFiles(e.dataTransfer.files);
  };

  return (
    <div className="composer-wrap">
      <div
        className={`composer-box ${dragging ? "dragging" : ""} ${isStreaming ? "is-streaming" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        {slashOpen ? (
          <SlashCommandMenu
            t={t}
            listboxId="chat-slash-listbox"
            items={slashSuggestions}
            activeIndex={slashActiveIdx}
            onHoverIndex={setSlashActiveIdx}
            onSelect={(item) => selectSlashItem(item, false)}
          />
        ) : null}

        {attachments.length > 0 ? (
          <div className="msg-attachments" style={{ marginBottom: 2 }}>
            {attachments.map((att) => (
              <span key={att.id} className="chip chip-pop">
                {att.name}
                <button
                  type="button"
                  style={{ border: 0, background: "transparent", padding: 0, display: "inline-flex" }}
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  aria-label={t.removeItem(att.name)}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          className="composer-textarea scroller"
          role="combobox"
          aria-expanded={slashOpen}
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-controls={slashOpen ? "chat-slash-listbox" : undefined}
          aria-activedescendant={slashOpen ? `chat-slash-listbox-opt-${slashActiveIdx}` : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSlashDismissed(false);
          }}
          onKeyDown={handleKeyDown}
          rows={2}
          placeholder={t.composerPlaceholder}
          aria-label={t.sendMessage}
        />

        <div className="composer-bar">
          <div className="composer-controls">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              onChange={handleFileChange}
            />
            <button
              type="button"
              className="btn-ghost"
              onClick={() => fileInputRef.current?.click()}
              title={t.attachFiles}
              aria-label={t.attachFiles}
            >
              <Paperclip size={14} />
            </button>
            <button
              type="button"
              className={`btn-ghost ${slashOpen ? "active" : ""}`}
              onClick={() => {
                setSlashDismissed(false);
                setText((prev) => (prev.startsWith("/") ? "" : "/"));
                requestAnimationFrame(() => textareaRef.current?.focus());
              }}
              title={t.slashTriggerTitle}
              aria-label={t.slashTriggerTitle}
            >
              <Slash size={13} />
            </button>

            <SelectMenu
              value={model}
              options={modelOptions}
              onChange={onModelChange}
              ariaLabel={t.modelLabel}
              placement="up"
              defaultOpen={demoOpenDropdown === "model"}
            />

            <SelectMenu
              value={effort}
              options={effortOptions}
              onChange={onEffortChange}
              ariaLabel={t.effortLabel}
              prefix={t.effortPrefix}
              placement="up"
              defaultOpen={demoOpenDropdown === "effort"}
            />

            <button
              type="button"
              className={`toggle-pill ${megaThink ? "active" : ""}`}
              onClick={() => onMegaThinkChange(!megaThink)}
              aria-pressed={megaThink}
              title={t.megaThinkTitle}
            >
              <BrainCircuit size={13} />
              MegaThink
            </button>

            {projects.length > 0 ? (
              <SelectMenu
                value={projectId || ""}
                options={projectOptions}
                onChange={(val) => onProjectChange(val || null)}
                ariaLabel={t.projectLabel}
                prefix={projectId ? t.projectPrefix : undefined}
                placement="up"
              />
            ) : null}
          </div>

          <div className="composer-right-group">
            {isCompacting ? (
              <span className="ctx-meter-pill is-warn">{t.compactingNow}</span>
            ) : contextBudget ? (
              <button
                type="button"
                className={`ctx-meter-pill ${contextBudget.level === "high" ? "is-high" : contextBudget.level === "warn" ? "is-warn" : ""}`}
                onClick={onShowStatus}
                title={t.contextUsageTitle(contextBudget.formattedUsed, contextBudget.formattedLimit, contextBudget.pct)}
              >
                <Gauge size={12} />
                <span>
                  {contextBudget.formattedUsed} / {contextBudget.formattedLimit} · {contextBudget.pct}%
                </span>
              </button>
            ) : null}

            {isStreaming ? (
              <button
                type="button"
                className="send-btn stop"
                onClick={onStop}
                aria-label={t.stopGeneration}
                title={t.stopGeneration}
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                className="send-btn"
                onClick={submit}
                disabled={(!text.trim() && attachments.length === 0) || isCompacting}
                aria-label={t.sendMessage}
                title={t.sendMessage}
              >
                <ArrowUp size={16} strokeWidth={2.4} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
