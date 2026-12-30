// Shelves or a list: how Templates and My Sequences lay out their cards, remembered on this device
import { useState } from "react";
import { Icon } from "./Icon";

export type CardView = "shelves" | "list";

/** The view chosen last time on this page, or shelves */
export function useCardView(key: string): [CardView, (view: CardView) => void] {
  const [view, setView] = useState<CardView>(() => {
    try {
      return localStorage.getItem(key) === "list" ? "list" : "shelves";
    } catch {
      // Storage can be unavailable (private windows); shelves it is
      return "shelves";
    }
  });
  const choose = (next: CardView) => {
    setView(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Not remembered this time
    }
  };
  return [view, choose];
}

export function ViewToggle({ view, onChange }: { view: CardView; onChange: (view: CardView) => void }) {
  return (
    <div className="view-toggle" role="group" aria-label="Show as">
      <button className={view === "shelves" ? "selected" : ""} aria-pressed={view === "shelves"} title="Shelves" aria-label="Shelves" onClick={() => onChange("shelves")}>
        <Icon name="templates" size={17} />
      </button>
      <button className={view === "list" ? "selected" : ""} aria-pressed={view === "list"} title="List" aria-label="List" onClick={() => onChange("list")}>
        <Icon name="list" size={17} />
      </button>
    </div>
  );
}
