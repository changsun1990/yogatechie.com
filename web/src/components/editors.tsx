import { useRef } from "react";
import { MAX_REPETITIONS } from "../lib/models";
import { Icon } from "./Icon";
import { CueText } from "./ui";

/** Minutes and seconds; clearing both means "no duration" */
export function DurationInput({ value, onChange, label }: { value?: number; onChange: (seconds: number | undefined) => void; label: string }) {
  const minutes = value !== undefined ? Math.floor(value / 60) : "";
  const seconds = value !== undefined ? value % 60 : "";
  const set = (m: string, s: string) => {
    if (m === "" && s === "") return onChange(undefined);
    const total = Math.max(0, (parseInt(m || "0", 10) || 0) * 60 + (parseInt(s || "0", 10) || 0));
    onChange(Math.min(total, 6 * 3600));
  };
  return (
    <div className="duration-input" role="group" aria-label={label}>
      <input type="number" min={0} max={360} inputMode="numeric" value={minutes} placeholder="0" aria-label={`${label} minutes`} onChange={(e) => set(e.target.value, String(seconds))} />
      <span>min</span>
      <input type="number" min={0} max={59} inputMode="numeric" value={seconds} placeholder="0" aria-label={`${label} seconds`} onChange={(e) => set(String(minutes), e.target.value)} />
      <span>sec</span>
      {value !== undefined && (
        <button type="button" className="link-small" onClick={() => onChange(undefined)}>Clear</button>
      )}
    </div>
  );
}

/** How many times, from once up, with − and + */
export function CountInput({ value, onChange, label, unit }: { value: number; onChange: (count: number) => void; label: string; unit: [string, string] }) {
  const set = (count: number) => onChange(Math.min(MAX_REPETITIONS, Math.max(1, Math.round(count) || 1)));
  return (
    <div className="count-input" role="group" aria-label={label}>
      <button type="button" className="icon-btn small" onClick={() => set(value - 1)} disabled={value <= 1} aria-label={`Fewer ${unit[1]}`}><Icon name="minus" size={16} /></button>
      <input type="number" min={1} max={MAX_REPETITIONS} inputMode="numeric" value={value} aria-label={label} onChange={(e) => set(parseInt(e.target.value, 10))} />
      <button type="button" className="icon-btn small" onClick={() => set(value + 1)} disabled={value >= MAX_REPETITIONS} aria-label={`More ${unit[1]}`}><Icon name="plus" size={16} /></button>
      <span>{value === 1 ? unit[0] : unit[1]}</span>
    </div>
  );
}

/** Quick picks for pose durations */
export function DurationPresets({ onPick }: { onPick: (seconds: number) => void }) {
  return (
    <div className="preset-row">
      {[15, 30, 45, 60, 90, 120].map((s) => (
        <button type="button" key={s} className="chip chip-button" onClick={() => onPick(s)}>{s < 60 ? `${s}s` : `${s / 60} min`}</button>
      ))}
    </div>
  );
}

/** Wraps the selected text of an input in Markdown markers, or unwraps it when it already has them */
function toggleMarker(input: HTMLInputElement, marker: string, value: string, onChange: (value: string) => void) {
  const start = input.selectionStart ?? value.length;
  const end = input.selectionEnd ?? value.length;
  const before = value.slice(0, start);
  const selected = value.slice(start, end);
  const after = value.slice(end);
  let next: string;
  let cursor: [number, number];
  if (before.endsWith(marker) && after.startsWith(marker)) {
    next = before.slice(0, -marker.length) + selected + after.slice(marker.length);
    cursor = [start - marker.length, end - marker.length];
  } else {
    next = before + marker + selected + marker + after;
    cursor = [start + marker.length, end + marker.length];
  }
  onChange(next);
  requestAnimationFrame(() => {
    input.focus();
    input.setSelectionRange(...cursor);
  });
}

/** One cue per line, with bold and italic, stored as Markdown like the app's cue editor */
export function CueEditor({ cues, defaultCues, onChange }: { cues: string[]; defaultCues: string[]; onChange: (cues: string[]) => void }) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const update = (index: number, value: string) => onChange(cues.map((c, i) => (i === index ? value : c)));

  return (
    <div className="cue-editor">
      {cues.length === 0 && defaultCues.length > 0 && (
        <div className="cue-defaults">
          <p className="field-hint">Library cues for this pose (used in practice until you write your own):</p>
          <ul className="cue-list compact">{defaultCues.map((c) => <li key={c}>{c}</li>)}</ul>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([...defaultCues])}><Icon name="pencil" size={15} />Edit these cues</button>
        </div>
      )}
      {cues.map((cue, index) => (
        <div className="cue-row" key={index}>
          <div className="cue-tools">
            <button type="button" className="icon-btn small" title="Bold" aria-label="Bold" onMouseDown={(e) => e.preventDefault()} onClick={() => inputs.current[index] && toggleMarker(inputs.current[index]!, "**", cue, (v) => update(index, v))}><strong>B</strong></button>
            <button type="button" className="icon-btn small" title="Italic" aria-label="Italic" onMouseDown={(e) => e.preventDefault()} onClick={() => inputs.current[index] && toggleMarker(inputs.current[index]!, "*", cue, (v) => update(index, v))}><em>I</em></button>
          </div>
          <div className="cue-input-wrap">
            <input
              ref={(el) => { inputs.current[index] = el; }}
              value={cue}
              onChange={(e) => update(index, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onChange([...cues.slice(0, index + 1), "", ...cues.slice(index + 1)]);
                  requestAnimationFrame(() => inputs.current[index + 1]?.focus());
                } else if ((e.metaKey || e.ctrlKey) && (e.key === "b" || e.key === "i")) {
                  e.preventDefault();
                  toggleMarker(e.currentTarget, e.key === "b" ? "**" : "*", cue, (v) => update(index, v));
                }
              }}
              placeholder="e.g. Ground through all four corners of the feet"
              aria-label={`Cue ${index + 1}`}
            />
            {/\*|_/.test(cue) && <div className="cue-preview"><CueText cue={cue} /></div>}
          </div>
          <button type="button" className="icon-btn small" aria-label="Remove cue" onClick={() => onChange(cues.filter((_, i) => i !== index))}><Icon name="x" size={16} /></button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onChange([...cues, ""]); requestAnimationFrame(() => inputs.current[cues.length]?.focus()); }}>
        <Icon name="plus" size={15} />Add cue
      </button>
    </div>
  );
}
