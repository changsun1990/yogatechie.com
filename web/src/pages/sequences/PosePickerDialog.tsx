import { useMemo, useState } from "react";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { useSearchLog } from "../../components/analytics";
import { DifficultyBadge, PoseImage } from "../../components/PoseImage";
import { Modal } from "../../components/ui";
import { searchAll } from "../../lib/poseFinder";
import { POSE_CATEGORIES, newId, newPoseEntry, type Pose, type PoseEntry } from "../../lib/models";
import { addedPoseEntry } from "../../lib/sides";

/** Adds library poses, or a pose of the user's own, to a section; stays open so several can be added */
export function PosePickerDialog({ sectionName, onAdd, onClose, allowCustom = true }: {
  sectionName: string;
  onAdd: (entries: PoseEntry[]) => void;
  onClose: () => void;
  /** Off for YogaGeek's templates, which use only library poses */
  allowCustom?: boolean;
}) {
  const { poses } = useData();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [added, setAdded] = useState<string[]>([]);

  // Every match is listed, by name first, then for what the search asks for ("core", "warm-up"); images load only as
  // rows scroll into view
  const { byName, found, meaning, foundFirst } = useMemo(
    () => searchAll(search, category ? poses.filter((p) => p.categories.includes(category)) : poses),
    [poses, search, category],
  );
  useSearchLog(search, byName.length + found.length, meaning, "add_pose");
  const [firstList, secondList] = foundFirst ? [found, byName] : [byName, found];

  const add = (entry: PoseEntry, label: string) => {
    onAdd([entry]);
    setAdded((current) => [...current, label]);
  };

  const customName = allowCustom ? search.trim() : "";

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
        {found.length > 0 && foundFirst && <p className="picker-divider">Poses for {meaning.join(" · ")}</p>}
        {firstList.map((pose) => <PickerRow key={pose.id} pose={pose} onAdd={() => add(addedPoseEntry(pose), pose.nameEnglish)} />)}
        {secondList.length > 0 && firstList.length > 0 && (
          <p className="picker-divider">{foundFirst ? "By name" : `More for ${meaning.join(" · ")}`}</p>
        )}
        {secondList.map((pose) => <PickerRow key={pose.id} pose={pose} onAdd={() => add(addedPoseEntry(pose), pose.nameEnglish)} />)}
        {firstList.length === 0 && secondList.length === 0 && <p className="muted center pad">No poses match.{allowCustom && " You can add it as your own pose above."}</p>}
      </div>
    </Modal>
  );
}

function PickerRow({ pose, onAdd }: { pose: Pose; onAdd: () => void }) {
  return (
    <div className="picker-row">
      <PoseImage pose={pose} className="thumb" />
      <div className="picker-row-text">
        <strong>{pose.nameEnglish}</strong>
        <span className="sanskrit">{pose.nameSanskrit}</span>
      </div>
      <DifficultyBadge difficulty={pose.difficulty} />
      <button className="icon-btn add" aria-label={`Add ${pose.nameEnglish}`} onClick={onAdd}>
        <Icon name="plus" />
      </button>
    </div>
  );
}
