import { useMemo, useState } from "react";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { useSearchLog } from "../../components/analytics";
import { DifficultyBadge, PoseImage, PopularFlame } from "../../components/PoseImage";
import { Modal } from "../../components/ui";
import { searchAll } from "../../lib/poseFinder";
import { suggestPoses, type Place } from "../../lib/poseSuggestions";
import { POSE_CATEGORIES, newId, newPoseEntry, type Pose, type PoseEntry } from "../../lib/models";
import { addedPoseEntry } from "../../lib/sides";

/**
 * Adds library poses, or a pose of the user's own, to a section; stays open so several can be added. Before a search,
 * the poses suggested for the section come first, changing with each pose added
 */
export function PosePickerDialog({ sectionName, place, onAdd, onClose, allowCustom = true }: {
  sectionName: string;
  /** Where the poses go, as the sequence is now, for suggesting poses */
  place?: Place;
  onAdd: (entries: PoseEntry[]) => void;
  onClose: () => void;
  /** Off for YogaGeek's templates, which use only library poses */
  allowCustom?: boolean;
}) {
  const { poses, posesById, poseUse } = useData();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [added, setAdded] = useState<string[]>([]);

  const shown = useMemo(() => (category ? poses.filter((p) => p.categories.includes(category)) : poses), [poses, category]);
  // Every match is listed, by name first, then for what the search asks for ("core", "warm-up"); images load only as
  // rows scroll into view
  const { byName, found, meaning, foundFirst } = useMemo(() => searchAll(search, shown), [shown, search]);
  const suggestions = useMemo(
    () => (place && !search.trim() ? suggestPoses(place, shown, posesById, poseUse) : []),
    [place, search, shown, posesById, poseUse],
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
        {suggestions.length > 0 && (
          <>
            <p className="picker-divider suggested"><Icon name="sparkles" size={14} />Suggested for {sectionName}</p>
            {suggestions.map((pose) => (
              <PickerRow key={`suggested-${pose.id}`} pose={pose} popular={poseUse.hot.has(pose.id) ? poseUse.templates.get(pose.id) : undefined}
                onAdd={() => add(addedPoseEntry(pose), pose.nameEnglish)} />
            ))}
            <p className="picker-divider">All poses</p>
          </>
        )}
        {found.length > 0 && foundFirst && <p className="picker-divider">Poses for {meaning.join(" · ")}</p>}
        {firstList.map((pose) => <PickerRow key={pose.id} pose={pose} popular={poseUse.hot.has(pose.id) ? poseUse.templates.get(pose.id) : undefined} onAdd={() => add(addedPoseEntry(pose), pose.nameEnglish)} />)}
        {secondList.length > 0 && firstList.length > 0 && (
          <p className="picker-divider">{foundFirst ? "By name" : `More for ${meaning.join(" · ")}`}</p>
        )}
        {secondList.map((pose) => <PickerRow key={pose.id} pose={pose} popular={poseUse.hot.has(pose.id) ? poseUse.templates.get(pose.id) : undefined} onAdd={() => add(addedPoseEntry(pose), pose.nameEnglish)} />)}
        {firstList.length === 0 && secondList.length === 0 && <p className="muted center pad">No poses match.{allowCustom && " You can add it as your own pose above."}</p>}
      </div>
    </Modal>
  );
}

/** A pose to add */
function PickerRow({ pose, popular, onAdd }: {
  pose: Pose;
  /** The templates using it, when it's one of the most used */
  popular?: number;
  onAdd: () => void;
}) {
  return (
    <div className="picker-row">
      <PoseImage pose={pose} className="thumb" />
      <div className="picker-row-text">
        <strong><span>{pose.nameEnglish}</span>{popular !== undefined && <PopularFlame templates={popular} />}</strong>
        <span className="sanskrit">{pose.nameSanskrit}</span>
      </div>
      <DifficultyBadge difficulty={pose.difficulty} />
      <button className="icon-btn add" aria-label={`Add ${pose.nameEnglish}`} onClick={onAdd}>
        <Icon name="plus" />
      </button>
    </div>
  );
}
