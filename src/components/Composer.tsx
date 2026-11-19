import { ArrowUp, BrainCircuit, Paperclip, Square, X } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from "react";
import type { Attachment, EffortLevel, Project } from "../lib/types";

export const MODEL_OPTIONS = [
  { value: "xallmi-lem", label: "XaLLmi LeM (9B)" },
  { value: "xallbi-ion", label: "XaLLbi IoN (35B)" },
  { value: "xall-auto", label: "XaLL Auto Router" },
];

export const EFFORT_OPTIONS: Array<{ value: EffortLevel; label: string }> = [
  { value: "ultra_low", label: "Ultra Low" },
  { value: "low", label: "Low" },
  { value: "advanced", label: "Advanced" },
  { value: "high", label: "High" },
  { value: "mega", label: "Mega" },
  { value: "ultra", label: "Ultra" },
  { value: "over_ultra", label: "Over Ultra" },
];

interface ComposerProps {
  model: string;
  effort: EffortLevel;
  megaThink: boolean;
  projectId: string | null;
  projects: Project[];
  isStreaming: boolean;
  onModelChange: (model: string) => void;
  onEffortChange: (effort: EffortLevel) => void;
  onMegaThinkChange: (next: boolean) => void;
  onProjectChange: (projectId: string | null) => void;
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
  model,
  effort,
  megaThink,
  projectId,
  projects,
  isStreaming,
  onModelChange,
  onEffortChange,
  onMegaThinkChange,
  onProjectChange,
  onSend,
  onStop,
}: ComposerProps) {
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const submit = () => {
    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || isStreaming) return;
    onSend(trimmed, attachments);
    setText("");
    setAttachments([]);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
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
        className={`composer-box ${dragging ? "dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        {attachments.length > 0 ? (
          <div className="msg-attachments" style={{ marginBottom: 2 }}>
            {attachments.map((att) => (
              <span key={att.id} className="chip">
                {att.name}
                <button
                  type="button"
                  style={{ border: 0, background: "transparent", padding: 0, display: "inline-flex" }}
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  aria-label={`Remove ${att.name}`}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <textarea
          className="composer-textarea scroller"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
          placeholder="Message XaLL... (Enter to send, Shift+Enter for newline, or drop files)"
          aria-label="Message input"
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
              title="Attach files or images"
              aria-label="Attach files or images"
            >
              <Paperclip size={14} />
            </button>

            <select
              className="ctrl-select"
              value={model}
              onChange={(e) => onModelChange(e.target.value)}
              aria-label="Model"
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
              onChange={(e) => onEffortChange(e.target.value as EffortLevel)}
              aria-label="Reasoning effort"
            >
              {EFFORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Effort: {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={`toggle-pill ${megaThink ? "active" : ""}`}
              onClick={() => onMegaThinkChange(!megaThink)}
              aria-pressed={megaThink}
              title="Enable deep MegaThink reasoning"
            >
              <BrainCircuit size={13} />
              MegaThink
            </button>

            {projects.length > 0 ? (
              <select
                className="ctrl-select"
                value={projectId || ""}
                onChange={(e) => onProjectChange(e.target.value || null)}
                aria-label="Project context"
              >
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    Project: {p.name}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          {isStreaming ? (
            <button
              type="button"
              className="send-btn stop"
              onClick={onStop}
              aria-label="Stop generation"
              title="Stop generation"
            >
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              className="send-btn"
              onClick={submit}
              disabled={!text.trim() && attachments.length === 0}
              aria-label="Send message"
              title="Send message"
            >
              <ArrowUp size={16} strokeWidth={2.4} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
