import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import { Modal } from "../../components/ui";
import { SequenceMeta } from "../../components/cards";
import { searchPoses } from "../../lib/poseSearch";
import { DEFAULT_GROUP, newSequence, templatePoseIds, type Pose, type Sequence } from "../../lib/models";
import { duplicateSequence, sequenceFromLibraryTemplate, sequenceFromTemplate } from "../../lib/sequenceOps";

type Step = "options" | "template" | "copy";

/** How to start a new sequence: from scratch, from a template, or as a copy, like the app's New Sequence sheet */
export function NewSequenceDialog({ group = DEFAULT_GROUP, onClose }: { group?: string; onClose: () => void }) {
  const { sequences, poses, templates: libraryTemplates } = useData();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("options");
  const templates = sequences.filter((s) => s.isTemplate);
  const regular = sequences.filter((s) => !s.isTemplate);
  const art = useArtPoses(poses, regular, templates);

  const open = (draft: Sequence) => {
    onClose();
    navigate("/sequences/new", { state: { draft } });
  };

  if (step !== "options") {
    const list = step === "template" ? templates : regular;
    // Their own templates, then YogaGeek's by goal, as in the app
    const goals = step === "template" ? [...new Set(libraryTemplates.map((t) => t.goal))] : [];
    return (
      <Modal title={step === "template" ? "Start from a template" : "Copy a sequence"} onClose={onClose}>
        <button className="back-link" onClick={() => setStep("options")}><Icon name="chevronLeft" size={18} />All options</button>
        {step === "template" && list.length > 0 && goals.length > 0 && <h3 className="pick-heading">Your templates</h3>}
        <div className="pick-list">
          {list.map((sequence) => (
            <button key={sequence.id} className="pick-item" onClick={() => open(step === "template" ? sequenceFromTemplate(sequence, group) : { ...duplicateSequence(sequence), group })}>
              <div>
                <strong>{sequence.name || "Untitled"}</strong>
                <SequenceMeta sequence={sequence} />
              </div>
              <Icon name="chevronRight" />
            </button>
          ))}
        </div>
        {goals.map((goal) => (
          <div key={goal}>
            <h3 className="pick-heading">{goal}</h3>
            <div className="pick-list">
              {libraryTemplates.filter((t) => t.goal === goal).map((template) => (
                <button key={template.id} className="pick-item" onClick={() => open(sequenceFromLibraryTemplate(template, group))}>
                  <div>
                    <strong>{template.name}</strong>
                    <span className="muted">{template.minutes} min · {templatePoseIds(template).length} poses · {template.level}</span>
                  </div>
                  <Icon name="chevronRight" />
                </button>
              ))}
            </div>
          </div>
        ))}
      </Modal>
    );
  }

  const options: { title: string; detail: string; art: ReactNode; onSelect: () => void; disabled?: boolean }[] = [
    {
      title: "Guided creation", detail: "Let YogaGeek guide you step by step, by category or peak pose", art: <GuidedPathArt poses={art.guided} />,
      onSelect: () => { onClose(); navigate("/sequences/guided", { state: { group } }); },
    },
    { title: "Build from scratch", detail: "Create your own sections and add poses", art: <BlankCanvasArt pose={art.scratch} />, onSelect: () => open(newSequence(group)) },
    {
      title: "Copy an existing sequence", detail: regular.length ? "Start with everything from one of your sequences" : "Save a sequence first, then start new ones from it",
      art: <StackedSequencesArt poses={art.copy} />, onSelect: () => setStep("copy"), disabled: !regular.length,
    },
    {
      title: "From a template",
      detail: templates.length ? "Start from one of your saved templates or one of YogaGeek's"
        : libraryTemplates.length ? "Start from one of YogaGeek's ready-made sequences"
        : "Save a sequence as a template in My Sequences to start new ones from it",
      art: <TemplateArt poses={art.template} />, onSelect: () => setStep("template"), disabled: !templates.length && !libraryTemplates.length,
    },
  ];

  return (
    <Modal title="New sequence" onClose={onClose}>
      <p className="create-lead">How would you like to create your sequence?</p>
      <div className="create-options">
        {options.map((option) => (
          <button key={option.title} className="create-option" onClick={option.onSelect} disabled={option.disabled}>
            <span className="create-option-copy">
              <strong>{option.title}</strong>
              {option.disabled && <span className="soon-badge">None yet</span>}
              <span className="muted">{option.detail}</span>
            </span>
            <span className="create-art" aria-hidden="true">{option.art}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

const hasPhoto = (pose: Pose) => /^https?:\/\//.test(pose.imageURL);

/** Photos for the cards' artwork, as in the app: library poses found by name, and their own sequences' and template's poses when they have some */
function useArtPoses(poses: Pose[], regular: Sequence[], templates: Sequence[]) {
  return useMemo(() => {
    const withPhotos = poses.filter(hasPhoto);
    const named = (names: string[]) => {
      const picked: Pose[] = [];
      for (const name of names) {
        const match = searchPoses(name, withPhotos).find((pose) => !picked.includes(pose));
        if (match) picked.push(match);
      }
      return picked;
    };
    const byId = new Map(withPhotos.map((pose) => [pose.id, pose]));
    const posesIn = (list: Sequence[]) => list.flatMap((s) => s.sections.flatMap((section) => section.poses)).flatMap((entry) => byId.get(entry.poseId) ?? []);
    const ownCopy = posesIn(regular);
    const ownTemplate = posesIn(templates.slice(0, 1));
    return {
      guided: named(["mountain", "warrior ii", "crow"]),
      scratch: named(["tree"])[0],
      copy: ownCopy.length >= 8 ? ownCopy : [...ownCopy, ...named(["downward dog", "cobra", "child", "triangle", "pigeon", "bridge", "chair", "boat"])],
      template: ownTemplate.length >= 3 ? ownTemplate : [...ownTemplate, ...named(["cat", "low lunge", "seated forward"])],
    };
  }, [poses, regular, templates]);
}

// The path on the guided card, a curve rising from the bottom left to the top right of its 116 × 112 box
const PATH = [[6, 106], [66, 112], [44, 6], [112, 6]];
const pointOnPath = (t: number) => {
  const u = 1 - t;
  const weights = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [0, 1].map((axis) => weights.reduce((sum, w, i) => sum + w * PATH[i][axis], 0));
};

/** Three poses climbing a dotted path, one step at a time, for guided creation */
function GuidedPathArt({ poses }: { poses: Pose[] }) {
  return (
    <span className="path-art">
      <svg className="path-line" viewBox="0 0 116 112" width="116" height="112">
        <path d={`M${PATH[0]} C${PATH[1]} ${PATH[2]} ${PATH[3]}`} />
      </svg>
      {[0.16, 0.5, 0.84].map((t, i) => {
        const [x, y] = pointOnPath(t);
        return <span key={i} className={i === 2 ? "path-stop last" : "path-stop"} style={{ left: x, top: y }}><PoseImage pose={poses[i]} alt="" /></span>;
      })}
      <Icon name="sparkles" size={18} className="path-sparkle" />
    </span>
  );
}

/** An empty dashed page with a plus, and a pose about to land on it, for building from scratch */
function BlankCanvasArt({ pose }: { pose?: Pose }) {
  return (
    <span className="canvas-art">
      <span className="canvas-page" />
      <span className="canvas-plus"><Icon name="plus" size={20} /></span>
      <PoseImage pose={pose} alt="" className="canvas-photo" />
    </span>
  );
}

/** Two of their sequences stacked like cards, for copying one */
function StackedSequencesArt({ poses }: { poses: Pose[] }) {
  return (
    <span className="stack-art">
      {[poses.slice(4, 8), poses.slice(0, 4)].map((cardPoses, i) => (
        <span key={i} className={`mini-sequence card-${i}`}>
          {[0, 1, 2, 3].map((j) => <PoseImage key={j} pose={cardPoses[j]} alt="" />)}
        </span>
      ))}
      <span className="stack-badge"><Icon name="copy" size={14} /></span>
    </span>
  );
}

/** A saved layout with a bookmark ribbon: a few poses, each with its lines of notes, for starting from a template */
function TemplateArt({ poses }: { poses: Pose[] }) {
  return (
    <span className="template-art">
      {[0, 1, 2].map((i) => (
        <span key={i} className="template-row">
          <PoseImage pose={poses[i]} alt="" />
          <span><i /><i /></span>
        </span>
      ))}
      <Icon name="bookmark" size={22} filled className="template-ribbon" />
    </span>
  );
}
