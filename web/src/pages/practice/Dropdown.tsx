import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "../../components/Icon";

/** A labeled button that opens a small panel of choices, closed by clicking outside or pressing Escape */
export function Dropdown({ icon, label, panelClass = "", children }: { icon: IconName; label: string; panelClass?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div className="dropdown" ref={ref}>
      <button className="voice-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={icon} size={18} /><span>{label}</span><Icon name="chevronDown" size={16} />
      </button>
      {open && <div className={`dropdown-panel ${panelClass}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
