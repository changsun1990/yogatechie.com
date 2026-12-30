import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { saveSequence } from "../../data/api";
import { useUser } from "../../data/auth";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { Modal, Spinner, useToast } from "../../components/ui";
import { SequenceMeta } from "../../components/cards";
import { newSection, newSequence, type Pose, type Sequence } from "../../lib/models";
import { addedPoseEntry } from "../../lib/sides";

/** Adds a pose to a section of one of the user's sequences, or starts a new sequence with it */
export function AddToSequenceDialog({ pose, onClose }: { pose: Pose; onClose: () => void }) {
  const user = useUser();
  const { sequences } = useData();
  const toast = useToast();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<Sequence | null>(null);
  const [busy, setBusy] = useState(false);
  const regular = sequences.filter((s) => !s.isTemplate);

  async function addTo(sequence: Sequence, sectionId: string | null) {
    setBusy(true);
    const entry = addedPoseEntry(pose);
    const updated: Sequence = sectionId
      ? { ...sequence, sections: sequence.sections.map((s) => (s.id === sectionId ? { ...s, poses: [...s.poses, entry] } : s)) }
      : { ...sequence, sections: [...sequence.sections, newSection("New Section", [entry])] };
    try {
      await saveSequence(user.uid, { ...updated, updatedAt: new Date() }, false);
      const section = updated.sections.find((s) => s.id === sectionId) ?? updated.sections.at(-1)!;
      toast.show(`Added to ${section.name} in ${sequence.name || "your sequence"}`, "success");
      onClose();
    } catch {
      toast.show("Couldn't add the pose. Check your connection and try again.", "error");
      setBusy(false);
    }
  }

  function startNew() {
    const draft = newSequence();
    draft.sections[0].poses.push(addedPoseEntry(pose));
    onClose();
    navigate("/sequences/new", { state: { draft } });
  }

  return (
    <Modal title={chosen ? `Add to ${chosen.name || "sequence"}` : `Add ${pose.nameEnglish}`} onClose={onClose}>
      {busy ? (
        <div className="page-loading"><Spinner /></div>
      ) : chosen ? (
        <>
          <button className="back-link" onClick={() => setChosen(null)}><Icon name="chevronLeft" size={18} />All sequences</button>
          <p className="muted modal-lead">Choose a section</p>
          <div className="pick-list">
            {chosen.sections.map((section) => (
              <button key={section.id} className="pick-item" onClick={() => addTo(chosen, section.id)}>
                <div>
                  <strong>{section.name}</strong>
                  <span className="muted">{section.poses.length} {section.poses.length === 1 ? "pose" : "poses"}</span>
                </div>
                <Icon name="plus" />
              </button>
            ))}
            <button className="pick-item dashed" onClick={() => addTo(chosen, null)}>
              <strong>New section</strong>
              <Icon name="plus" />
            </button>
          </div>
        </>
      ) : (
        <div className="pick-list">
          <button className="pick-item dashed" onClick={startNew}>
            <div>
              <strong>New sequence</strong>
              <span className="muted">Start a sequence with this pose</span>
            </div>
            <Icon name="plus" />
          </button>
          {regular.map((sequence) => (
            <button key={sequence.id} className="pick-item" onClick={() => setChosen(sequence)}>
              <div>
                <strong>{sequence.name || "Untitled"}</strong>
                <SequenceMeta sequence={sequence} />
              </div>
              <Icon name="chevronRight" />
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}
