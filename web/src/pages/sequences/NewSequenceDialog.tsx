import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useData } from "../../data/store";
import { Icon, type IconName } from "../../components/Icon";
import { Modal } from "../../components/ui";
import { SequenceMeta } from "../../components/cards";
import { DEFAULT_GROUP, newSequence, type Sequence } from "../../lib/models";
import { duplicateSequence, sequenceFromTemplate } from "../../lib/sequenceOps";

type Step = "options" | "template" | "copy";

/** How to start a new sequence: from scratch, from a template, or as a copy, like the app's New Sequence sheet */
export function NewSequenceDialog({ group = DEFAULT_GROUP, onClose }: { group?: string; onClose: () => void }) {
  const { sequences } = useData();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("options");
  const templates = sequences.filter((s) => s.isTemplate);
  const regular = sequences.filter((s) => !s.isTemplate);

  const open = (draft: Sequence) => {
    onClose();
    navigate("/sequences/new", { state: { draft } });
  };

  if (step !== "options") {
    const list = step === "template" ? templates : regular;
    return (
      <Modal title={step === "template" ? "Start from a template" : "Copy a sequence"} onClose={onClose}>
        <button className="back-link" onClick={() => setStep("options")}><Icon name="chevronLeft" size={18} />All options</button>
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
      </Modal>
    );
  }

  const options: { icon: IconName; title: string; detail: string; onSelect: () => void; disabled?: boolean }[] = [
    {
      icon: "wand", title: "Guided creation", detail: "Let YogaGeek guide you step by step, by category or peak pose",
      onSelect: () => { onClose(); navigate("/sequences/guided", { state: { group } }); },
    },
    { icon: "pencil", title: "Build from scratch", detail: "Create your own sections and add poses", onSelect: () => open(newSequence(group)) },
    { icon: "copy", title: "Copy an existing sequence", detail: regular.length ? "Start with everything from one of your sequences" : "You don't have any sequences yet", onSelect: () => setStep("copy"), disabled: !regular.length },
    { icon: "template", title: "From a template", detail: templates.length ? "Start from one of your saved templates" : "Save a sequence as a template in My Sequences to start new ones from it", onSelect: () => setStep("template"), disabled: !templates.length },
  ];

  return (
    <Modal title="New sequence" onClose={onClose}>
      <p className="muted modal-lead">How would you like to create your sequence?</p>
      <div className="option-list">
        {options.map((option) => (
          <button key={option.title} className="option-card" onClick={option.onSelect} disabled={option.disabled}>
            <span className="option-icon"><Icon name={option.icon} /></span>
            <span>
              <strong>{option.title}{option.disabled && <span className="soon-badge">None yet</span>}</strong>
              <span className="muted">{option.detail}</span>
            </span>
            <Icon name="chevronRight" className="muted" />
          </button>
        ))}
      </div>
    </Modal>
  );
}
