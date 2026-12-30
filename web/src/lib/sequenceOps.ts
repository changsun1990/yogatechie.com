// Copying sequences the way the app's SequenceViewModel does: copies get fresh IDs throughout
import { DEFAULT_GROUP, isTimedSection, newId, newSection, newSequence, type PoseEntry, type Section, type Sequence, type SequenceTemplate } from "./models";

export const copyPoseEntry = (pose: PoseEntry): PoseEntry => ({ ...pose, id: newId(), customCues: [...pose.customCues] });

export function copySection(section: Section): Section {
  return {
    ...section,
    id: newId(),
    poses: section.poses.map(copyPoseEntry),
  };
}

/**
 * A dragged pose moved to where another pose is, in its own section or another one, or to the end of a section
 * when there's no `target`. The same as the app's movePose
 */
export function movePose(sections: Section[], id: string, sectionId: string, target?: string): Section[] {
  const source = sections.find((s) => s.poses.some((p) => p.id === id));
  const destination = sections.find((s) => s.id === sectionId);
  if (!source || !destination) return sections;
  const from = source.poses.findIndex((p) => p.id === id);
  const found = target ? destination.poses.findIndex((p) => p.id === target) : -1;
  // In its own section it takes the other pose's place, which moves up or down one
  const to = found >= 0 ? found : source === destination ? destination.poses.length - 1 : destination.poses.length;
  if (source === destination && to === from) return sections;
  const entry = source.poses[from];
  const without = sections.map((s) => (s === source ? { ...s, poses: s.poses.filter((p) => p.id !== id) } : s));
  return without.map((s) => (s.id === sectionId ? { ...s, poses: [...s.poses.slice(0, to), entry, ...s.poses.slice(to)] } : s));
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

/** A new sequence of one of YogaGeek's templates, to practice as is or to save and make your own, as in the app */
export function sequenceFromLibraryTemplate(template: SequenceTemplate, group = DEFAULT_GROUP): Sequence {
  return {
    ...newSequence(group),
    name: template.name,
    description: template.description,
    targetDuration: template.sections.reduce((sum, s) => sum + s.seconds, 0),
    sections: template.sections.map((s) => {
      // A section without a time of its own practices for its share of the minutes, each round alike
      const sectionDuration = s.sectionDuration ?? (isTimedSection(s) || !s.seconds ? undefined : Math.floor(s.seconds / (s.repetitions ?? 1)));
      return {
        ...newSection(s.name, s.poses.map(copyPoseEntry)),
        ...(sectionDuration !== undefined ? { sectionDuration } : {}),
        ...(s.repetitions ? { repetitions: s.repetitions } : {}),
        ...(s.switchSides ? { switchSides: true } : {}),
      };
    }),
  };
}

/** A template of just some poses, which any section can add later; from a whole section, with its rounds and time */
export function templateFromPoses(name: string, sectionName: string, poses: PoseEntry[], group: string, from?: Section): Sequence {
  const section = newSection(sectionName, poses.map(copyPoseEntry));
  if (from?.sectionDuration !== undefined) section.sectionDuration = from.sectionDuration;
  if (from?.repetitions) section.repetitions = from.repetitions;
  if (from?.switchSides) section.switchSides = true;
  return { ...newSequence(group), name, isTemplate: true, sections: [section] };
}

/** A community sequence saved into the user's own sequences */
export const sequenceFromShared = (sequence: Sequence, group: string) => copyOf(sequence, { group });
