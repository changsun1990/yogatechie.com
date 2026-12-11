import { useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import { CueEditor, DurationInput, DurationPresets } from "../../components/editors";
import { Menu, type MenuItem } from "../../components/ui";
import { formatDuration } from "../../lib/format";
import {
  displayName, displaySanskrit, isCustomPoseId, newId, sectionDuration, sectionPoseDuration,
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
  onMovePose: (entry: PoseEntry, toSectionId: string) => void;
  onPractice?: () => void;
}

export function SectionEditor({ section, index, sectionCount, otherSections, onChange, onMove, onDuplicate, onDelete, onAddPoses, onMovePose, onPractice }: SectionEditorProps) {
  const { posesById } = useData();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showTiming, setShowTiming] = useState(section.sectionDuration !== undefined);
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
  const menu: (MenuItem | "divider")[] = [
    ...(onPractice ? [{ label: "Practice this section", icon: "play" as const, onSelect: onPractice, disabled: !section.poses.length }, "divider" as const] : []),
    { label: "Move up", icon: "arrowUp", onSelect: () => onMove(-1), disabled: index === 0 },
    { label: "Move down", icon: "arrowDown", onSelect: () => onMove(1), disabled: index === sectionCount - 1 },
    { label: "Duplicate section", icon: "copy", onSelect: onDuplicate },
    "divider",
    { label: "Delete section", icon: "trash", destructive: true, onSelect: onDelete },
  ];

  return (
    <section className="section-editor">
      <header className="section-header">
        <span className="section-number">{index + 1}</span>
        <input className="section-name" value={section.name} onChange={(e) => onChange({ ...section, name: e.target.value })} placeholder="Section name" aria-label="Section name" />
        <span className="section-summary muted">
          {section.poses.length} {section.poses.length === 1 ? "pose" : "poses"}{duration > 0 && ` · ${formatDuration(duration)}`}
        </span>
        <button className={`icon-btn ${showTiming ? "active" : ""}`} title="Section time" aria-label="Section time" onClick={() => setShowTiming(!showTiming)}><Icon name="clock" size={18} /></button>
        <Menu items={menu} label="Section actions" />
      </header>

      {showTiming && (
        <div className="section-timing">
          <span className="field-label">Section time</span>
          <DurationInput label="Section time" value={section.sectionDuration} onChange={(sectionDuration) => onChange({ ...section, sectionDuration })} />
          <span className="field-hint">
            {section.sectionDuration !== undefined
              ? "Practice runs one timer for the whole section."
              : sectionPoseDuration(section) > 0 ? `From poses: ${formatDuration(sectionPoseDuration(section))}` : "Optional: one timer for the whole section instead of per pose."}
          </span>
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
                onToggle={() => setExpanded(expanded === entry.id ? null : entry.id)}
                onChange={(change) => updateEntry(entry.id, change)}
                menu={[
                  { label: "Move up", icon: "arrowUp", onSelect: () => onChange({ ...section, poses: arrayMove(section.poses, i, i - 1) }), disabled: i === 0 },
                  { label: "Move down", icon: "arrowDown", onSelect: () => onChange({ ...section, poses: arrayMove(section.poses, i, i + 1) }), disabled: i === section.poses.length - 1 },
                  { label: "Duplicate", icon: "copy", onSelect: () => onChange({ ...section, poses: [...section.poses.slice(0, i + 1), { ...entry, id: newId() }, ...section.poses.slice(i + 1)] }) },
                  ...otherSections.map((other) => ({ label: `Move to ${other.name || "untitled section"}`, icon: "layers" as const, onSelect: () => onMovePose(entry, other.id) })),
                  "divider",
                  { label: "Remove pose", icon: "trash", destructive: true, onSelect: () => onChange({ ...section, poses: section.poses.filter((p) => p.id !== entry.id) }) },
                ]}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      {section.poses.length === 0 && <p className="muted section-empty">No poses yet</p>}
      <button className="btn btn-ghost add-pose-btn" onClick={onAddPoses}><Icon name="plus" />Add Pose</button>
    </section>
  );
}

function PoseRow({ entry, pose, expanded, onToggle, onChange, menu }: {
  entry: PoseEntry;
  pose?: Pose;
  expanded: boolean;
  onToggle: () => void;
  onChange: (change: Partial<PoseEntry> | ((entry: PoseEntry) => PoseEntry)) => void;
  menu: (MenuItem | "divider")[];
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const custom = isCustomPoseId(entry.poseId);
  const name = displayName(entry, pose);
  const sanskrit = displaySanskrit(entry, pose);

  return (
    <li ref={setNodeRef} style={style} className={`pose-row ${expanded ? "expanded" : ""} ${isDragging ? "dragging" : ""}`}>
      <div className="pose-row-main">
        <button className="drag-handle" {...attributes} {...listeners} aria-label={`Drag to reorder ${name}`}><Icon name="grip" size={18} /></button>
        <PoseImage pose={pose} className="thumb" />
        <button className="pose-row-text" onClick={onToggle} aria-expanded={expanded}>
          <strong>{name}</strong>
          <span className="sanskrit">{custom ? "Your own pose" : sanskrit}</span>
        </button>
        <div className="pose-row-chips">
          {entry.duration !== undefined && <span className="chip"><Icon name="clock" size={13} />{formatDuration(entry.duration)}</span>}
          {entry.breath && <span className="chip" title={entry.breath}><Icon name="wind" size={13} /></span>}
          {entry.customCues.length > 0 && <span className="chip" title="Your cues"><Icon name="cue" size={13} />{entry.customCues.length}</span>}
          {entry.notes && <span className="chip" title="Notes"><Icon name="note" size={13} /></span>}
        </div>
        <button className="icon-btn" onClick={onToggle} aria-label={expanded ? "Close details" : "Edit details"}><Icon name={expanded ? "chevronUp" : "chevronDown"} size={18} /></button>
        <Menu items={menu} label="Pose actions" />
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
                value={name}
                onChange={(e) => {
                  const value = e.target.value;
                  // Keeps the name only if it differs from the library pose's; poses the user made always keep theirs
                  onChange((current) => ({ ...current, customName: pose && (value.trim() === "" || value.trim() === pose.nameEnglish) ? undefined : value }));
                }}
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
