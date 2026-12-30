import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useBlocker, useLocation, useNavigate } from "react-router-dom";
import { saveSequence } from "../../data/api";
import { useUser } from "../../data/auth";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import { PremiumLocked, usePremium } from "../../components/premium";
import { ConfirmDialog, Modal, PageLoading, useToast } from "../../components/ui";
import { track } from "../../lib/analytics";
import { searchPoses } from "../../lib/poseSearch";
import { DEFAULT_GROUP, POSE_CATEGORIES, displayName, newId, newPoseEntry, newSection, type Pose, type PoseEntry, type Section } from "../../lib/models";
import { addedPoseEntry } from "../../lib/sides";
import { PosePickerDialog } from "./PosePickerDialog";

// Guided creation, as in the iPhone app's GuidedSequenceBuilderView: choose a focus (a category, or the peak poses
// to build toward) and a class length, then fill seven sections from suggestions. It saves at any point, with
// empty sections kept to fill in later.

type Step = "start" | "focus" | "length" | "build";
const STEPS: Step[] = ["start", "focus", "length", "build"];
type StartingPoint = "category" | "peak";

const SECTION_NAMES = ["Integration", "Sun A", "Sun B", "Core", "Standing and Balance", "Hip and Spine", "Surrender"];

/** The categories each section's suggestions come from */
const SECTION_CATEGORIES = [
  ["Seated", "Restorative", "Prone"],
  ["Standing", "Forward Bend"],
  ["Standing", "Backbend"],
  ["Core", "Prone"],
  ["Standing", "Balance", "Arm Balance"],
  ["Hip Opener", "Twist", "Inversion", "Bind"],
  ["Restorative", "Seated", "Forward Bend"],
];

/** Where a pose goes when building around a category, by the pose's category */
const CATEGORY_SECTION: Record<string, number> = {
  Seated: 0, "Forward Bend": 1, Backbend: 2, Chest: 2, Core: 3, Prone: 3, Standing: 4, Balance: 4,
  "Arm Balance": 4, "Hip Opener": 5, Twist: 5, Inversion: 5, Bind: 5, Restorative: 6,
};

const CLASS_LENGTHS = [
  { minutes: 15, feel: "A quick reset" },
  { minutes: 30, feel: "A short practice" },
  { minutes: 45, feel: "An express class" },
  { minutes: 60, feel: "A full class" },
  { minutes: 75, feel: "A long, unhurried class" },
];

const hasPhoto = (pose: Pose) => /^https?:\/\//.test(pose.imageURL);

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function GuidedBuilderPage() {
  const { posesLoaded } = useData();
  const { isPremium, billingLoaded } = usePremium();
  if (!billingLoaded || !posesLoaded) return <PageLoading />;
  if (!isPremium) {
    return <div className="page"><PremiumLocked title="Build your own sequences" message="Design, organize and practice your own sequences with YogaGeek Premium." /></div>;
  }
  return <GuidedBuilder />;
}

function GuidedBuilder() {
  const user = useUser();
  const { poses, posesById } = useData();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const group = (location.state as { group?: string } | null)?.group ?? DEFAULT_GROUP;

  const [step, setStep] = useState<Step>("start");
  const [start, setStart] = useState<StartingPoint>();
  const [category, setCategory] = useState<string>();
  const [peakIds, setPeakIds] = useState<string[]>([]);
  const [minutes, setMinutes] = useState<number>();
  const [choosingPeakSection, setChoosingPeakSection] = useState(false);
  const [peakSection, setPeakSection] = useState<number>();
  const [sections, setSections] = useState<Section[]>([]);
  const [current, setCurrent] = useState(0);
  const [name, setName] = useState("");
  /** The name filled in for them, replaced if they change their choices before naming it themselves */
  const [lastSuggestedName, setLastSuggestedName] = useState<string>();
  const [browsing, setBrowsing] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Read by the leave-page guard, which must see a save before the next render does */
  const unsaved = useRef(false);
  unsaved.current = step === "build" && !saving;

  const withPhotos = useMemo(() => poses.filter(hasPhoto), [poses]);
  const advanced = useMemo(() => poses.filter((p) => p.difficulty === "Advanced"), [poses]);

  /** A photo for each category: a beginner pose from it if one has a photo, and one no other category shows */
  const covers = useMemo(() => {
    const used = new Set<string>();
    return new Map(POSE_CATEGORIES.map((c) => {
      const inCategory = withPhotos.filter((p) => p.categories.includes(c));
      const unused = inCategory.filter((p) => !used.has(p.id));
      const cover = unused.find((p) => p.difficulty === "Beginner") ?? unused[0] ?? inCategory[0];
      if (cover) used.add(cover.id);
      return [c as string, cover];
    }));
  }, [withPhotos]);

  /** A pose people build up to, on the "By Peak Pose" card */
  const peakCover = useMemo(() => {
    const candidates = withPhotos.filter((p) => p.difficulty === "Advanced");
    for (const term of ["crow", "wheel", "headstand", "dancer"]) {
      const found = searchPoses(term, candidates)[0];
      if (found) return found;
    }
    return candidates[0];
  }, [withPhotos]);

  // Fresh suggestions for each section, drawn from its categories and the chosen focus
  const focus = start === "category" ? category : undefined;
  const suggestions = useMemo(() => {
    if (step !== "build") return [];
    const wanted = SECTION_CATEGORIES[current] ?? [];
    let pool = poses.filter((p) => p.categories.some((c) => wanted.includes(c) || c === focus));
    if (pool.length < 6) pool = poses;
    return shuffled(pool).slice(0, 10);
  }, [poses, current, focus, step]);

  /** A name to start from, as in "45-Minute Hip Opener Flow" */
  const suggestedName = (() => {
    const length = minutes ? `${minutes}-Minute ` : "";
    const peak = start === "peak" ? posesById.get(peakIds[0]) : undefined;
    if (peak) return `${length}Flow to ${peak.nameEnglish}`;
    if (focus) return `${length}${focus} Flow`;
    return `${length}Yoga Flow`;
  })();

  // Leaving before saving asks first, in the app and when closing the tab
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (step !== "build") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [step]);

  // The section being built stays in view among the tabs, as when Next section moves past the edge
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    tabs.current[current]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [current, step]);

  const stepIndex = STEPS.indexOf(step);
  const canContinue = step === "start" ? !!start : step === "focus" ? (start === "category" ? !!category : peakIds.length > 0) : !!minutes;

  function goOn() {
    if (step === "length") {
      if (start === "peak") setChoosingPeakSection(true);
      else startBuilding();
      return;
    }
    setStep(STEPS[stepIndex + 1]);
  }

  /** A peak pose as it's added, on both sides when it's one-sided */
  const peakEntry = (id: string) => {
    const pose = posesById.get(id);
    return pose ? addedPoseEntry(pose) : newPoseEntry(id);
  };

  function startBuilding(peakIndex?: number) {
    setPeakSection(peakIndex);
    setSections(SECTION_NAMES.map((sectionName, index) =>
      newSection(sectionName, start === "peak" && index === peakIndex ? peakIds.map(peakEntry) : [])));
    setCurrent(0);
    if (!name || name === lastSuggestedName) {
      setName(suggestedName);
      setLastSuggestedName(suggestedName);
    }
    setChoosingPeakSection(false);
    setStep("build");
  }

  /** Adds to the section being built, or, building around a category, to the section the pose belongs in */
  function addPose(entry: PoseEntry) {
    const pose = posesById.get(entry.poseId);
    let target = current;
    if (focus && pose) {
      const placed = pose.categories.includes(focus) ? CATEGORY_SECTION[focus] : pose.categories.map((c) => CATEGORY_SECTION[c]).find((i) => i !== undefined);
      if (placed !== undefined) target = placed;
    }
    setSections((all) => all.map((s, i) => (i === target ? { ...s, poses: [...s.poses, entry] } : s)));
    if (target !== current) toast.show(`Added to ${SECTION_NAMES[target]}`, "success");
  }

  const updateCurrent = (update: (poses: PoseEntry[]) => PoseEntry[]) =>
    setSections((all) => all.map((s, i) => (i === current ? { ...s, poses: update(s.poses) } : s)));

  const move = (index: number, direction: -1 | 1) => updateCurrent((list) => {
    const next = [...list];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    return next;
  });

  /** Saves whatever is there so far; empty sections stay, to fill in later */
  async function save() {
    if (saving) return;
    setSaving(true);
    const now = new Date();
    const sequence = {
      id: newId(), name: name.trim() || suggestedName, description: "", sections, group,
      createdAt: now, updatedAt: now, targetDuration: (minutes ?? 0) * 60, isTemplate: false,
    };
    try {
      unsaved.current = false;
      await saveSequence(user.uid, sequence, true);
      track("create_sequence", { guided: true });
      toast.show("Sequence saved", "success");
      navigate(`/sequences/${sequence.id}`, { replace: true });
    } catch {
      toast.show("Couldn't save. Check your connection and try again.", "error");
      setSaving(false);
    }
  }

  const titles: Record<Step, string> = {
    start: "Start with",
    focus: start === "peak" ? "Select peak poses" : "Select a category",
    length: "Class length",
    build: "Build sections",
  };
  const section = sections[current];

  return (
    <div className="page guided-page">
      <div className="guided-topbar">
        <Link className="back-link" to="/sequences"><Icon name="chevronLeft" size={18} />My Sequences</Link>
        {step === "build" && <button className="btn btn-primary" onClick={save} disabled={saving}>Save</button>}
      </div>
      <div className="guided-progress" aria-hidden="true">
        {STEPS.map((s, i) => <span key={s} className={i <= stepIndex ? "done" : ""} />)}
      </div>
      <h1 className="guided-title">{titles[step]}</h1>

      {step === "start" && (
        <>
          <p className="guided-lead">How would you like to begin building your sequence?</p>
          <div className="guided-starts">
            <StartingPointCard
              title="By Category"
              description="Pick a focus like hips, balance or backbends, and get suggestions for every section"
              selected={start === "category"}
              onSelect={() => setStart("category")}
              art={<PoseFan poses={["Standing", "Hip Opener", "Backbend"].map((c) => covers.get(c))} />}
            />
            <StartingPointCard
              title="By Peak Pose"
              description="Choose the pose you're building toward, and work up to it section by section"
              selected={start === "peak"}
              onSelect={() => setStart("peak")}
              art={<PeakPoseArt pose={peakCover} />}
            />
          </div>
        </>
      )}

      {step === "focus" && start === "category" && (
        <>
          <p className="guided-lead muted">Select a category to focus on</p>
          <div className="guided-categories">
            {POSE_CATEGORIES.map((c) => (
              <button key={c} className={`guided-category ${category === c ? "selected" : ""}`} onClick={() => setCategory(c)} aria-pressed={category === c}>
                <PoseImage pose={covers.get(c)} alt="" />
                <span><strong>{c}</strong><small>{poses.filter((p) => p.categories.includes(c)).length} poses</small></span>
                {category === c && <SelectedBadge />}
              </button>
            ))}
          </div>
        </>
      )}

      {step === "focus" && start === "peak" && (
        <>
          <p className="guided-lead muted">Select one or more advanced poses for your peak</p>
          <div className="guided-peaks">
            {advanced.map((pose) => {
              const selected = peakIds.includes(pose.id);
              return (
                <button key={pose.id} className={`guided-peak ${selected ? "selected" : ""}`} aria-pressed={selected}
                  onClick={() => setPeakIds((ids) => (selected ? ids.filter((id) => id !== pose.id) : [...ids, pose.id]))}>
                  <PoseImage pose={pose} className="thumb" alt="" />
                  <span className="picker-row-text"><strong>{pose.nameEnglish}</strong><span className="sanskrit">{pose.nameSanskrit}</span></span>
                  <span className={`guided-check ${selected ? "on" : ""}`}>{selected && <Icon name="check" size={14} />}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {step === "length" && (
        <>
          <p className="guided-lead">How long will your class be?</p>
          <div className="guided-lengths">
            {CLASS_LENGTHS.map((length) => (
              <button key={length.minutes} className={`guided-length ${minutes === length.minutes ? "selected" : ""}`} onClick={() => setMinutes(length.minutes)} aria-pressed={minutes === length.minutes}>
                <ClockRing minutes={length.minutes} selected={minutes === length.minutes} />
                <span><strong>{length.minutes} min</strong><small>{length.feel}</small></span>
                {minutes === length.minutes && <SelectedBadge />}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Pinned to the bottom, like the app's, so it's in reach below a long list of poses */}
      {step !== "build" && (
        <div className="guided-footer">
          {step === "focus" && start === "peak" && peakIds.length > 0 && (
            <p className="guided-count muted">{peakIds.length} {peakIds.length === 1 ? "pose" : "poses"} selected</p>
          )}
          <div className="guided-nav">
            {step !== "start" && <button className="btn btn-secondary btn-lg" onClick={() => setStep(STEPS[stepIndex - 1])}><Icon name="chevronLeft" size={18} />Back</button>}
            <button className="btn btn-primary btn-lg" onClick={goOn} disabled={!canContinue}>Continue</button>
          </div>
        </div>
      )}

      {step === "build" && section && (
        <div className="guided-build">
          <label className="guided-name card">
            <span>Sequence name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name your sequence" />
          </label>

          <div className="guided-tabs" role="tablist" aria-label="Sections">
            {sections.map((s, i) => (
              <button key={s.id} ref={(el) => { tabs.current[i] = el; }} role="tab" aria-selected={i === current} className={i === current ? "active" : ""} onClick={() => setCurrent(i)}>
                <strong>{s.name}</strong>
                <small>{s.poses.length} {s.poses.length === 1 ? "pose" : "poses"}</small>
              </button>
            ))}
          </div>

          {start === "peak" && peakSection === current && (
            <p className="guided-banner"><Icon name="sparkles" size={16} />Your peak poses have been added to {section.name}. You can adjust them anytime.</p>
          )}

          {section.poses.length === 0 ? (
            <div className="guided-empty">
              <div className="guided-empty-photos">
                {suggestions.filter(hasPhoto).slice(0, 3).map((pose) => <PoseImage key={pose.id} pose={pose} alt="" />)}
              </div>
              <h3>{section.name} is empty</h3>
              <p className="muted">Add a suggestion below or browse every pose. You can save anytime and finish it later.</p>
            </div>
          ) : (
            <div className="guided-pose-list">
              {section.poses.map((entry, index) => {
                const pose = posesById.get(entry.poseId);
                return (
                  <div key={entry.id} className="guided-pose-row card">
                    <span className="guided-moves">
                      <button className="icon-btn small" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up"><Icon name="chevronUp" size={16} /></button>
                      <button className="icon-btn small" onClick={() => move(index, 1)} disabled={index === section.poses.length - 1} aria-label="Move down"><Icon name="chevronDown" size={16} /></button>
                    </span>
                    <PoseImage pose={pose} className="thumb" alt="" />
                    <span className="picker-row-text">
                      <strong>{displayName(entry, pose)}</strong>
                      {pose && <span className="muted small">{pose.categories.join(", ")}</span>}
                    </span>
                    <button className="icon-btn" onClick={() => updateCurrent((list) => list.filter((p) => p.id !== entry.id))} aria-label={`Remove ${displayName(entry, pose)}`}>
                      <Icon name="trash" size={17} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <section className="guided-suggestions card">
            <div className="section-title-row">
              <h2>Suggested poses</h2>
              <button className="link-small" onClick={() => setBrowsing(true)}>Browse all</button>
            </div>
            <div className="guided-suggestion-row">
              {suggestions.slice(0, 6).map((pose) => (
                <div key={pose.id} className="guided-suggestion">
                  <PoseImage pose={pose} alt="" />
                  <strong>{pose.nameEnglish}</strong>
                  <button className="icon-btn add" onClick={() => addPose(addedPoseEntry(pose))} aria-label={`Add ${pose.nameEnglish}`}><Icon name="plus" /></button>
                </div>
              ))}
            </div>
          </section>

          <div className="guided-footer">
            <div className="guided-nav">
              {current > 0 && <button className="btn btn-secondary btn-lg" onClick={() => setCurrent(current - 1)}><Icon name="chevronLeft" size={18} />Previous</button>}
              {current < sections.length - 1
                ? <button className="btn btn-primary btn-lg" onClick={() => setCurrent(current + 1)}>Next section<Icon name="chevronRight" size={18} /></button>
                : <button className="btn btn-primary btn-lg" onClick={save} disabled={saving}>Save sequence</button>}
            </div>
          </div>
        </div>
      )}

      {choosingPeakSection && (
        <Modal title="Place peak poses in" onClose={() => setChoosingPeakSection(false)}>
          <div className="pick-list">
            {SECTION_NAMES.map((sectionName, index) => (
              <button key={sectionName} className="pick-item" onClick={() => startBuilding(index)}>
                <strong>{sectionName}</strong>
                <Icon name="chevronRight" />
              </button>
            ))}
          </div>
        </Modal>
      )}
      {browsing && section && <PosePickerDialog sectionName={section.name} onClose={() => setBrowsing(false)} onAdd={(entries) => entries.forEach(addPose)} />}
      {blocker.state === "blocked" && (
        <ConfirmDialog
          title="Leave without saving?"
          message="This sequence hasn't been saved yet."
          confirmLabel="Leave"
          destructive
          onCancel={() => blocker.reset()}
          onConfirm={() => blocker.proceed()}
        />
      )}
    </div>
  );
}

function StartingPointCard({ title, description, selected, onSelect, art }: { title: string; description: string; selected: boolean; onSelect: () => void; art: ReactNode }) {
  return (
    <button className={`guided-start ${selected ? "selected" : ""}`} onClick={onSelect} aria-pressed={selected}>
      <span className="guided-start-copy">
        <strong>{title}{selected && <SelectedBadge />}</strong>
        <span className="muted">{description}</span>
      </span>
      <span className="guided-start-art" aria-hidden="true">{art}</span>
    </button>
  );
}

/** Three pose photos fanned like a hand of cards, for choosing by category */
function PoseFan({ poses }: { poses: (Pose | undefined)[] }) {
  return (
    <span className="pose-fan">
      {poses.map((pose, i) => <PoseImage key={i} pose={pose} alt="" className={`fan-${i}`} />)}
    </span>
  );
}

/** A peak pose inside rings, like a summit to work toward */
function PeakPoseArt({ pose }: { pose?: Pose }) {
  return (
    <span className="peak-art">
      <span className="peak-ring r0" /><span className="peak-ring r1" /><span className="peak-ring r2" />
      <PoseImage pose={pose} alt="" className="peak-photo" />
      <span className="peak-tag">PEAK</span>
    </span>
  );
}

/** The check on a chosen card */
function SelectedBadge() {
  return <span className="selected-badge"><Icon name="check" size={13} /></span>;
}

/** The class length on a clock face: a quarter of the ring for 15 minutes, all of it for an hour, and a second lap beyond that */
function ClockRing({ minutes, selected }: { minutes: number; selected: boolean }) {
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const hours = minutes / 60;
  const lap = (fraction: number) => `${fraction * circumference} ${circumference}`;
  return (
    <svg className={`clock-ring ${selected ? "selected" : ""}`} viewBox="0 0 42 42" width="42" height="42" aria-hidden="true">
      <circle cx="21" cy="21" r={radius} className="clock-track" />
      <circle cx="21" cy="21" r={radius} className="clock-lap" strokeDasharray={lap(Math.min(hours, 1))} transform="rotate(-90 21 21)" />
      {hours > 1 && <circle cx="21" cy="21" r={radius} className="clock-lap second" strokeDasharray={lap(hours - 1)} transform="rotate(-90 21 21)" />}
    </svg>
  );
}
