import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

interface SelectMenuProps<T extends string = string> {
  value: T;
  options: Array<SelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel: string;
  prefix?: string;
  placement?: "down" | "up";
  variant?: "ghost" | "field";
  align?: "start" | "end";
  className?: string;
  defaultOpen?: boolean;
}

/**
 * Custom top-layer Popover select component (`popover="auto"` + CSS Anchor Positioning).
 * Avoids Electron 35 / Chromium 134 Wayland native `<select>` xdg_popup misalignment & white-box bugs,
 * while following modern-web-guidance (`viewport-aware-dropdowns`: plain button-revealing-a-button-group,
 * `@supports (position-area: ...)` gated placement, `position-try-fallbacks: flip-block, flip-inline`).
 */
export function SelectMenu<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  prefix,
  placement = "down",
  variant = "ghost",
  align = "start",
  className = "",
  defaultOpen = false,
}: SelectMenuProps<T>) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const popoverId = `xall-pop-${reactId}`;
  const anchorName = `--xall-anc-${reactId}`;

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const selected = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    const el = popoverRef.current;
    if (!el) return;

    const onToggle = (ev: Event) => {
      const toggleEv = ev as ToggleEvent;
      const nowOpen = toggleEv.newState === "open";
      setIsOpen(nowOpen);
      if (nowOpen) {
        // Focus active option smoothly for keyboard navigation
        requestAnimationFrame(() => {
          const activeBtn = el.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
          (activeBtn || el.querySelector<HTMLButtonElement>("button"))?.focus();
        });
      }
    };
    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, []);

  useEffect(() => {
    if (!defaultOpen) return;
    const el = popoverRef.current;
    if (!el) return;
    try {
      el.showPopover();
    } catch {
      // ignore if already open
    }
  }, [defaultOpen]);

  const handleSelect = (nextValue: T) => {
    onChange(nextValue);
    try {
      popoverRef.current?.hidePopover();
    } catch {
      // ignore
    }
    triggerRef.current?.focus();
  };

  const handlePanelKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(popoverRef.current?.querySelectorAll<HTMLButtonElement>("button.pop-item") || []);
    if (buttons.length === 0) return;
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      buttons[(idx + 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  };

  const triggerStyle = { anchorName } as CSSProperties;
  const panelStyle = { positionAnchor: anchorName } as CSSProperties;

  const placementClass =
    placement === "up"
      ? align === "end"
        ? "pop-up-end"
        : "pop-up-start"
      : align === "end"
        ? "pop-down-end"
        : "pop-down-start";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={popoverId}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-controls={popoverId}
        className={`select-trigger ${variant === "field" ? "field" : "ghost"} ${isOpen ? "open" : ""} ${className}`}
        style={triggerStyle}
      >
        <span className="select-trigger-label">
          {prefix ? <span className="select-trigger-prefix">{prefix}: </span> : null}
          {selected?.label ?? value}
        </span>
        <ChevronDown size={13} className={`select-chevron ${isOpen ? "rotated" : ""}`} />
      </button>

      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        className={`pop-panel scroller ${placementClass}`}
        style={panelStyle}
        onKeyDown={handlePanelKeyDown}
      >
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              className={`pop-item ${active ? "active" : ""}`}
              aria-pressed={active}
              onClick={() => handleSelect(opt.value)}
            >
              <span className="pop-item-text">
                <span className="pop-item-title">{opt.label}</span>
                {opt.description ? <span className="pop-item-desc">{opt.description}</span> : null}
              </span>
              {active ? <Check size={14} className="pop-item-check" /> : null}
            </button>
          );
        })}
      </div>
    </>
  );
}
