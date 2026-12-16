import { useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import { CountInput, CueEditor, DurationInput, DurationPresets } from "../../components/editors";
import { Menu, useToast, type MenuItem } from "../../components/ui";
import { formatDuration, formatExactDuration } from "../../lib/format";
import { copyPoseEntry } from "../../lib/sequenceOps";
import {
  displayName, displaySanskrit, isCustomPoseId, newId, repetitionsOf, sectionDuration, sectionPoseDuration,
  type Pose, type PoseEntry, type Section,
} from "../../lib/models";

interface SectionEditorProps {
  section: Section;
  index: number;
  sectionCount: number;
  otherSections: { id: string; name: string }[];
  onChange: (section: Section) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAddPoses: () => void;
  onAddTemplate: () => void;
  onMovePoses: (entries: PoseEntry[], toSectionId: string) => void;
  onCopyPoses: (entries: PoseEntry[], toSectionId: string) => void;
  onSaveTemplate: (entries: PoseEntry[]) => void;
  onPractice?: () => void;
}

export function SectionEditor({
  section, index, sectionCount, otherSections, onChange, onMove, onDuplicate, onDelete, onAddPoses, onAddTemplate, onMovePoses, onCopyPoses, onSaveTemplate, onPractice,
}: SectionEditorProps) {
  const { posesById } = useData();
  const toast = useToast();
  const [expanded, setExpanded] = useState<string | null>(null);
  /** The poses ticked while selecting several at once; null when not selecting */
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [showTiming, setShowTiming] = useState(section.sectionDuration !== undefined);
  const [showRounds, setShowRounds] = useState(section.repetitions !== undefined);
  const rounds = repetitionsOf(section);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const updateEntry = (id: string, change: Partial<PoseEntry> | ((entry: PoseEntry) => PoseEntry)) =>
    onChange({ ...section, poses: section.poses.map((p) => (p.id === id ? (typeof change === "function" ? change(p) : { ...p, ...change }) : p)) });

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = section.poses.findIndex((p) => p.id === active.id);
    const to = section.poses.findIndex((p) => p.id === over.id);
    onChange({ ...section, poses: arrayMove(section.poses, from, to) });
  }

  const duration = sectionDuration(section);

  // Selecting several poses to copy, move, remove or save as a template together
  const chosen = section.poses.filter((p) => selected?.has(p.id));
  const count = chosen.length;
  const poseCount = (n: number) => `${n} ${n === 1 ? "pose" : "poses"}`;
  const startSelecting = () => {
    setExpanded(null);
    setSelected(new Set());
  };
  const toggleSelected = (id: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const sectionLabel = (name: string) => name || "untitled section";
  const finish = (message: string) => {
    setSelected(null);
    toast.show(message, "success");
  };
  const copyHere = () => {
    // The copies go right after the last selected pose
    const last = section.poses.findLastIndex((p) => selected?.has(p.id));
    onChange({ ...section, poses: [...section.poses.slice(0, last + 1), ...chosen.map(copyPoseEntry), ...section.poses.slice(last + 1)] });
    finish(`Copied ${poseCount(count)}`);
  };
  const copyTo: (MenuItem | "divider")[] = [
    { label: "This section", icon: "copy", onSelect: copyHere },
    ...otherSections.map((other) => ({
      label: sectionLabel(other.name), icon: "layers" as const,
      onSelect: () => { onCopyPoses(chosen, other.id); finish(`Copied ${poseCount(count)} to ${sectionLabel(other.name)}`); },
    })),
  ];
  const moreActions: (MenuItem | "divider")[] = [
    ...otherSections.map((other) => ({
      label: `Move to ${sectionLabel(other.name)}`, icon: "layers" as const,
      onSelect: () => { onMovePoses(chosen, other.id); finish(`Moved ${poseCount(count)} to ${sectionLabel(other.name)}`); },
    })),
    {
      label: "Flip the poses", icon: "flip",
      onSelect: () => {
        onChange({ ...section, poses: section.poses.map((p) => (selected?.has(p.id) ? { ...p, mirrored: p.mirrored ? undefined : true } : p)) });
        finish(`Flipped ${poseCount(count)}`);
      },
    },
    "divider",
    {
      label: `Remove ${poseCount(count)}`, icon: "trash", destructive: true,
      onSelect: () => { onChange({ ...section, poses: section.poses.filter((p) => !selected?.has(p.id)) }); finish(`Removed ${poseCount(count)}`); },
    },
  ];
  const menu: (MenuItem | "divider")[] = [
    ...(onPractice ? [{ label: "Practice this section", icon: "play" as const, onSelect: onPractice, disabled: !section.poses.length }, "divider" as const] : []),
    { label: "Move up", icon: "arrowUp", onSelect: () => onMove(-1), disabled: index === 0 },
    { label: "Move down", icon: "arrowDown", onSelect: () => onMove(1), disabled: index === sectionCount - 1 },
    { label: "Duplicate section", icon: "copy", onSelect: onDuplicate },
    { label: "Select poses", icon: "check", onSelect: startSelecting, disabled: !section.poses.length },
    "divider",
    { label: "Delete section", icon: "trash", destructive: true, onSelect: onDelete },
  ];

  return (
    <section className="section-editor">
      <header className="section-header">
        <span className="section-number">{index + 1}</span>
        <input className="section-name" value={section.name} onChange={(e) => onChange({ ...section, name: e.target.value })} placeholder="Section name" aria-label="Section name" />
        {rounds > 1 && <button className="reps-badge" onClick={() => setShowRounds(true)} title={`${rounds} rounds`}>×{rounds}</button>}
        <span className="section-summary muted">
          {section.poses.length} {section.poses.length === 1 ? "pose" : "poses"}{duration > 0 && ` · ${formatDuration(duration)}`}
        </span>
        <button className={`icon-btn ${showRounds ? "active" : ""}`} title="Repeat section" aria-label="Repeat section" onClick={() => setShowRounds(!showRounds)}><Icon name="repeat" size={18} /></button>
        <button className={`icon-btn ${showTiming ? "active" : ""}`} title="Section time" aria-label="Section time" onClick={() => setShowTiming(!showTiming)}><Icon name="clock" size={18} /></button>
        <Menu items={menu} label="Section actions" />
      </header>

      {showRounds && (
        <div className="section-timing">
          <span className="field-label">Repeat section</span>
          <CountInput label="Rounds" value={rounds} unit={["round", "rounds"]} onChange={(count) => onChange({ ...section, repetitions: count > 1 ? count : undefined })} />
          <span className="field-hint">
            {rounds > 1 ? `Practice goes through these poses ${rounds} times.` : "Practice these poses more than once, like 5 rounds of Sun Salutation A."}
          </span>
        </div>
      )}

      {showTiming && (
        <div className="section-timing">
          <span className="field-label">Section time</span>
          <DurationInput label="Section time" value={section.sectionDuration} onChange={(sectionDuration) => onChange({ ...section, sectionDuration })} />
          <span className="field-hint">
            {section.sectionDuration !== undefined
              ? `Practice runs one timer for ${rounds > 1 ? "each round" : "the whole section"}.`
              : sectionPoseDuration(section) > 0 ? `From poses: ${formatDuration(sectionPoseDuration(section))}${rounds > 1 ? " each round" : ""}` : "Optional: one timer for the whole section instead of per pose."}
          </span>
        </div>
      )}

      {/* At the top, so a long section doesn't have to be scrolled through first */}
      {selected ? (
        <p className="section-hint muted">Tap poses to select them</p>
      ) : (
        <div className="section-actions">
          <button className="btn btn-ghost btn-sm" onClick={onAddPoses}><Icon name="plus" size={16} />Add Pose</button>
          <button className="btn btn-ghost btn-sm" onClick={onAddTemplate}><Icon name="template" size={16} />Add Template</button>
          {section.poses.length > 1 && <button className="btn btn-ghost btn-sm" onClick={startSelecting}><Icon name="check" size={16} />Select</button>}
        </div>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={section.poses.map((p) => p.id)} strategy={verticalListSortingStrategy}>
          <ol className="pose-rows">
            {section.poses.map((entry, i) => (
              <PoseRow
                key={entry.id}
                entry={entry}
                pose={posesById.get(entry.poseId)}
                expanded={expanded === entry.id}
                selected={selected ? selected.has(entry.id) : undefined}
                onSelect={() => toggleSelected(entry.id)}
                onToggle={() => setExpanded(expanded === entry.id ? null : entry.id)}
                onChange={(change) => updateEntry(entry.id, change)}
                menu={[
                  { label: "Move up", icon: "arrowUp", onSelect: () => onChange({ ...section, poses: arrayMove(section.poses, i, i - 1) }), disabled: i === 0 },
                  { label: "Move down", icon: "arrowDown", onSelect: () => onChange({ ...section, poses: arrayMove(section.poses, i, i + 1) }), disabled: i === section.poses.length - 1 },
                  { label: "Duplicate", icon: "copy", onSelect: () => onChange({ ...section, poses: [...section.poses.slice(0, i + 1), { ...entry, id: newId() }, ...section.poses.slice(i + 1)] }) },
                  { label: entry.mirrored ? "Unflip the pose" : "Flip the pose", icon: "flip", onSelect: () => updateEntry(entry.id, { mirrored: entry.mirrored ? undefined : true }) },
                  ...otherSections.map((other) => ({ label: `Move to ${sectionLabel(other.name)}`, icon: "layers" as const, onSelect: () => onMovePoses([entry], other.id) })),
                  "divider",
                  { label: "Remove pose", icon: "trash", destructive: true, onSelect: () => onChange({ ...section, poses: section.poses.filter((p) => p.id !== entry.id) }) },
                ]}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      {section.poses.length === 0 && <p className="muted section-empty">No poses yet</p>}
      {selected && (
        <div className="selection-bar">
          <label className="toggle">
            <input
              type="checkbox"
              checked={count === section.poses.length}
              onChange={(e) => setSelected(e.target.checked ? new Set(section.poses.map((p) => p.id)) : new Set())}
              aria-label="Select all poses"
            />
            <span>{count ? `${count} selected` : "Select all"}</span>
          </label>
          <div className="selection-actions">
            {count > 0 && (
              <>
                <Menu items={copyTo} text="Copy to" label="Copy the selected poses to" />
                <button className="btn btn-sm btn-secondary" onClick={() => { onSaveTemplate(chosen); setSelected(null); }}><Icon name="template" size={15} />Save as template</button>
                <Menu items={moreActions} label="More actions for the selected poses" />
              </>
            )}
            <button className="btn btn-sm btn-primary" onClick={() => setSelected(null)}>Done</button>
          </div>
        </div>
      )}
    </section>
  );
}

function PoseRow({ entry, pose, expanded, selected, onSelect, onToggle, onChange, menu }: {
  entry: PoseEntry;
  pose?: Pose;
  expanded: boolean;
  /** Whether the pose is ticked, while selecting several; undefined otherwise */
  selected?: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onChange: (change: Partial<PoseEntry> | ((entry: PoseEntry) => PoseEntry)) => void;
  menu: (MenuItem | "divider")[];
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const custom = isCustomPoseId(entry.poseId);
  const name = displayName(entry, pose);
  const sanskrit = displaySanskrit(entry, pose);
  const selecting = selected !== undefined;
  const reps = repetitionsOf(entry);
  // What's typed in Name while it has focus, so clearing it to type a new name doesn't bring the library name back
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  // Keeps the name only if it differs from the library pose's; poses the user made always keep theirs
  const rename = (value: string) =>
    onChange((current) => ({ ...current, customName: pose && (value.trim() === "" || value.trim() === pose.nameEnglish) ? undefined : value }));

  return (
    <li ref={setNodeRef} style={style} className={`pose-row ${expanded ? "expanded" : ""} ${isDragging ? "dragging" : ""} ${selected ? "selected" : ""}`}>
      <div className="pose-row-main">
        {selecting ? (
          <label className="pose-select"><input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${name}`} /></label>
        ) : (
          <button className="drag-handle" {...attributes} {...listeners} aria-label={`Drag to reorder ${name}`}><Icon name="grip" size={18} /></button>
        )}
        <PoseImage pose={pose} className="thumb" mirrored={entry.mirrored} />
        {/* Tapping the name renames the pose in place; the rest opens its details, which the chevron also does */}
        <div className="pose-row-text" onClick={selecting ? onSelect : onToggle}>
          <span className="pose-row-title">
            {renaming ? (
              <RenameInput
                initial={name}
                onDone={(value) => {
                  setRenaming(false);
                  // A pose the user made keeps its name rather than going blank
                  if (value !== undefined && (value || pose)) rename(value);
                }}
              />
            ) : selecting ? (
              <strong>{name}</strong>
            ) : (
              <button className="pose-name" title="Rename" onClick={(e) => { e.stopPropagation(); setRenaming(true); }}>
                <span>{name}</span>
                <Icon name="pencil" size={13} />
              </button>
            )}
            {reps > 1 && <span className="reps-badge">×{reps}</span>}
          </span>
          <span className="sanskrit">{custom ? "Your own pose" : sanskrit}</span>
        </div>
        <div className="pose-row-chips">
          {entry.duration !== undefined && <span className="chip"><Icon name="clock" size={13} />{formatDuration(entry.duration)}</span>}
          {entry.breath && <span className="chip" title={entry.breath}><Icon name="wind" size={13} /></span>}
          {entry.customCues.length > 0 && <span className="chip" title="Your cues"><Icon name="cue" size={13} />{entry.customCues.length}</span>}
          {entry.notes && <span className="chip" title="Notes"><Icon name="note" size={13} /></span>}
        </div>
        {!selecting && (
          <>
            <button className="icon-btn" onClick={onToggle} aria-label={expanded ? "Close details" : "Edit details"}><Icon name={expanded ? "chevronUp" : "chevronDown"} size={18} /></button>
            <Menu items={menu} label="Pose actions" />
          </>
        )}
      </div>

      {expanded && (
        <div className="pose-row-details">
          <div className="detail-grid">
            <label className="field">
              <span className="field-label-row">
                Name
                {pose && entry.customName !== undefined && <button type="button" className="link-small" onClick={() => onChange((e) => ({ ...e, customName: undefined }))}>Reset</button>}
              </span>
              <input
                value={nameDraft ?? name}
                onChange={(e) => {
                  setNameDraft(e.target.value);
                  rename(e.target.value);
                }}
                onBlur={() => setNameDraft(null)}
              />
            </label>
            <label className="field">
              <span>Sanskrit name</span>
              <input
                value={sanskrit}
                placeholder={custom ? "Optional" : ""}
                onChange={(e) => {
                  const value = e.target.value;
                  // An empty Sanskrit name hides the library one
                  onChange((current) => ({ ...current, customSanskrit: value.trim() === (pose?.nameSanskrit ?? "") ? undefined : value }));
                }}
              />
            </label>
          </div>

          <div className="field">
            <span className="field-label">Duration</span>
            <DurationInput label="Pose duration" value={entry.duration} onChange={(duration) => onChange({ duration })} />
            <DurationPresets onPick={(duration) => onChange({ duration })} />
          </div>

          <div className="detail-grid">
            <div className="field">
              <span className="field-label"><Icon name="repeat" size={15} /> Repeat</span>
              <CountInput label="Repeat pose" value={reps} unit={["time", "times"]} onChange={(count) => onChange({ repetitions: count > 1 ? count : undefined })} />
              {reps > 1 && (
                <span className="field-hint">
                  {entry.duration ? `${formatExactDuration(entry.duration)} each, ${formatExactDuration(entry.duration * reps)} in all. ` : ""}Practice counts each one.
                </span>
              )}
            </div>
            <div className="field">
              <span className="field-label"><Icon name="flip" size={15} /> Direction</span>
              <label className="toggle" title="Turns the pose to face the other way">
                <input type="checkbox" checked={!!entry.mirrored} onChange={(e) => onChange({ mirrored: e.target.checked || undefined })} />
                <span>Flip the pose</span>
              </label>
            </div>
          </div>

          <label className="field">
            <span><Icon name="wind" size={15} /> Breath</span>
            <input value={entry.breath} onChange={(e) => onChange({ breath: e.target.value })} placeholder="e.g. Inhale arms up, exhale fold" />
          </label>

          <div className="field">
            <span className="field-label"><Icon name="cue" size={15} /> Cues</span>
            <CueEditor cues={entry.customCues} defaultCues={pose?.sampleCues ?? []} onChange={(customCues) => onChange({ customCues })} />
          </div>

          <label className="field">
            <span><Icon name="note" size={15} /> Notes</span>
            <textarea rows={2} value={entry.notes} onChange={(e) => onChange({ notes: e.target.value })} placeholder="Modifications, props, reminders…" />
          </label>
        </div>
      )}
    </li>
  );
}

/** A pose's name, typed in place of its title: Enter or leaving it keeps the name, Escape keeps the old one */
function RenameInput({ initial, onDone }: { initial: string; onDone: (name?: string) => void }) {
  const [value, setValue] = useState(initial);
  // Leaving the field after Enter or Escape doesn't finish a second time
  const done = useRef(false);
  const finish = (name?: string) => {
    if (done.current) return;
    done.current = true;
    onDone(name?.trim());
  };

  return (
    <input
      className="pose-name-input"
      aria-label="Pose name"
      autoFocus
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(value);
        else if (e.key === "Escape") finish();
      }}
      onBlur={() => finish(value)}
    />
  );
}
