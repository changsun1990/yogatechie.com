import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker, useNavigate, useParams } from "react-router-dom";
import { arrayMove } from "@dnd-kit/sortable";
import { deleteLibraryTemplate, saveLibraryTemplate } from "../../data/api";
import { useAuth, useUser } from "../../data/auth";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { ConfirmDialog, EmptyState, Menu, PageLoading, Spinner, useToast } from "../../components/ui";
import {
  TEMPLATE_LEVELS, isTimedSection, newSection, templateSectionTimes, type PoseEntry, type Section, type SequenceTemplate,
} from "../../lib/models";
import { copyPoseEntry, copySection, movePose } from "../../lib/sequenceOps";
import { PosePickerDialog } from "../sequences/PosePickerDialog";
import { PoseDragArea, SectionEditor } from "../sequences/SectionEditor";
import { formatSeconds } from "./TemplateDetailPage";
import { canWatch } from "../../components/flow/watchable";
import { goalColor } from "./TemplatesPage";

// three.js loads only when someone watches
const WatchFlow = lazy(() => import("../../components/flow/WatchFlow"));

/** Sections and poses are edited as in a sequence: rename, time, repeat or flip a pose, or repeat a section */
interface Draft { name: string; description: string; minutes: number; level: string; sections: Section[]; published: boolean }

/** The choice in Goal that makes a new one */
const NEW_GOAL = "__new";
const LENGTHS = Array.from({ length: 12 }, (_, i) => (i + 1) * 5);

/** Where one of YogaGeek's admins changes a template, or makes a new one, for everyone, as in the app */
export function TemplateEditorPage() {
  const { templateId } = useParams();
  const { isAdmin } = useAuth();
  const { templates, templatesLoaded, posesLoaded } = useData();

  if (isAdmin === null || !templatesLoaded || !posesLoaded) return <PageLoading />;
  if (!isAdmin) {
    return (
      <div className="page">
        <EmptyState icon="templates" title="Only YogaGeek can change templates" actions={<Link className="btn btn-secondary" to="/templates">All templates</Link>}>
          To make one your own, open it and choose Use template.
        </EmptyState>
      </div>
    );
  }
  if (!templateId) return <TemplateEditor key="new" initial={null} />;
  const template = templates.find((t) => t.id === templateId);
  if (!template) {
    return (
      <div className="page">
        <EmptyState icon="templates" title="Template not found" actions={<Link className="btn btn-secondary" to="/templates">All templates</Link>}>
          It may have been deleted.
        </EmptyState>
      </div>
    );
  }
  return <TemplateEditor key={template.id} initial={template} />;
}

function TemplateEditor({ initial }: { initial: SequenceTemplate | null }) {
  const user = useUser();
  const { templates, posesById } = useData();
  const navigate = useNavigate();
  const toast = useToast();
  const goals = useMemo(() => [...new Set(templates.map((t) => t.goal))], [templates]);
  const [original] = useState(() => ({
    goal: initial?.goal ?? goals[0] ?? "",
    draft: {
      name: initial?.name ?? "",
      description: initial?.description ?? "",
      minutes: initial?.minutes ?? 10,
      level: initial?.level ?? "All levels",
      sections: initial?.sections.map((s): Section => ({
        ...newSection(s.name, s.poses),
        ...(s.sectionDuration !== undefined ? { sectionDuration: s.sectionDuration } : {}),
        ...(s.repetitions ? { repetitions: s.repetitions } : {}),
        ...(s.switchSides ? { switchSides: true } : {}),
      })) ?? [newSection("Warm Up")],
      published: initial?.published ?? false,
    } satisfies Draft,
  }));
  const [draft, setDraft] = useState<Draft>(original.draft);
  const [goalChoice, setGoalChoice] = useState(original.goal || NEW_GOAL);
  const [newGoal, setNewGoal] = useState("");
  const [pickingFor, setPickingFor] = useState<Section | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** The draft as it stood when Watch was pressed */
  const [watching, setWatching] = useState<SequenceTemplate | null>(null);
  const back = initial ? `/templates/${initial.id}` : "/templates";

  const goal = goalChoice === NEW_GOAL ? newGoal.trim() : goalChoice;
  const dirty = goal !== original.goal || JSON.stringify(draft) !== JSON.stringify(original.draft);
  /** Read by the leave-page guard, which must see a save before the next render does */
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // Leaving with unsaved changes asks first, in the app and when closing the tab
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirtyRef.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Sections without poses aren't saved; untimed ones share what the timed ones leave of the minutes
  const filled = draft.sections.filter((s) => s.poses.length);
  const seconds = templateSectionTimes(filled, draft.minutes);
  const poseCount = filled.reduce((sum, s) => sum + s.poses.length, 0);
  const missing = !draft.name.trim() ? "a name" : !goal ? "a goal" : !filled.length ? "a pose" : null;
  const goalOptions = initial && !goals.includes(initial.goal) ? [...goals, initial.goal] : goals;
  const levelOptions = TEMPLATE_LEVELS.includes(draft.level) ? TEMPLATE_LEVELS : [...TEMPLATE_LEVELS, draft.level];

  const updateSection = (section: Section) => setDraft((d) => ({ ...d, sections: d.sections.map((s) => (s.id === section.id ? section : s)) }));
  const moveSection = (index: number, direction: -1 | 1) => setDraft((d) => ({ ...d, sections: arrayMove(d.sections, index, index + direction) }));
  const addPoses = (entries: PoseEntry[], toId: string) =>
    setDraft((d) => ({ ...d, sections: d.sections.map((s) => (s.id === toId ? { ...s, poses: [...s.poses, ...entries] } : s)) }));
  const movePoses = (entries: PoseEntry[], fromId: string, toId: string) => {
    const moving = new Set(entries.map((e) => e.id));
    setDraft((d) => ({
      ...d,
      sections: d.sections.map((s) =>
        s.id === fromId ? { ...s, poses: s.poses.filter((p) => !moving.has(p.id)) } : s.id === toId ? { ...s, poses: [...s.poses, ...entries] } : s),
    }));
  };

  /** The template as it would be saved */
  const draftTemplate = (): SequenceTemplate => {
    const name = draft.name.trim();
    return {
      id: initial?.id ?? newTemplateId(name, templates),
      name,
      description: draft.description.trim(),
      goal,
      minutes: draft.minutes,
      level: draft.level,
      sections: filled.map((s, i) => ({
        name: s.name.trim() || `Section ${i + 1}`,
        seconds: seconds[i],
        poses: s.poses,
        ...(s.sectionDuration !== undefined ? { sectionDuration: s.sectionDuration } : {}),
        ...(s.repetitions ? { repetitions: s.repetitions } : {}),
        ...(s.switchSides ? { switchSides: true } : {}),
      })),
      order: initial?.order ?? Math.max(-1, ...templates.map((t) => t.order)) + 1,
      published: draft.published,
    };
  };
  // Only once the 3D teacher knows every pose
  const watchable = canWatch(filled);

  async function save() {
    if (missing || saving) return;
    setSaving(true);
    const template = draftTemplate();
    try {
      await saveLibraryTemplate(user.uid, template);
      dirtyRef.current = false;
      toast.show(initial ? "Saved for everyone" : "Template added for everyone", "success");
      navigate(`/templates/${template.id}`, { replace: true });
    } catch {
      toast.show("Couldn't save the template. Check your connection and try again.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page editor-page template-editor" style={goalColor(goal)}>
      <div className="editor-topbar">
        <Link className="back-link" to={back}><Icon name="chevronLeft" size={18} />{initial ? initial.name : "Templates"}</Link>
        <div className="editor-status muted">
          {saving ? <><Spinner small />Saving…</> : missing && dirty ? `Add ${missing} to save` : dirty ? "Unsaved changes" : ""}
        </div>
        <div className="editor-actions">
          {watchable && (
            <button className="btn btn-secondary" onClick={() => setWatching(draftTemplate())} title="Watch the flow as it stands, before saving">
              <Icon name="play" size={16} filled />Watch
            </button>
          )}
          <Link className="btn btn-secondary" to={back}>Cancel</Link>
          <button className="btn btn-primary btn-save" onClick={save} disabled={!!missing || saving || (!!initial && !dirty)}>
            {initial ? "Save for everyone" : "Add template"}
          </button>
          {initial && <Menu items={[{ label: "Delete template", icon: "trash", destructive: true, onSelect: () => setConfirmDelete(true) }]} />}
        </div>
      </div>

      <p className="admin-note"><Icon name="sparkles" size={16} />{initial ? "You're changing YogaGeek's template: saving changes it for everyone." : "A new YogaGeek template, for everyone on the Templates page."}</p>

      <section className="editor-details card">
        <input
          className="sequence-name-input"
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          placeholder="Template name"
          aria-label="Template name"
          autoFocus={!initial}
        />
        <textarea
          className="sequence-description-input"
          rows={2}
          value={draft.description}
          onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
          placeholder="What it's for and how it feels"
          aria-label="Description"
        />
        <div className="editor-meta">
          <label className="field inline">
            <span><Icon name="target" size={15} /> Goal</span>
            <select className="select" value={goalChoice} onChange={(e) => setGoalChoice(e.target.value)}>
              {goalOptions.map((g) => <option key={g} value={g}>{g}</option>)}
              <option value={NEW_GOAL}>New goal…</option>
            </select>
            {goalChoice === NEW_GOAL && (
              <span className="inline-new-group">
                <input autoFocus value={newGoal} onChange={(e) => setNewGoal(e.target.value)} placeholder="New goal, such as Office Break" aria-label="New goal" />
              </span>
            )}
          </label>
          <label className="field inline">
            <span><Icon name="clock" size={15} /> Length</span>
            <select className="select" value={draft.minutes} onChange={(e) => setDraft((d) => ({ ...d, minutes: Number(e.target.value) }))}>
              {LENGTHS.map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
          <label className="field inline">
            <span><Icon name="layers" size={15} /> Level</span>
            <select className="select" value={draft.level} onChange={(e) => setDraft((d) => ({ ...d, level: e.target.value }))}>
              {levelOptions.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="toggle" title="Until it's published, only YogaGeek's admins see it">
            <input type="checkbox" checked={draft.published} onChange={(e) => setDraft((d) => ({ ...d, published: e.target.checked }))} />
            Published
          </label>
        </div>
        <div className="editor-summary">
          <span><strong>{filled.length}</strong> {filled.length === 1 ? "section" : "sections"}</span>
          <span><strong>{poseCount}</strong> {poseCount === 1 ? "pose" : "poses"}</span>
          <span><strong>{draft.minutes} min</strong> total</span>
        </div>
      </section>

      <PoseDragArea sections={draft.sections} onMovePose={(id, sectionId, target) => setDraft((d) => ({ ...d, sections: movePose(d.sections, id, sectionId, target) }))}>
      <div className="section-list">
        {draft.sections.map((section, index) => {
          const filledIndex = filled.indexOf(section);
          const share = filledIndex >= 0 && !isTimedSection(section) ? seconds[filledIndex] : undefined;
          return (
            <div key={section.id}>
              <SectionEditor
                section={section}
                roundSeconds={share ? Math.floor(share / (section.repetitions ?? 1)) : undefined}
                index={index}
                sectionCount={draft.sections.length}
                otherSections={draft.sections.filter((s) => s.id !== section.id).map(({ id, name }) => ({ id, name }))}
                onChange={updateSection}
                onMove={(direction) => moveSection(index, direction)}
                onDuplicate={() => setDraft((d) => ({ ...d, sections: [...d.sections.slice(0, index + 1), copySection(section), ...d.sections.slice(index + 1)] }))}
                onDelete={() => setDraft((d) => ({ ...d, sections: d.sections.filter((s) => s.id !== section.id) }))}
                onAddPoses={() => setPickingFor(section)}
                onMovePoses={(entries, toId) => movePoses(entries, section.id, toId)}
                onCopyPoses={(entries, toId) => addPoses(entries.map(copyPoseEntry), toId)}
              />
              {!section.poses.length ? (
                <p className="muted template-share">No poses yet. Sections without poses aren't saved.</p>
              ) : share !== undefined && (
                <p className="muted template-share">
                  {share ? `About ${formatSeconds(share)}, its share of the ${draft.minutes} min.` : `The timed sections take all ${draft.minutes} min, so this one has no time left. Make the template longer.`}
                </p>
              )}
            </div>
          );
        })}
      </div>
      </PoseDragArea>

      <button className="add-tile" onClick={() => setDraft((d) => ({ ...d, sections: [...d.sections, newSection(d.sections.length ? "New Section" : "Warm Up")] }))}>
        <Icon name="plus" />Add Section
      </button>
      <p className="fine-print">
        Sections without a time of their own share the {draft.minutes} minutes by their number of poses. Until a template is published, only YogaGeek's admins see it. The Templates page groups templates by goal, shortest first, and its length filter shows each length the templates come in.
      </p>

      {pickingFor && (
        <PosePickerDialog
          sectionName={pickingFor.name || "section"}
          place={{ sections: draft.sections, index: draft.sections.findIndex((s) => s.id === pickingFor.id) }}
          allowCustom={false}
          onClose={() => setPickingFor(null)}
          onAdd={(entries) => addPoses(entries, pickingFor.id)}
        />
      )}
      {confirmDelete && initial && (
        <ConfirmDialog
          title={`Delete “${initial.name}” for everyone?`}
          message="It comes off the Templates page in the app and on the website. Copies people saved to My Sequences stay theirs."
          confirmLabel="Delete"
          destructive
          busy={saving}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            // Off to the Templates page at once: the template leaves the list as soon as it's deleted, before the
            // server answers
            const deleting = deleteLibraryTemplate(user.uid, initial.id);
            dirtyRef.current = false;
            navigate("/templates", { replace: true });
            try {
              await deleting;
              toast.show(`Deleted “${initial.name}”`, "success");
            } catch {
              toast.show("Couldn't delete the template. Check your connection and try again.", "error");
            }
          }}
        />
      )}
      {watching && (
        <Suspense fallback={null}>
          <WatchFlow source={watching} posesById={posesById} onClose={() => setWatching(null)} />
        </Suspense>
      )}
      {blocker.state === "blocked" && (
        <ConfirmDialog
          title="Leave without saving?"
          message="Your changes to this template haven't been saved."
          confirmLabel="Leave"
          destructive
          onCancel={() => blocker.reset()}
          onConfirm={() => blocker.proceed()}
        />
      )}
    </div>
  );
}

/** A new template's id, from its name, that no other template has */
function newTemplateId(name: string, templates: SequenceTemplate[]) {
  const base = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join("-") || "template";
  const taken = new Set(templates.map((t) => t.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}
