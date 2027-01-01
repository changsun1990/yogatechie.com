// Smart timing: shares a section's time between its poses, so practice moves on by itself. Resting poses get longer,
// arm balances and passing poses like Chaturanga shorter, and each side of a pose the same. A pose with a duration
// of its own keeps it, and the others share the rest
import { isTimedSection, repetitionsOf, timesThrough, type Pose, type PoseEntry, type Section, type Sequence } from "./models";

/** Poses without a duration, in a section where others have one but the section has no time, get this many seconds */
export const DEFAULT_POSE_DURATION = 30;
/** No pose gets less than this, even when the section then runs over its time */
const SHORTEST = 3;

/** Poses passed through on the way to the next one */
const PASSING = new Set([
  "four-limbed-staff-pose", "knees-chest-chin", "upward-facing-dog", "half-forward-fold-with-hands-on-shins",
]);

/** How long a pose is held, next to an ordinary one at 1 */
function weight(entry: PoseEntry, pose?: Pose) {
  if (entry.poseId === "corpse-pose") return 3;
  // Several times in a row are movements rather than holds
  const each = repetitionsOf(entry) > 1 ? 0.5 : 1;
  const has = (category: string) => !!pose?.categories.includes(category);
  if (PASSING.has(entry.poseId)) return 0.5 * each;
  if (has("Restorative") && !has("Standing")) return 1.5 * each;
  if (has("Arm Balance")) return 0.6 * each;
  return each;
}

type Poses = Map<string, Pose>;

const roundWeight = (section: Section, poses: Poses) =>
  section.poses.reduce((sum, p) => sum + weight(p, poses.get(p.poseId)) * timesThrough(p), 0);

/** One round of a section whose poses have durations but which has no time of its own, as practice runs it */
const ownSeconds = (section: Section) =>
  section.poses.reduce((sum, p) => sum + (p.duration ?? DEFAULT_POSE_DURATION) * timesThrough(p), 0);

/**
 * The time for one round of each section, by id: its own, or a share of what the timed sections leave of the
 * sequence's target length, bigger for a section with more to do. Sections with neither aren't in it
 */
export function sectionSeconds(sequence: Pick<Sequence, "sections" | "targetDuration">, poses: Poses): Map<string, number> {
  const result = new Map<string, number>();
  const withPoses = sequence.sections.filter((s) => s.poses.length);
  let left = sequence.targetDuration;
  for (const s of withPoses.filter(isTimedSection)) {
    if (s.sectionDuration) result.set(s.id, s.sectionDuration);
    left -= (s.sectionDuration ?? ownSeconds(s)) * repetitionsOf(s);
  }
  const untimed = withPoses.filter((s) => !isTimedSection(s));
  const total = untimed.reduce((sum, s) => sum + roundWeight(s, poses) * repetitionsOf(s), 0);
  if (left > 0) untimed.forEach((s) => result.set(s.id, Math.floor((left * roundWeight(s, poses)) / total)));
  return result;
}

/**
 * Seconds for each time through each pose without a duration, by entry id, so that one round takes `seconds`. Both
 * sides and every repeat of a pose always get the same, so a round can end a second or so early
 */
export function poseShares(section: Section, seconds: number, poses: Poses): Map<string, number> {
  const open = section.poses.filter((p) => p.duration === undefined);
  const left = Math.max(0, seconds - section.poses.reduce((sum, p) => sum + (p.duration ?? 0) * timesThrough(p), 0));
  const total = open.reduce((sum, p) => sum + weight(p, poses.get(p.poseId)) * timesThrough(p), 0);
  const parts = open.map((entry) => {
    const exact = (left * weight(entry, poses.get(entry.poseId))) / total;
    return { entry, times: timesThrough(entry), seconds: Math.max(SHORTEST, Math.floor(exact)), lost: exact % 1 };
  });
  // The seconds lost to rounding go to the poses that lost the most
  let spare = left - parts.reduce((sum, p) => sum + p.seconds * p.times, 0);
  parts.sort((a, b) => b.lost - a.lost);
  while (parts.some((p) => p.times <= spare)) {
    for (const part of parts) {
      if (part.times > spare) continue;
      part.seconds += 1;
      spare -= part.times;
    }
  }
  return new Map(parts.map((p) => [p.entry.id, p.seconds]));
}

/** One round of a section with its poses' shares: longer than its time when that's too short for its poses */
export const sharedRoundSeconds = (section: Section, shares: Map<string, number>) =>
  section.poses.reduce((sum, p) => sum + (p.duration ?? shares.get(p.id) ?? 0) * timesThrough(p), 0);
