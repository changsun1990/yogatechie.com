import { useRef, useState, type ReactNode } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragOverEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import { CountInput, CueEditor, DurationInput, DurationPresets } from "../../components/editors";
import { Menu, useToast, type MenuItem } from "../../components/ui";
import { formatDuration, formatExactDuration } from "../../lib/format";
import { poseShares, sharedRoundSeconds } from "../../lib/smartTiming";
import { copyPoseEntry } from "../../lib/sequenceOps";
import {
  displayName, displaySanskrit, isCustomPoseId, newId, repetitionsOf, sectionDuration, sectionPoseDuration, timesThrough, worksBothSides,
  type Pose, type PoseEntry, type Section,
} from "../../lib/models";
import { SIDE_NAMES, firstSide, isOneSided, otherSide, poseCues, roundSides, sideChange, type Side } from "../../lib/sides";
import { SideBadge } from "../../components/SideBadge";

interface SectionEditorProps {
  section: Section;
  /** One round's time when it comes from the whole sequence's length rather than the section's own */
  roundSeconds?: number;
  index: number;
  sectionCount: number;
  otherSections: { id: string; name: string }[];
  onChange: (section: Section) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAddPoses: () => void;
  /** Adds poses from one of the user's templates; left out where that doesn't apply, as in YogaGeek's templates */
  onAddTemplate?: () => void;
  onMovePoses: (entries: PoseEntry[], toSectionId: string) => void;
  onCopyPoses: (entries: PoseEntry[], toSectionId: string) => void;
  /** Saves poses as one of the user's templates: some picked, or the whole section with its rounds and time */
  onSaveTemplate?: (entries: PoseEntry[], wholeSection?: boolean) => void;
  onPractice?: () => void;
}

export function SectionEditor({
  section, roundSeconds = section.sectionDuration, index, sectionCount, otherSections, onChange, onMove, onDuplicate, onDelete, onAddPoses, onAddTemplate, onMovePoses, onCopyPoses, onSaveTemplate, onPractice,
}: SectionEditorProps) {
  const { posesById } = useData();
  const toast = useToast();
  const [expanded, setExpanded] = useState<string | null>(null);
  /** The poses ticked while selecting several at once; null when not selecting */
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [showTiming, setShowTiming] = useState(section.sectionDuration !== undefined);
  const [showRounds, setShowRounds] = useState(section.repetitions !== undefined);
  const rounds = repetitionsOf(section);
  // A pose dragged from another section can be dropped on the header, or in the section while it's empty
  const { setNodeRef: headerDrop } = useDroppable({ id: SECTION_DROP + section.id });
  const { setNodeRef: emptyDrop } = useDroppable({ id: `${SECTION_DROP}${section.id}${EMPTY_DROP}`, disabled: section.poses.length > 0 });

  const updateEntry = (id: string, change: Partial<PoseEntry> | ((entry: PoseEntry) => PoseEntry)) =>
    onChange({ ...section, poses: section.poses.map((p) => (p.id === id ? (typeof change === "function" ? change(p) : { ...p, ...change }) : p)) });

  const duration = sectionDuration(section);
  // How practice's smart timing shares one round between the poses
  const shares = roundSeconds && section.poses.length ? poseShares(section, roundSeconds, posesById) : undefined;
  const shared = shares?.size ? [...shares.values()] : undefined;
  const needed = shares ? sharedRoundSeconds(section, shares) : 0;
  const [shortest, longest] = shared ? [Math.min(...shared), Math.max(...shared)] : [0, 0];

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
      label: "Flip the photos", icon: "flip",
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
    ...(onSaveTemplate ? [{ label: "Save section as template", icon: "template" as const, onSelect: () => onSaveTemplate(section.poses, true), disabled: !section.poses.length }] : []),
    "divider",
    { label: "Delete section", icon: "trash", destructive: true, onSelect: onDelete },
  ];

  return (
    <section className="section-editor">
      <header className="section-header" ref={headerDrop}>
        <span className="section-number">{index + 1}</span>
        <input className="section-name" value={section.name} onChange={(e) => onChange({ ...section, name: e.target.value })} placeholder="Section name" aria-label="Section name" />
        {rounds > 1 && <button className="reps-badge" onClick={() => setShowRounds(true)} title={`${rounds} rounds`}>×{rounds}</button>}
        {rounds > 1 && (
          <button
            className={`chip chip-button switch-sides ${section.switchSides ? "selected" : ""}`}
            aria-pressed={!!section.switchSides}
            title="Each round after the first works the other side of one-sided poses, like Warrior II, so you add each pose once"
            onClick={() => onChange({ ...section, switchSides: section.switchSides ? undefined : true })}
          >
            <Icon name="flip" size={13} />Switch sides
          </button>
        )}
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
          <CountInput
            label="Rounds"
            value={rounds}
            unit={["round", "rounds"]}
            onChange={(count) => onChange({ ...section, repetitions: count > 1 ? count : undefined, switchSides: count > 1 ? section.switchSides : undefined })}
          />
          <span className="field-hint">
            {rounds > 1
              ? `Practice goes through these poses ${rounds} times${section.switchSides ? ", switching sides each round" : ""}.`
              : "Practice these poses more than once, like 5 rounds of Sun Salutation A."}
          </span>
        </div>
      )}

      {showTiming && (
        <div className="section-timing">
          <span className="field-label">Section time</span>
          <DurationInput label="Section time" value={section.sectionDuration} onChange={(sectionDuration) => onChange({ ...section, sectionDuration })} />
          <span className="field-hint">
            {section.sectionDuration !== undefined
              ? !shared
                ? "Shared between the poses in practice."
                : roundSeconds && needed > roundSeconds
                  ? `Too short for these poses: practice will take ${formatExactDuration(needed)}${rounds > 1 ? " a round" : ""}.`
                  : `Shared between the poses${rounds > 1 ? " each round" : ""}: ${shortest === longest ? "" : `${formatExactDuration(shortest)} to `}${formatExactDuration(longest)} each. A pose with its own duration keeps it.`
              : sectionPoseDuration(section) > 0 ? `From poses: ${formatDuration(sectionPoseDuration(section))}${rounds > 1 ? " each round" : ""}` : "Optional: practice shares it between the poses, so you don't have to time each one."}
          </span>
        </div>
      )}

      {/* At the top, so a long section doesn't have to be scrolled through first */}
      {selected ? (
        <p className="section-hint muted">Tap poses to select them</p>
      ) : (
        <div className="section-actions">
          <button className="btn btn-ghost btn-sm" onClick={onAddPoses}><Icon name="plus" size={16} />Add Pose</button>
          {onAddTemplate && <button className="btn btn-ghost btn-sm" onClick={onAddTemplate}><Icon name="template" size={16} />Add Template</button>}
          {section.poses.length > 1 && <button className="btn btn-ghost btn-sm" onClick={startSelecting}><Icon name="check" size={16} />Select</button>}
        </div>
      )}

      <SortableContext items={section.poses.map((p) => p.id)} strategy={verticalListSortingStrategy}>
        <ol className="pose-rows">
          {section.poses.map((entry, i) => (
            <PoseRow
              key={entry.id}
              entry={entry}
              switchSides={!!section.switchSides && rounds > 1}
              pose={posesById.get(entry.poseId)}
              share={shares?.get(entry.id)}
              expanded={expanded === entry.id}
              selected={selected ? selected.has(entry.id) : undefined}
              onSelect={() => toggleSelected(entry.id)}
              onToggle={() => setExpanded(expanded === entry.id ? null : entry.id)}
              onChange={(change) => updateEntry(entry.id, change)}
              menu={[
                { label: "Move up", icon: "arrowUp", onSelect: () => onChange({ ...section, poses: arrayMove(section.poses, i, i - 1) }), disabled: i === 0 },
                { label: "Move down", icon: "arrowDown", onSelect: () => onChange({ ...section, poses: arrayMove(section.poses, i, i + 1) }), disabled: i === section.poses.length - 1 },
                { label: "Duplicate", icon: "copy", onSelect: () => onChange({ ...section, poses: [...section.poses.slice(0, i + 1), { ...entry, id: newId() }, ...section.poses.slice(i + 1)] }) },
                { label: entry.mirrored ? "Unflip the photo" : "Flip the photo", icon: "flip", onSelect: () => updateEntry(entry.id, { mirrored: entry.mirrored ? undefined : true }) },
                ...otherSections.map((other) => ({ label: `Move to ${sectionLabel(other.name)}`, icon: "layers" as const, onSelect: () => onMovePoses([entry], other.id) })),
                "divider",
                { label: "Remove pose", icon: "trash", destructive: true, onSelect: () => onChange({ ...section, poses: section.poses.filter((p) => p.id !== entry.id) }) },
              ]}
            />
          ))}
        </ol>
      </SortableContext>

      {section.poses.length === 0 && <p className="muted section-empty" ref={emptyDrop}>No poses yet</p>}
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
                {onSaveTemplate && <button className="btn btn-sm btn-secondary" onClick={() => { onSaveTemplate(chosen); setSelected(null); }}><Icon name="template" size={15} />Save as template</button>}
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

/** Drop targets for a whole section, by its id, rather than for one of its poses */
const SECTION_DROP = "section:";
const EMPTY_DROP = ":empty";

/**
 * Around all of an editor's sections, so a pose can be dragged within its section or into another one: it moves
 * there as it's dragged over the other section's poses, header or empty space, and takes its place on dropping
 */
export function PoseDragArea({ sections, onMovePose, children }: {
  sections: Section[];
  onMovePose: (id: string, sectionId: string, target?: string) => void;
  children: ReactNode;
}) {
  const { posesById } = useData();
  const [dragging, setDragging] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const sectionOf = (id: string) => sections.find((s) => s.poses.some((p) => p.id === id));
  /** What the pointer is over: a pose, or a section's header or empty space */
  const place = (overId: string): { sectionId?: string; target?: string } =>
    overId.startsWith(SECTION_DROP) ? { sectionId: overId.slice(SECTION_DROP.length).replace(EMPTY_DROP, "") } : { sectionId: sectionOf(overId)?.id, target: overId };

  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    const from = sectionOf(String(active.id));
    const { sectionId, target } = place(String(over.id));
    if (from && sectionId && sectionId !== from.id) onMovePose(String(active.id), sectionId, target);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null);
    if (!over || active.id === over.id) return;
    const { sectionId, target } = place(String(over.id));
    if (sectionId && target) onMovePose(String(active.id), sectionId, target);
  }

  const entry = dragging ? sectionOf(dragging)?.poses.find((p) => p.id === dragging) : undefined;
  const pose = entry && posesById.get(entry.poseId);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={({ active }) => setDragging(String(active.id))}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      {children}
      <DragOverlay>
        {entry && (
          <div className="pose-drag-preview">
            <PoseImage pose={pose} className="thumb" mirrored={entry.mirrored} />
            <strong>{displayName(entry, pose)}</strong>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

/** Both sides first, as one-sided poses are added: the right side, then the left */
const SIDE_CHOICES = [["both", "Both sides"], ["right", "Right only"], ["left", "Left only"]] as const;
/** In a section that switches sides each round: both sides every round, or one side a round, switching */
const SWITCHING_CHOICES = [["both", "Both each round"], ["one", "One each round"]] as const;
/** Which side comes first: of the two each time, or in the first round when it's one side a round */
const FIRST_SIDES = [["right", "Right first"], ["left", "Left first"]] as const;

/** Both sides, starting with the given one */
const bothFrom = (side: Side) => (side === "right" ? "right-left" : "left-right");

/** The side an entry gets for a Sides choice; both sides, or one side a round, keeps the side it starts on */
function chosenSide(entry: PoseEntry, choice: "both" | "one" | Side): PoseEntry["side"] {
  const first = firstSide(entry);
  if (choice === "both") return worksBothSides(entry) ? entry.side : bothFrom(first);
  return choice === "one" ? first : choice;
}

/** What the Sides choice means for a pose that starts on a given side, when it needs saying. The same as the app */
function sidesHint(entry: PoseEntry, first: Side | undefined, switchSides: boolean) {
  if (!first) return switchSides ? "Pick both sides every round, or one side a round." : "Pick both sides, or just one.";
  const one = SIDE_NAMES[first].toLowerCase(), other = SIDE_NAMES[otherSide(first)].toLowerCase();
  if (switchSides) {
    return worksBothSides(entry)
      ? `Both sides every round: ${one}, then ${other}, and the next round ${other}, then ${one}.`
      : `One side a round: the ${one} side, then the ${other} side the next round.`;
  }
  return worksBothSides(entry) ? undefined : "Done on one side only here.";
}

function PoseRow({ entry, switchSides, pose, share, expanded, selected, onSelect, onToggle, onChange, menu }: {
  entry: PoseEntry;
  /** Its section works the other side each round */
  switchSides: boolean;
  pose?: Pose;
  /** Its seconds from the section's time, when it has no duration of its own */
  share?: number;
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
  // Only for poses done one side at a time; no choice until a side is chosen or named, except one side a round,
  // from the right, in a section that switches sides
  const sides = roundSides(entry, 1, switchSides, isOneSided(entry.poseId, pose));
  const oneSided = !!sides || isOneSided(entry.poseId, pose);
  const bothSides = worksBothSides(entry);
  const sideChoice = bothSides ? "both" : sides && switchSides ? "one" : sides?.[0];
  const hint = sidesHint(entry, sides?.[0], switchSides);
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
            {reps > 1 && <span className="reps-badge">×{reps}{bothSides && " each side"}</span>}
            <SideBadge entry={entry} pose={pose} switchSides={switchSides} />
          </span>
          <span className="sanskrit">{custom ? "Your own pose" : sanskrit}</span>
        </div>
        <div className="pose-row-chips">
          {entry.duration !== undefined && <span className="chip"><Icon name="clock" size={13} />{formatDuration(entry.duration)}</span>}
          {share !== undefined && <span className="chip chip-share" title={`Its share of the section's time${timesThrough(entry) > 1 ? ", each time" : ""}`}><Icon name="sparkles" size={13} />{formatExactDuration(share)}</span>}
          {entry.breath && <span className="chip" title={entry.breath}><Icon name="wind" size={13} /></span>}
          {entry.customCues.length > 0 && <span className="chip" title="Your cues"><Icon name="cue" size={13} />{entry.customCues.length}</span>}
          {entry.notes && <span className="chip" title="Notes"><Icon name="note" size={13} /></span>}
        </div>
        {!selecting && (
          <>
            {/* A pencil, so it isn't taken for the menu beside it; filled in while the details are open */}
            <button className={`icon-btn small edit-pose ${expanded ? "open" : ""}`} onClick={onToggle} aria-expanded={expanded} aria-label="Edit pose" title="Edit pose">
              <Icon name="pencil" size={15} />
            </button>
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
            {oneSided && (
              <div className="field">
                <span className="field-label">Sides</span>
                {/* A section that switches sides each round does one-sided poses one side a round, or both */}
                <div className="side-choice" role="radiogroup" aria-label="Sides">
                  {(switchSides ? SWITCHING_CHOICES : SIDE_CHOICES).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={sideChoice === value}
                      className={`chip chip-button ${sideChoice === value ? "selected" : ""}`}
                      onClick={() => onChange(sideChange(entry, chosenSide(entry, value)))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {(bothSides || (switchSides && sides)) && (
                  <div className="side-order" role="radiogroup" aria-label="Which side first">
                    {FIRST_SIDES.map(([side, label]) => (
                      <button
                        key={side}
                        type="button"
                        role="radio"
                        aria-checked={firstSide(entry) === side}
                        className={`link-small ${firstSide(entry) === side ? "selected" : ""}`}
                        onClick={() => onChange(sideChange(entry, bothSides ? bothFrom(side) : side))}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {hint && <span className="field-hint">{hint}</span>}
              </div>
            )}
            <div className="field">
              <span className="field-label"><Icon name="repeat" size={15} /> Repeat</span>
              <CountInput
                label="Repeat pose"
                value={reps}
                unit={bothSides ? ["time on each side", "times on each side"] : ["time", "times"]}
                onChange={(count) => onChange({ repetitions: count > 1 ? count : undefined })}
              />
              {(reps > 1 || (bothSides && entry.duration)) && (
                <span className="field-hint">
                  {entry.duration
                    ? `${formatExactDuration(entry.duration)} ${bothSides ? "on each side" : "each"}, ${formatExactDuration(entry.duration * reps * (bothSides ? 2 : 1))} in all. `
                    : ""}
                  {reps > 1 ? "Practice counts each one." : ""}
                </span>
              )}
            </div>
            <div className="field">
              <span className="field-label"><Icon name="flip" size={15} /> Direction</span>
              <label className="toggle" title="Turns the photo to face the other way">
                <input type="checkbox" checked={!!entry.mirrored} onChange={(e) => onChange({ mirrored: e.target.checked || undefined })} />
                <span>Flip the photo</span>
              </label>
            </div>
          </div>

          <label className="field">
            <span><Icon name="wind" size={15} /> Breath</span>
            <input value={entry.breath} onChange={(e) => onChange({ breath: e.target.value })} placeholder="e.g. Inhale arms up, exhale fold" />
          </label>

          <div className="field">
            <span className="field-label"><Icon name="cue" size={15} /> Cues</span>
            <CueEditor cues={entry.customCues} defaultCues={poseCues(pose, firstSide(entry))} onChange={(customCues) => onChange({ customCues })} />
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
