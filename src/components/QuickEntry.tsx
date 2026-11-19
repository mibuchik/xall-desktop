import { ArrowUp } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import type { EffortLevel } from "../lib/types";
import { EFFORT_OPTIONS, MODEL_OPTIONS } from "./Composer";

interface QuickEntryProps {
  defaultModel: string;
  defaultEffort: EffortLevel;
  onPromote: (payload: { prompt: string; model: string; effort: EffortLevel }) => void;
  onClose: () => void;
}

export function QuickEntry({ defaultModel, defaultEffort, onPromote, onClose }: QuickEntryProps) {
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState(defaultModel);
  const [effort, setEffort] = useState<EffortLevel>(defaultEffort);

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
        <img
          src="./brand/xall-logo-mark-transparent.svg"
          alt="XaLL"
          style={{ width: 26, height: 26, flexShrink: 0 }}
        />
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask XaLL anything..."
          autoFocus
          aria-label="Quick Entry prompt"
        />
        <button
          type="button"
          className="send-btn"
          onClick={submit}
          disabled={!prompt.trim()}
          aria-label="Open in XaLL Desktop"
        >
          <ArrowUp size={16} strokeWidth={2.4} />
        </button>
      </div>

      <div className="quick-foot">
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <select
            className="ctrl-select"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            aria-label="Quick Entry model"
          >
            {MODEL_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <select
            className="ctrl-select"
            value={effort}
            onChange={(e) => setEffort(e.target.value as EffortLevel)}
            aria-label="Quick Entry effort"
          >
            {EFFORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <span>Enter to ask · Esc to dismiss</span>
      </div>
    </div>
  );
}
