import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker, useLocation, useNavigate, useParams } from "react-router-dom";
import { deleteSequence, saveSequence } from "../../data/api";
import { useUser } from "../../data/auth";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { DurationInput } from "../../components/editors";
import { PremiumLocked, usePremium } from "../../components/premium";
import { canWatch } from "../../components/flow/watchable";
import { ConfirmDialog, EmptyState, Menu, PageLoading, Spinner, useToast } from "../../components/ui";
import { track } from "../../lib/analytics";
import { formatDuration } from "../../lib/format";
import { sectionSeconds } from "../../lib/smartTiming";
import { groupColor, groupStyle } from "../../lib/groupStyle";
import { DEFAULT_GROUP, newSection, newSequence, sequenceDuration, sequencePoseCount, type PoseEntry, type Section, type Sequence } from "../../lib/models";
import { copyPoseEntry, copySection, duplicateSequence, movePose, templateFrom } from "../../lib/sequenceOps";
import { PoseBubbles, SequenceCover } from "./SequenceCover";
import { PosePickerDialog } from "./PosePickerDialog";
import { SaveTemplateDialog } from "./SaveTemplateDialog";
import { PoseDragArea, SectionEditor } from "./SectionEditor";
import { ShareSequenceDialog } from "./ShareSequenceDialog";
import { TemplatePickerDialog } from "./TemplatePickerDialog";

// three.js loads only when someone watches
const WatchFlow = lazy(() => import("../../components/flow/WatchFlow"));

export function SequenceEditorPage() {
  const { sequenceId } = useParams();
  const location = useLocation();
  const { sequences, sequencesLoaded } = useData();
  const { isPremium, billingLoaded } = usePremium();
  // Made once per visit, so a new sequence isn't swapped for a blank one when the page updates (as it does on saving)
  const newDraft = useMemo(() => (location.state as { draft?: Sequence } | null)?.draft ?? newSequence(), [location.key]);

  if (!billingLoaded || (sequenceId && !sequencesLoaded)) return <PageLoading />;
  if (!isPremium) {
    return <div className="page"><PremiumLocked title="Build your own sequences" message="Design, organize and practice your own sequences with YogaGeek Premium." /></div>;
  }

  if (!sequenceId) return <SequenceEditor key={newDraft.id} initial={newDraft} isNew />;
  const saved = sequences.find((s) => s.id === sequenceId);
  if (!saved) {
    return (
      <div className="page">
        <EmptyState icon="sequences" title="Sequence not found" actions={<Link className="btn btn-secondary" to="/sequences">My Sequences</Link>}>
          It may have been deleted.
        </EmptyState>
      </div>
    );
  }
  return <SequenceEditor key={saved.id} initial={saved} isNew={false} />;
}

function SequenceEditor({ initial, isNew: startsNew }: { initial: Sequence; isNew: boolean }) {
  const user = useUser();
  const { groups, sequences, posesById } = useData();
  const navigate = useNavigate();
  const toast = useToast();
  const [draft, setDraft] = useState(initial);
  const [isNew, setIsNew] = useState(startsNew);
  const [dirty, setDirty] = useState(startsNew);
  const [saving, setSaving] = useState(false);
  const [pickingFor, setPickingFor] = useState<Section | null>(null);
  const [templateFor, setTemplateFor] = useState<Section | null>(null);
  const [savingTemplate, setSavingTemplate] = useState<{ poses: PoseEntry[]; section: Section; wholeSection: boolean } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** The sequence as it stood when Watch was pressed */
  const [watching, setWatching] = useState<Sequence | null>(null);
  const [newGroup, setNewGroup] = useState<string | null>(null);
  const savedVersion = useRef(initial);
  /** Read by the leave-page guard, which must see a save before the next render does */
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // Changes saved elsewhere (another tab, or the iPhone) show up here while there's nothing unsaved
  const live = sequences.find((s) => s.id === initial.id);
  useEffect(() => {
    if (live && !dirty && !isNew && live !== savedVersion.current) {
      savedVersion.current = live;
      setDraft(live);
    }
  }, [live, dirty, isNew]);

  const change = useCallback((update: (s: Sequence) => Sequence) => {
    setDraft((current) => update(current));
    setDirty(true);
  }, []);

  const save = useCallback(async () => {
    if (saving) return false;
    setSaving(true);
    const toSave = { ...draft, name: draft.name.trim() || "Untitled Sequence", updatedAt: new Date() };
    try {
      await saveSequence(user.uid, toSave, isNew);
      setDraft(toSave);
      setDirty(false);
      dirtyRef.current = false;
      if (isNew) {
        track("create_sequence");
        setIsNew(false);
        navigate(`/sequences/${toSave.id}`, { replace: true });
      }
      return true;
    } catch {
      toast.show("Couldn't save. Check your connection and try again.", "error");
      return false;
    } finally {
      setSaving(false);
    }
  }, [draft, isNew, navigate, saving, toast, user.uid]);

  // ⌘S / Ctrl+S saves
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "s") {
        event.preventDefault();
        if (dirty) save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dirty, save]);

  // Leaving with unsaved changes asks first, in the app and when closing the tab
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirtyRef.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const updateSection = (section: Section) => change((s) => ({ ...s, sections: s.sections.map((x) => (x.id === section.id ? section : x)) }));
  const moveSection = (index: number, direction: -1 | 1) => change((s) => {
    const sections = [...s.sections];
    const [moved] = sections.splice(index, 1);
    sections.splice(index + direction, 0, moved);
    return { ...s, sections };
  });
  const movePoses = (entries: PoseEntry[], fromId: string, toId: string) => change((s) => {
    const moving = new Set(entries.map((p) => p.id));
    return {
      ...s,
      sections: s.sections.map((x) =>
        x.id === fromId ? { ...x, poses: x.poses.filter((p) => !moving.has(p.id)) }
          : x.id === toId ? { ...x, poses: [...x.poses, ...entries] } : x),
    };
  });
  const addPoses = (entries: PoseEntry[], toId: string) =>
    change((s) => ({ ...s, sections: s.sections.map((x) => (x.id === toId ? { ...x, poses: [...x.poses, ...entries] } : x)) }));

  async function practice(sectionIndex?: number) {
    if (dirty && !(await save())) return;
    navigate(`/practice/${draft.id}${sectionIndex !== undefined ? `?section=${sectionIndex}` : ""}`);
  }

  const groupOptions = [...new Set([...groups, draft.group || DEFAULT_GROUP])].sort((a, b) => a.localeCompare(b));
  const poseCount = sequencePoseCount(draft);
  const duration = sequenceDuration(draft);
  const roundSeconds = sectionSeconds(draft, posesById);

  return (
    <div className="page editor-page">
      <div className="editor-topbar">
        <Link className="back-link" to="/sequences"><Icon name="chevronLeft" size={18} />My Sequences</Link>
        <div className="editor-status muted">
          {saving ? <><Spinner small />Saving…</> : dirty ? "Unsaved changes" : isNew ? "" : "All changes saved"}
        </div>
        <div className="editor-actions">
          <button className="btn btn-secondary" onClick={() => practice()} disabled={!poseCount}><Icon name="play" size={16} />Practice</button>
          {canWatch(draft.sections) && (
            <button className="btn btn-secondary" onClick={() => setWatching(draft)} title="Watch the 3D teacher go through it"><Icon name="play" size={16} filled />Watch</button>
          )}
          {!isNew && <button className="btn btn-secondary" onClick={() => (dirty ? toast.show("Save your changes before sharing.") : setSharing(true))}><Icon name="share" size={16} />Share</button>}
          {/* Always at full strength: dark when there's something to save, and a clear "Saved" when there isn't */}
          <button className={`btn ${dirty ? "btn-primary btn-save" : "btn-secondary"}`} onClick={() => (dirty ? save() : toast.show("All changes are saved."))} disabled={saving}>
            {isNew ? "Create Sequence" : dirty ? "Save" : <><Icon name="check" size={16} />Saved</>}
          </button>
          {!isNew && (
            <Menu items={[
              { label: "Duplicate", icon: "copy", onSelect: () => saveSequence(user.uid, duplicateSequence(draft), true).then(() => toast.show("Sequence duplicated", "success")) },
              ...(draft.isTemplate ? [] : [{ label: "Save as Template", icon: "template" as const, onSelect: () => saveSequence(user.uid, templateFrom(draft), true).then(() => toast.show("Saved as a template", "success")) }]),
              "divider",
              { label: "Delete sequence", icon: "trash", destructive: true, onSelect: () => setConfirmDelete(true) },
            ]} />
          )}
        </div>
      </div>

      {/* Its cover in its group's color, as on My Sequences; it changes as poses are added */}
      <div className="editor-hero" style={groupColor(draft.group || DEFAULT_GROUP, groups)}>
        <SequenceCover sequence={draft} posesById={posesById} icon={groupStyle(draft.group || DEFAULT_GROUP, groups).icon} fade={0.5} className="editor-cover">
          <span className="editor-hero-group"><Icon name={groupStyle(draft.group || DEFAULT_GROUP, groups).icon} size={14} />{draft.group || DEFAULT_GROUP}</span>
          <span className="editor-hero-poses"><PoseBubbles sequence={draft} posesById={posesById} size={32} shown={6} /></span>
        </SequenceCover>
      </div>

      <section className="editor-details card">
        <input
          className="sequence-name-input"
          value={draft.name}
          onChange={(e) => change((s) => ({ ...s, name: e.target.value }))}
          placeholder={draft.isTemplate ? "Template name" : "Sequence name"}
          aria-label="Sequence name"
          autoFocus={isNew && !draft.name}
        />
        <textarea
          className="sequence-description-input"
          rows={2}
          value={draft.description}
          onChange={(e) => change((s) => ({ ...s, description: e.target.value }))}
          placeholder="Description (optional)"
          aria-label="Description"
        />
        <div className="editor-meta">
          <label className="field inline">
            <span><Icon name="folder" size={15} /> Group</span>
            {newGroup !== null ? (
              <span className="inline-new-group">
                <input autoFocus value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="New group name" onKeyDown={(e) => {
                  if (e.key === "Enter" && newGroup.trim()) { change((s) => ({ ...s, group: newGroup.trim() })); setNewGroup(null); }
                  if (e.key === "Escape") setNewGroup(null);
                }} />
                <button className="btn btn-sm btn-primary" disabled={!newGroup.trim()} onClick={() => { change((s) => ({ ...s, group: newGroup.trim() })); setNewGroup(null); }}>Set</button>
              </span>
            ) : (
              <select className="select" value={draft.group || DEFAULT_GROUP} onChange={(e) => (e.target.value === "__new" ? setNewGroup("") : change((s) => ({ ...s, group: e.target.value })))}>
                {groupOptions.map((g) => <option key={g} value={g}>{g}</option>)}
                <option value="__new">New group…</option>
              </select>
            )}
          </label>
          <div className="field inline">
            <span><Icon name="clock" size={15} /> Target length</span>
            <DurationInput label="Target length" value={draft.targetDuration || undefined} onChange={(seconds) => change((s) => ({ ...s, targetDuration: seconds ?? 0 }))} />
          </div>
          <label className="toggle">
            <input type="checkbox" checked={draft.isTemplate} onChange={(e) => change((s) => ({ ...s, isTemplate: e.target.checked }))} />
            <span>Template</span>
          </label>
        </div>
        <div className="editor-summary">
          <span><strong>{draft.sections.length}</strong> {draft.sections.length === 1 ? "section" : "sections"}</span>
          <span><strong>{poseCount}</strong> {poseCount === 1 ? "pose" : "poses"}</span>
          <span><strong>{duration > 0 ? formatDuration(duration) : "—"}</strong> total</span>
        </div>
      </section>

      <PoseDragArea sections={draft.sections} onMovePose={(id, sectionId, target) => change((s) => ({ ...s, sections: movePose(s.sections, id, sectionId, target) }))}>
      <div className="section-list">
        {draft.sections.map((section, index) => (
          <SectionEditor
            key={section.id}
            section={section}
            roundSeconds={roundSeconds.get(section.id)}
            index={index}
            sectionCount={draft.sections.length}
            otherSections={draft.sections.filter((s) => s.id !== section.id).map(({ id, name }) => ({ id, name }))}
            onChange={updateSection}
            onMove={(direction) => moveSection(index, direction)}
            onDuplicate={() => change((s) => ({ ...s, sections: [...s.sections.slice(0, index + 1), copySection(section), ...s.sections.slice(index + 1)] }))}
            onDelete={() => change((s) => ({ ...s, sections: s.sections.filter((x) => x.id !== section.id) }))}
            onAddPoses={() => setPickingFor(section)}
            onAddTemplate={() => setTemplateFor(section)}
            onMovePoses={(entries, toId) => movePoses(entries, section.id, toId)}
            onCopyPoses={(entries, toId) => addPoses(entries.map(copyPoseEntry), toId)}
            onSaveTemplate={(poses, wholeSection = false) => setSavingTemplate({ poses, section, wholeSection })}
            onPractice={() => practice(index)}
          />
        ))}
      </div>
      </PoseDragArea>

      <button className="add-tile" onClick={() => change((s) => ({ ...s, sections: [...s.sections, newSection(s.sections.length ? "New Section" : "Warm Up")] }))}>
        <Icon name="plus" />Add Section
      </button>

      {pickingFor && (
        <PosePickerDialog
          sectionName={pickingFor.name || "section"}
          place={{ sections: draft.sections, index: draft.sections.findIndex((s) => s.id === pickingFor.id) }}
          onClose={() => setPickingFor(null)}
          onAdd={(entries) => addPoses(entries, pickingFor.id)}
        />
      )}
      {templateFor && (
        <TemplatePickerDialog
          sectionName={templateFor.name || "section"}
          currentId={draft.id}
          onClose={() => setTemplateFor(null)}
          onAdd={(entries, templateName) => {
            addPoses(entries, templateFor.id);
            track("add_pose_template", { poses: entries.length });
            toast.show(`Added ${entries.length} ${entries.length === 1 ? "pose" : "poses"} from “${templateName}”`, "success");
          }}
        />
      )}
      {savingTemplate && (
        <SaveTemplateDialog {...savingTemplate} group={draft.group || DEFAULT_GROUP} onClose={() => setSavingTemplate(null)} />
      )}
      {watching && (
        <Suspense fallback={null}>
          <WatchFlow source={watching} posesById={posesById} onClose={() => setWatching(null)} />
        </Suspense>
      )}
      {sharing && <ShareSequenceDialog sequence={draft} onClose={() => setSharing(false)} />}
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete “${draft.name || "this sequence"}”?`}
          message="This permanently deletes the sequence. Copies you shared to the community stay there."
          confirmLabel="Delete"
          destructive
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            setDirty(false);
            dirtyRef.current = false;
            await deleteSequence(draft.id).catch(() => toast.show("Couldn't delete the sequence.", "error"));
            navigate("/sequences", { replace: true });
          }}
        />
      )}
      {blocker.state === "blocked" && (
        <ConfirmDialog
          title="Leave without saving?"
          message="Your changes to this sequence haven't been saved."
          confirmLabel="Leave"
          destructive
          onCancel={() => blocker.reset()}
          onConfirm={() => blocker.proceed()}
        />
      )}
    </div>
  );
}
