import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { Modal } from "../../components/ui";
import { displayName, sequencePoseCount, type PoseEntry } from "../../lib/models";
import { copyPoseEntry } from "../../lib/sequenceOps";

/** Adds the poses of one of the user's templates to a section: all of them, or one of its sections */
export function TemplatePickerDialog({ sectionName, currentId, onAdd, onClose }: {
  sectionName: string;
  /** The sequence being edited, which isn't offered even if it's a template */
  currentId: string;
  onAdd: (poses: PoseEntry[], templateName: string) => void;
  onClose: () => void;
}) {
  const { sequences, posesById } = useData();
  const templates = sequences.filter((s) => s.isTemplate && s.id !== currentId && sequencePoseCount(s) > 0);

  const add = (poses: PoseEntry[], templateName: string) => {
    onAdd(poses.map(copyPoseEntry), templateName);
    onClose();
  };
  const preview = (poses: PoseEntry[]) => {
    const names = poses.map((entry) => displayName(entry, posesById.get(entry.poseId)));
    return names.slice(0, 4).join(", ") + (names.length > 4 ? ` and ${names.length - 4} more` : "");
  };

  return (
    <Modal title={`Add a template to ${sectionName}`} onClose={onClose}>
      {templates.length === 0 ? (
        <p className="muted">
          You don't have any templates yet. In a section, tap “Select”, pick some poses and choose “Save as template”.
          You can also save a whole sequence as a template from its ⋯ menu.
        </p>
      ) : (
        <div className="template-options">
          {templates.map((template) => {
            const filled = template.sections.filter((s) => s.poses.length);
            const poses = filled.flatMap((s) => s.poses);
            const name = template.name || "Untitled Template";
            return (
              <div key={template.id} className="template-option">
                <button className="pick-item" onClick={() => add(poses, name)}>
                  <div>
                    <strong>{name}</strong>
                    <span className="muted">{poses.length} {poses.length === 1 ? "pose" : "poses"}: {preview(poses)}</span>
                  </div>
                  <Icon name="plus" />
                </button>
                {/* A template with several sections can give just one of them */}
                {filled.length > 1 && filled.map((section) => (
                  <button key={section.id} className="pick-item template-section" onClick={() => add(section.poses, `${name}: ${section.name}`)}>
                    <div>
                      <span>Only “{section.name || "Untitled section"}”</span>
                      <span className="muted">{section.poses.length} {section.poses.length === 1 ? "pose" : "poses"}: {preview(section.poses)}</span>
                    </div>
                    <Icon name="plus" />
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
