import { Bot, Command, LayoutPanelTop, SlidersHorizontal, Sparkles } from "lucide-react";
import { useEffect, useRef } from "react";
import type { UiStrings } from "../lib/i18n";
import type { SlashCategory, SlashSuggestionItem } from "../lib/slashCommands";

interface SlashCommandMenuProps {
  t: UiStrings;
  listboxId: string;
  items: SlashSuggestionItem[];
  activeIndex: number;
  onHoverIndex: (idx: number) => void;
  onSelect: (item: SlashSuggestionItem) => void;
}

const CATEGORY_ORDER: SlashCategory[] = ["panel", "agent", "workflow", "session"];

function CategoryIcon({ cat }: { cat: SlashCategory }) {
  if (cat === "panel") return <LayoutPanelTop size={12} />;
  if (cat === "agent") return <Bot size={12} />;
  if (cat === "workflow") return <Sparkles size={12} />;
  return <SlidersHorizontal size={12} />;
}

export function SlashCommandMenu({
  t,
  listboxId,
  items,
  activeIndex,
  onHoverIndex,
  onSelect,
}: SlashCommandMenuProps) {
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const activeEl = itemRefs.current[activeIndex];
    if (activeEl) {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, items.length]);

  if (items.length === 0) return null;

  const categoryLabels: Record<SlashCategory, string> = {
    panel: t.slashCatPanel,
    agent: t.slashCatAgent,
    workflow: t.slashCatWorkflow,
    session: t.slashCatSession,
  };

  // Group items while preserving flat index for keyboard navigation
  const indexed = items.map((item, idx) => ({ item, idx }));
  const groups = CATEGORY_ORDER.map((cat) => ({
    cat,
    entries: indexed.filter((entry) => entry.item.category === cat),
  })).filter((g) => g.entries.length > 0);

  return (
    <div
      id={listboxId}
      className="slash-menu scroller"
      role="listbox"
      aria-label={t.slashMenuLabel}
    >
      <div className="slash-menu-head">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Command size={12} />
          {t.slashMenuLabel}
        </span>
        <span className="slash-menu-keys">{t.slashMenuKeysHint}</span>
      </div>

      {groups.map((group) => (
        <div
          key={group.cat}
          className="slash-group"
          role="group"
          aria-labelledby={`${listboxId}-grp-${group.cat}`}
        >
          <div id={`${listboxId}-grp-${group.cat}`} className="slash-group-label">
            <CategoryIcon cat={group.cat} />
            <span>{categoryLabels[group.cat]}</span>
          </div>

          {group.entries.map(({ item, idx }) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                id={`${listboxId}-opt-${idx}`}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`slash-item ${isActive ? "active" : ""}`}
                onMouseEnter={() => onHoverIndex(idx)}
                onMouseDown={(e) => {
                  // Prevent textarea blur before selection completes
                  e.preventDefault();
                }}
                onClick={() => onSelect(item)}
              >
                <span className="slash-item-main">
                  <span className="slash-item-cmd">{item.displayCommand}</span>
                  {item.argHint ? <span className="slash-item-arg">{item.argHint}</span> : null}
                  {item.badge ? <span className="slash-item-badge">{item.badge}</span> : null}
                </span>
                <span className="slash-item-desc">{item.description}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
