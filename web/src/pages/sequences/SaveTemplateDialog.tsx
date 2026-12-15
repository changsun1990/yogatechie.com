import { useState, type FormEvent } from "react";
import { saveSequence } from "../../data/api";
import { useUser } from "../../data/auth";
import { Modal, Spinner, useToast } from "../../components/ui";
import { track } from "../../lib/analytics";
import type { PoseEntry } from "../../lib/models";
import { templateFromPoses } from "../../lib/sequenceOps";

/** Saves the poses picked in a section as a template, which any section can add later */
export function SaveTemplateDialog({ poses, sectionName, group, onClose }: { poses: PoseEntry[]; sectionName: string; group: string; onClose: () => void }) {
  const user = useUser();
  const toast = useToast();
  const [name, setName] = useState(sectionName);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    const templateName = name.trim() || "Untitled Template";
    setBusy(true);
    try {
      await saveSequence(user.uid, templateFromPoses(templateName, sectionName || "Poses", poses, group), true);
      track("save_pose_template", { poses: poses.length });
      toast.show(`Saved “${templateName}” as a template`, "success");
      onClose();
    } catch {
      toast.show("Couldn't save the template. Check your connection and try again.", "error");
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Save as template"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="save-template" disabled={busy}>{busy && <Spinner small />}Save Template</button>
        </>
      }
    >
      <form id="save-template" onSubmit={save}>
        <label className="field">
          <span>Template name</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sun Salutation A" />
        </label>
        <p className="muted field-hint">
          {poses.length} {poses.length === 1 ? "pose" : "poses"}, with their durations, breath and cues. You'll find it under Templates in
          My Sequences, and any section can add it with “Add Template”.
        </p>
      </form>
    </Modal>
  );
}
