// Copying sequences the way the app's SequenceViewModel does: copies get fresh IDs throughout
import { newId, newSection, newSequence, type PoseEntry, type Section, type Sequence } from "./models";

export const copyPoseEntry = (pose: PoseEntry): PoseEntry => ({ ...pose, id: newId(), customCues: [...pose.customCues] });

export function copySection(section: Section): Section {
  return {
    ...section,
    id: newId(),
    poses: section.poses.map(copyPoseEntry),
  };
}

function copyOf(sequence: Sequence, changes: Partial<Sequence>): Sequence {
  const now = new Date();
  return {
    ...sequence,
    id: newId(),
    sections: sequence.sections.map(copySection),
    createdAt: now,
    updatedAt: now,
    isTemplate: false,
    ...changes,
  };
}

export const duplicateSequence = (sequence: Sequence) => copyOf(sequence, { name: `${sequence.name} (Copy)` });

export const templateFrom = (sequence: Sequence) => copyOf(sequence, { isTemplate: true });

/** A new sequence started from a template, named by the user */
export const sequenceFromTemplate = (template: Sequence, group: string) => copyOf(template, { name: "", group });

/** A template of just some poses, which any section can add later */
export function templateFromPoses(name: string, sectionName: string, poses: PoseEntry[], group: string): Sequence {
  return { ...newSequence(group), name, isTemplate: true, sections: [newSection(sectionName, poses.map(copyPoseEntry))] };
}

/** A community sequence saved into the user's own sequences */
export const sequenceFromShared = (sequence: Sequence, group: string) => copyOf(sequence, { group });
