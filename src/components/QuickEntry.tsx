import { ArrowUp } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import type { UiStrings } from "../lib/i18n";
import type { EffortLevel } from "../lib/types";
import { buildEffortSelectOptions, buildModelSelectOptions } from "./Composer";
import { SelectMenu } from "./SelectMenu";
import { XaLLMark } from "./XaLLMark";

interface QuickEntryProps {
  t: UiStrings;
  defaultModel: string;
  defaultEffort: EffortLevel;
  onPromote: (payload: { prompt: string; model: string; effort: EffortLevel }) => void;
  onClose: () => void;
}

export function QuickEntry({ t, defaultModel, defaultEffort, onPromote, onClose }: QuickEntryProps) {
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState(defaultModel);
  const [effort, setEffort] = useState<EffortLevel>(defaultEffort);

  const modelOptions = buildModelSelectOptions(t);
  const effortOptions = buildEffortSelectOptions(t);

  const submit = () => {
    const clean = prompt.trim();
    if (!clean) return;
    onPromote({ prompt: clean, model, effort });
    setPrompt("");
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div className="quick-shell">
      <div className="quick-input-row">
        <XaLLMark size={24} />
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t.quickPlaceholder}
          autoFocus
          aria-label={t.quickPlaceholder}
        />
        <button
          type="button"
          className="send-btn"
          onClick={submit}
          disabled={!prompt.trim()}
          aria-label={t.quickOpenAction}
        >
          <ArrowUp size={16} strokeWidth={2.4} />
        </button>
      </div>

      <div className="quick-foot">
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <SelectMenu
            value={model}
            options={modelOptions}
            onChange={setModel}
            ariaLabel={t.modelLabel}
            placement="up"
          />
          <SelectMenu
            value={effort}
            options={effortOptions}
            onChange={setEffort}
            ariaLabel={t.effortLabel}
            prefix={t.effortPrefix}
            placement="up"
          />
        </div>
        <span>{t.quickFooterHint}</span>
      </div>
    </div>
  );
}
