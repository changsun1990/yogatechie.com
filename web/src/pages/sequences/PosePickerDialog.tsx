import { useMemo, useState } from "react";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { DifficultyBadge, PoseImage } from "../../components/PoseImage";
import { Modal } from "../../components/ui";
import { searchPoses } from "../../lib/poseSearch";
import { POSE_CATEGORIES, newId, newPoseEntry, type PoseEntry } from "../../lib/models";

/** Adds library poses, or a pose of the user's own, to a section; stays open so several can be added */
export function PosePickerDialog({ sectionName, onAdd, onClose }: { sectionName: string; onAdd: (entries: PoseEntry[]) => void; onClose: () => void }) {
  const { poses } = useData();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [added, setAdded] = useState<string[]>([]);

  // Every match is listed; images load only as rows scroll into view
  const results = useMemo(
    () => searchPoses(search, category ? poses.filter((p) => p.categories.includes(category)) : poses),
    [poses, search, category],
  );

  const add = (entry: PoseEntry, label: string) => {
    onAdd([entry]);
    setAdded((current) => [...current, label]);
  };

  const customName = search.trim();

  return (
    <Modal
      title={`Add poses to ${sectionName}`}
      onClose={onClose}
      wide
      footer={
        <>
          <span className="muted picker-count">{added.length ? `Added ${added.length}: ${added.slice(-3).join(", ")}${added.length > 3 ? "…" : ""}` : "Tap + to add a pose"}</span>
          <button className="btn btn-primary" onClick={onClose}>Done</button>
        </>
      }
    >
      <div className="toolbar compact sticky">
        <label className="search-field">
          <Icon name="search" size={18} />
          <input autoFocus type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search poses" aria-label="Search poses" />
        </label>
        <select className="select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {POSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {customName && (
        <button className="pick-item dashed" onClick={() => add(newPoseEntry(`custom-${newId()}`, customName), customName)}>
          <div>
            <strong>Add “{customName}” as your own pose</strong>
            <span className="muted">For a pose that isn't in the library</span>
          </div>
          <Icon name="plus" />
        </button>
      )}

      <div className="picker-list">
        {results.map((pose) => (
          <div key={pose.id} className="picker-row">
            <PoseImage pose={pose} className="thumb" />
            <div className="picker-row-text">
              <strong>{pose.nameEnglish}</strong>
              <span className="sanskrit">{pose.nameSanskrit}</span>
            </div>
            <DifficultyBadge difficulty={pose.difficulty} />
            <button className="icon-btn add" aria-label={`Add ${pose.nameEnglish}`} onClick={() => add(newPoseEntry(pose.id), pose.nameEnglish)}>
              <Icon name="plus" />
            </button>
          </div>
        ))}
        {results.length === 0 && <p className="muted center pad">No poses match. You can add it as your own pose above.</p>}
      </div>
    </Modal>
  );
}
