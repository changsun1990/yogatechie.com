import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { shareSequence } from "../../data/api";
import { useAuth, useUser } from "../../data/auth";
import { useData } from "../../data/store";
import { SequenceMeta } from "../../components/cards";
import { Modal, Spinner, useToast } from "../../components/ui";
import { track } from "../../lib/analytics";
import type { Sequence } from "../../lib/models";

/** Publishes a copy of a sequence to the community, with an optional note for others */
export function ShareSequenceDialog({ sequence, onClose }: { sequence: Sequence; onClose: () => void }) {
  const user = useUser();
  const { displayName } = useAuth();
  const { profile } = useData();
  const toast = useToast();
  const navigate = useNavigate();
  const [description, setDescription] = useState(sequence.description);
  const [busy, setBusy] = useState(false);
  const empty = !sequence.sections.some((s) => s.poses.length);

  async function share() {
    setBusy(true);
    try {
      const id = await shareSequence(user.uid, displayName || profile?.displayName || "Yoga Practitioner", sequence, description);
      track("share_sequence");
      toast.show("Shared with the community", "success");
      onClose();
      navigate(`/community/sequences/${id}`);
    } catch {
      toast.show("Couldn't share the sequence. Check your connection and try again.", "error");
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Share to Community"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={share} disabled={busy || empty}>{busy && <Spinner small />}Share</button>
        </>
      }
    >
      <div className="share-preview">
        <strong>{sequence.name || "Untitled sequence"}</strong>
        <SequenceMeta sequence={sequence} />
      </div>
      <label className="field">
        <span>Tell others about it <span className="muted">(optional)</span></span>
        <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Who it's for, what it focuses on, how it feels…" maxLength={1000} />
      </label>
      {empty
        ? <p className="field-hint error">Add some poses before sharing.</p>
        : <p className="field-hint">Everyone in the YogaGeek community will be able to see, practice, and save a copy. Changes you make later won't change the shared copy.</p>}
    </Modal>
  );
}
