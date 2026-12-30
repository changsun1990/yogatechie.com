// Sides of one-sided poses, like Warrior II: which side an entry works, in which order, in which round. Practice,
// the 3D teacher, the editor and pose lists all go by this
import { BODY_POSES } from "../components/flow/bodyPoses";
import { newPoseEntry, type Pose, type PoseEntry } from "./models";

export type Side = "right" | "left";

export const SIDE_NAMES: Record<Side, string> = { right: "Right", left: "Left" };

export const otherSide = (side: Side): Side => (side === "right" ? "left" : "right");

/** Whether a pose is done one side at a time: the pose library says so, or the 3D teacher knows its side */
export const isOneSided = (poseId: string, pose?: Pose) => !!pose?.oneSided || BODY_POSES[poseId]?.side !== undefined;

/**
 * The sides an entry works, in order: as chosen ("left-right" is the left, then the right), or as its name says
 * ("Left Thread the Needle"). Undefined when neither says. A flipped photo says nothing about the side: flipping
 * only turns which way the person faces
 */
export function entrySides(entry: PoseEntry): Side[] | undefined {
  if (entry.side) return entry.side.split("-") as Side[];
  const named = /\b(left|right)\b/i.exec(entry.customName ?? "")?.[1].toLowerCase();
  return named === "left" || named === "right" ? [named] : undefined;
}

/**
 * A library pose as it's added to a sequence. A one-sided one has no side until the user picks one (the user found
 * both sides by default confusing), so practice does it once without naming a side, except in a section that
 * switches sides, where it goes one side a round. The same as the app
 */
export function addedPoseEntry(pose: Pose): PoseEntry {
  return newPoseEntry(pose.id);
}

/**
 * The sides in a given round, from 1: a section that switches sides works the other ones every second round. In such
 * a section a one-sided pose whose side isn't chosen yet starts on the right, then the left the next round; elsewhere
 * it has no side until the user picks one. The same as the app
 */
export function roundSides(entry: PoseEntry, round: number, switchSides = false, oneSided = false) {
  const sides = entrySides(entry) ?? (switchSides && oneSided ? (["right"] as Side[]) : undefined);
  return sides && switchSides && round % 2 === 0 ? sides.map(otherSide) : sides;
}

/** The side an entry works first, which its own cues are written for: as chosen or named, else the right */
export const firstSide = (entry: PoseEntry): Side => entrySides(entry)?.[0] ?? "right";

// "right next to your hips" and "if it feels right" aren't sides
const SIDE_WORD = /\b(right|left)\b/gi;
const NOT_A_SIDE_AFTER = /^\s+(next|away|here|now|there)\b/i;
const NOT_A_SIDE_BEFORE = /\b(feels?|just|all)\s+$/i;

/** A cue for the other side: "your right foot" becomes "your left foot", keeping capitals */
export function swapSides(text: string) {
  return text.replace(SIDE_WORD, (word: string, _: string, at: number) => {
    if (NOT_A_SIDE_AFTER.test(text.slice(at + word.length)) || NOT_A_SIDE_BEFORE.test(text.slice(0, at))) return word;
    const other = word.toLowerCase() === "right" ? "left" : "right";
    if (word === word.toUpperCase()) return other.toUpperCase();
    return word[0] === word[0].toUpperCase() ? other[0].toUpperCase() + other.slice(1) : other;
  });
}

/** The library cues for a side: they're all written for the right, so they're switched for the left */
export function poseCues(pose: Pose | undefined, side: Side) {
  const cues = pose?.sampleCues ?? [];
  return side === "right" ? cues : cues.map(swapSides);
}

/**
 * The cues to follow on a side, the entry's first one when none is given: the entry's own, written for its first
 * side, or the library's. On the other side, right and left switch
 */
export function entryCues(entry: PoseEntry, pose: Pose | undefined, side = firstSide(entry)) {
  if (!entry.customCues.length) return poseCues(pose, side);
  return side === firstSide(entry) ? entry.customCues : entry.customCues.map(swapSides);
}

/**
 * The changes for choosing an entry's side. The entry's own cues follow its first side, so when a chosen or named
 * side changes, their right and left switch too; cues written before any side was chosen are taken as they are
 */
export function sideChange(entry: PoseEntry, side: PoseEntry["side"]): Partial<PoseEntry> {
  const before = entrySides(entry)?.[0];
  const after = firstSide({ ...entry, side });
  return before && before !== after && entry.customCues.length ? { side, customCues: entry.customCues.map(swapSides) } : { side };
}
