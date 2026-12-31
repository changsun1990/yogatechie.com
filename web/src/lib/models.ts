// The same data the iPhone app stores in Firestore. Parsing and encoding mirror the app's
// PoseService, SequenceService, CommunityService and UserService, so both read each other's writes.
import { Timestamp, type DocumentData } from "firebase/firestore";

// MARK: - Poses

export type Difficulty = "Beginner" | "Intermediate" | "Advanced";
export const DIFFICULTIES: Difficulty[] = ["Beginner", "Intermediate", "Advanced"];

export const POSE_CATEGORIES = [
  "Arm Balance", "Twist", "Backbend", "Forward Bend", "Balance", "Hip Opener", "Chest",
  "Core", "Seated", "Inversion", "Prone", "Bind", "Standing", "Restorative",
] as const;

export interface PoseMechanics {
  alignmentPrinciple: string;
  commonCorrection: string;
  keyEngagement: string;
}

export interface Pose {
  id: string;
  nameEnglish: string;
  nameSanskrit: string;
  pronunciation: string;
  pronunciationAudioURL: string;
  description: string;
  benefit: string;
  sampleCues: string[];
  mechanics: PoseMechanics;
  /** Each muscle once, capitalized when it was stored in lowercase */
  muscleGroups: string[];
  variations: string[];
  imageURL: string;
  categories: string[];
  difficulty: Difficulty;
  /** Done one side at a time, like Warrior II, so a sequence can do it on both sides */
  oneSided?: boolean;
}

const asString = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
const asStrings = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);
const asNumber = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const asDate = (value: unknown) => (value instanceof Timestamp ? value.toDate() : new Date());

const capitalizeWords = (text: string) => text.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());

function muscleGroups(value: unknown): string[] {
  // Stored as a list of muscles, or as text in older poses
  const text = Array.isArray(value) ? asStrings(value).join(", ") : asString(value);
  const seen = new Set<string>();
  return text
    .split(",")
    .map((muscle) => muscle.trim())
    .filter((muscle) => muscle && !seen.has(muscle.toLowerCase()) && seen.add(muscle.toLowerCase()))
    .map((muscle) => (muscle === muscle.toLowerCase() ? capitalizeWords(muscle) : muscle));
}

/** Storage links come in a few forms; images load from the firebasestorage.googleapis.com form */
function imageURL(value: unknown): string {
  const url = asString(value);
  const match = url.match(/^(?:https:\/\/storage\.googleapis\.com\/|gs:\/\/)([^/]+)\/(.+)$/);
  if (!match) return url;
  const [, bucket, path] = match;
  // Some stored links are already percent-encoded ("%28" for "("), so decode first to avoid encoding twice
  let plainPath = path;
  try {
    plainPath = decodeURIComponent(path);
  } catch {
    // Not valid percent-encoding; use it as it is
  }
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(plainPath)}?alt=media`;
}

export function parsePose(id: string, data: DocumentData): Pose | null {
  const nameEnglish = asString(data.nameEnglish);
  if (!nameEnglish) return null;
  const mechanics = (data.mechanics ?? {}) as DocumentData;
  const categories = asStrings(data.category);
  const difficulty = DIFFICULTIES.find((d) => d === data.difficulty) ?? "Beginner";
  return {
    id,
    nameEnglish,
    // Stored under this spelling
    nameSanskrit: asString(data.nameSunskrit),
    pronunciation: asString(data.pronunciation),
    pronunciationAudioURL: asString(data.pronunciationAudioURL),
    description: asString(data.description),
    benefit: asString(data.benefit),
    sampleCues: asStrings(data.sampleCues),
    mechanics: {
      alignmentPrinciple: asString(mechanics.alignment_principle),
      commonCorrection: asString(mechanics.common_correction),
      keyEngagement: asString(mechanics.key_engagement),
    },
    muscleGroups: muscleGroups(data.muscleGroup),
    variations: asStrings(data.variations),
    imageURL: imageURL(data.imageURL),
    categories: categories.length ? categories : ["Standing"],
    difficulty,
    ...(data.oneSided === true ? { oneSided: true } : {}),
  };
}

// MARK: - Sequences

export interface PoseEntry {
  id: string;
  /** A library pose's id, or "custom-…" for a pose the user made up */
  poseId: string;
  /** Markdown, one cue per line */
  customCues: string[];
  notes: string;
  /** Seconds; undefined means no specific duration */
  duration?: number;
  /** The user's name for the pose; always set for poses that aren't in the library */
  customName?: string;
  /** The user's Sanskrit name; "" hides the library one */
  customSanskrit?: string;
  breath: string;
  /** Times in a row, 2 or more; the duration is for each one. Not in the iPhone app yet */
  repetitions?: number;
  /** Shows the photo mirrored, so the pose faces the same way as the ones around it. Not in the iPhone app yet */
  mirrored?: boolean;
  /** For a pose done one side at a time, the side this one works, or both in order, "right-left" or "left-right"
   * (see sides.ts). Not in the iPhone app yet */
  side?: EntrySide;
}

export const ENTRY_SIDES = ["right", "left", "right-left", "left-right"] as const;
export type EntrySide = (typeof ENTRY_SIDES)[number];

/** Whether a pose works both sides, one after the other */
export const worksBothSides = (entry: PoseEntry) => entry.side === "right-left" || entry.side === "left-right";

export interface Section {
  id: string;
  name: string;
  poses: PoseEntry[];
  /** Seconds for each round; overrides the sum of the pose durations */
  sectionDuration?: number;
  /** Rounds of the section's poses, 2 or more. Not in the iPhone app yet */
  repetitions?: number;
  /** Each round after the first works the other side of the one-sided poses, so 2 rounds do right then left */
  switchSides?: boolean;
}

export interface Sequence {
  id: string;
  name: string;
  description: string;
  sections: Section[];
  group: string;
  createdAt: Date;
  updatedAt: Date;
  /** Seconds the whole sequence should take, used when no section or pose has a duration */
  targetDuration: number;
  isTemplate: boolean;
}

export const DEFAULT_GROUP = "My Sequences";
export const MAX_REPETITIONS = 99;

/** IDs look like the app's (Swift UUID strings are uppercase) */
export const newId = () => crypto.randomUUID().toUpperCase();
export const isCustomPoseId = (poseId: string) => poseId.startsWith("custom-");

export function newPoseEntry(poseId: string, customName?: string): PoseEntry {
  return { id: newId(), poseId, customCues: [], notes: "", breath: "", ...(customName ? { customName } : {}) };
}

export function newSection(name = "New Section", poses: PoseEntry[] = []): Section {
  return { id: newId(), name, poses };
}

export function newSequence(group = DEFAULT_GROUP): Sequence {
  const now = new Date();
  return {
    // Named by the user; saved as "Untitled Sequence" if they don't
    id: newId(), name: "", description: "", sections: [newSection("Warm Up")], group,
    createdAt: now, updatedAt: now, targetDuration: 0, isTemplate: false,
  };
}

/** A repeat count, kept only when it's more than once */
function asRepetitions(value: unknown) {
  const count = asNumber(value);
  return count !== undefined && count >= 2 ? Math.min(Math.round(count), MAX_REPETITIONS) : undefined;
}

function parsePoseEntry(data: DocumentData): PoseEntry | null {
  const id = asString(data.id);
  const poseId = asString(data.poseId);
  if (!id || !poseId) return null;
  const entry: PoseEntry = {
    id, poseId,
    customCues: asStrings(data.customCues),
    notes: asString(data.notes),
    breath: asString(data.breath),
  };
  const duration = asNumber(data.duration);
  if (duration !== undefined) entry.duration = duration;
  if (typeof data.customName === "string") entry.customName = data.customName;
  if (typeof data.customSanskrit === "string") entry.customSanskrit = data.customSanskrit;
  const repetitions = asRepetitions(data.repetitions);
  if (repetitions) entry.repetitions = repetitions;
  if (data.mirrored === true) entry.mirrored = true;
  if (ENTRY_SIDES.includes(data.side)) entry.side = data.side;
  return entry;
}

export function parseSections(value: unknown): Section[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((data: DocumentData) => {
    const id = asString(data?.id);
    if (!id || typeof data.name !== "string") return [];
    const section: Section = {
      id, name: data.name,
      poses: Array.isArray(data.poses) ? data.poses.flatMap((p: DocumentData) => parsePoseEntry(p) ?? []) : [],
    };
    const sectionDuration = asNumber(data.sectionDuration);
    if (sectionDuration !== undefined) section.sectionDuration = sectionDuration;
    const repetitions = asRepetitions(data.repetitions);
    if (repetitions) section.repetitions = repetitions;
    if (data.switchSides === true) section.switchSides = true;
    return [section];
  });
}

export function parseSequence(id: string, data: DocumentData): Sequence | null {
  if (typeof data.name !== "string") return null;
  return {
    id,
    name: data.name,
    description: asString(data.description),
    sections: parseSections(data.sections),
    group: asString(data.group, DEFAULT_GROUP),
    createdAt: asDate(data.createdAt),
    updatedAt: asDate(data.updatedAt),
    targetDuration: asNumber(data.targetDuration) ?? 0,
    isTemplate: data.isTemplate === true,
  };
}

/** A pose in a section, as sequences and YogaGeek's templates both store it */
export function encodePoseEntry(pose: PoseEntry): DocumentData {
  const data: DocumentData = { id: pose.id, poseId: pose.poseId, customCues: pose.customCues, notes: pose.notes, breath: pose.breath };
  if (pose.duration !== undefined) data.duration = pose.duration;
  if (pose.customName !== undefined) data.customName = pose.customName;
  if (pose.customSanskrit !== undefined) data.customSanskrit = pose.customSanskrit;
  if (pose.repetitions) data.repetitions = pose.repetitions;
  if (pose.mirrored) data.mirrored = true;
  if (pose.side) data.side = pose.side;
  return data;
}

/** A sequence as stored inside a shared sequence, and the body of a private one */
export function encodeSequenceMap(sequence: Sequence): DocumentData {
  const data: DocumentData = {
    name: sequence.name,
    description: sequence.description,
    sections: sequence.sections.map((section) => {
      const sectionData: DocumentData = {
        id: section.id,
        name: section.name,
        poses: section.poses.map(encodePoseEntry),
      };
      if (section.sectionDuration !== undefined) sectionData.sectionDuration = section.sectionDuration;
      if (section.repetitions) sectionData.repetitions = section.repetitions;
      if (section.switchSides) sectionData.switchSides = true;
      return sectionData;
    }),
    group: sequence.group,
    createdAt: Timestamp.fromDate(sequence.createdAt),
    updatedAt: Timestamp.fromDate(sequence.updatedAt),
  };
  if (sequence.targetDuration > 0) data.targetDuration = sequence.targetDuration;
  if (sequence.isTemplate) data.isTemplate = true;
  return data;
}

// MARK: - Templates

/** One of YogaGeek's ready-made sequences on the Templates page, kept in Firestore by the app repo's seed_templates.py */
export interface SequenceTemplate {
  id: string;
  name: string;
  description: string;
  /** What it's for, such as "Morning Stretch"; the Templates page groups templates by it */
  goal: string;
  minutes: number;
  level: string;
  sections: TemplateSection[];
  /** Where its goal comes on the Templates page, at its first template's place; within a goal, shorter templates come
   * first, and this breaks ties */
  order: number;
  /** Shown to everyone once an admin has reviewed it; until then only admins see it */
  published: boolean;
}

export interface TemplateSection {
  name: string;
  /** About how long it takes over all its rounds: its own time, its poses', or a share of the minutes */
  seconds: number;
  /** The poses with what an admin set for each, as in a sequence; older templates keep only the pose ids */
  poses: PoseEntry[];
  /** Seconds for each round, when an admin gave the section a time of its own */
  sectionDuration?: number;
  /** Rounds of the poses, 2 or more */
  repetitions?: number;
  /** Each round after the first works the other side of the one-sided poses */
  switchSides?: boolean;
}

/** The levels an admin can choose from */
export const TEMPLATE_LEVELS = ["Beginner", "All levels", "Intermediate", "Advanced"];

export function parseTemplate(id: string, data: DocumentData): SequenceTemplate | null {
  // A deleted template is hidden rather than removed, so seed_templates.py can tell
  if (data.hidden === true || typeof data.name !== "string" || !Array.isArray(data.sections)) return null;
  const sections = data.sections.flatMap((section: DocumentData): TemplateSection[] => {
    // seed_templates.py keeps only the pose's id, as templates did before they could be changed pose by pose
    const poses = Array.isArray(section?.poses)
      ? section.poses.flatMap((p: unknown) => (typeof p === "string" ? [newPoseEntry(p)] : p && typeof p === "object" ? parsePoseEntry(p as DocumentData) ?? [] : []))
      : [];
    if (!poses.length) return [];
    const parsed: TemplateSection = { name: asString(section.name), seconds: asNumber(section.seconds) ?? 0, poses };
    const sectionDuration = asNumber(section.sectionDuration);
    if (sectionDuration !== undefined) parsed.sectionDuration = sectionDuration;
    const repetitions = asRepetitions(section.repetitions);
    if (repetitions) parsed.repetitions = repetitions;
    if (section.switchSides === true) parsed.switchSides = true;
    return [parsed];
  });
  if (!sections.length) return null;
  return {
    id, name: data.name, description: asString(data.description), goal: asString(data.goal),
    minutes: asNumber(data.minutes) ?? 0, level: asString(data.level), sections, order: asNumber(data.order) ?? 0,
    published: data.published === true,
  };
}

/** A goal's templates together, where its first one comes, shortest first; the same order as the app's */
export function arrangeTemplates(templates: SequenceTemplate[]) {
  const first = new Map<string, number>();
  for (const t of templates) first.set(t.goal, Math.min(first.get(t.goal) ?? t.order, t.order));
  const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
  return [...templates].sort((a, b) =>
    compare(first.get(a.goal) ?? 0, first.get(b.goal) ?? 0) || compare(a.goal, b.goal) || compare(a.minutes, b.minutes)
    || compare(a.order, b.order) || compare(a.id, b.id));
}

export const templatePoseIds = (template: SequenceTemplate) => template.sections.flatMap((s) => s.poses.map((p) => p.poseId));

/** Whether a section has a time of its own or poses with durations, rather than a share of a template's minutes */
export const isTimedSection = (section: Pick<Section, "poses" | "sectionDuration">) =>
  section.sectionDuration !== undefined || section.poses.some((p) => p.duration !== undefined);

/**
 * Splits the minutes between sections by their number of poses, rounded to 15 seconds, the longest section taking
 * what rounding leaves; the same as seed_templates.py and the app (halves round to even, as Python's round does)
 */
export function templateSectionSeconds(poseCounts: number[], minutes: number): number[] {
  return shareSeconds(poseCounts, minutes * 60);
}

function shareSeconds(poseCounts: number[], total: number): number[] {
  const poses = poseCounts.reduce((sum, n) => sum + n, 0);
  if (!poses) return poseCounts.map(() => 0);
  const roundHalfEven = (x: number) => {
    const floor = Math.floor(x);
    const diff = x - floor;
    if (Math.abs(diff - 0.5) < 1e-9) return floor % 2 === 0 ? floor : floor + 1;
    return Math.round(x);
  };
  const seconds = poseCounts.map((n) => roundHalfEven((total * n) / poses / 15) * 15);
  seconds[poseCounts.indexOf(Math.max(...poseCounts))] += total - seconds.reduce((sum, n) => sum + n, 0);
  return seconds;
}

/**
 * Each section's time over all its rounds: a section with a time of its own, or poses with durations, takes that
 * long, and the others share what's left of the minutes by how many poses practice goes through; as in the app
 */
export function templateSectionTimes(sections: Section[], minutes: number): number[] {
  const timed = sections.map((s) => (isTimedSection(s) ? sectionDuration(s) : undefined));
  const untimed = timed.flatMap((t, i) => (t === undefined ? [i] : []));
  const left = Math.max(0, minutes * 60 - timed.reduce<number>((sum, t) => sum + (t ?? 0), 0));
  const shares = shareSeconds(untimed.map((i) => sections[i].poses.reduce((sum, p) => sum + timesThrough(p), 0) * repetitionsOf(sections[i])), left);
  const seconds = timed.map((t) => t ?? 0);
  untimed.forEach((i, n) => { seconds[i] = shares[n]; });
  return seconds;
}

// MARK: - Durations and names

export const displayName = (entry: PoseEntry, pose?: Pose) => entry.customName ?? pose?.nameEnglish ?? "Unknown Pose";
export const displaySanskrit = (entry: PoseEntry, pose?: Pose) => entry.customSanskrit ?? pose?.nameSanskrit ?? "";

export const repetitionsOf = (item: PoseEntry | Section) => item.repetitions ?? 1;

/** How many times Practice goes through a pose: its repeats, on each side when it works both */
export const timesThrough = (entry: PoseEntry) => repetitionsOf(entry) * (worksBothSides(entry) ? 2 : 1);
/** One round of a section, from its poses' durations and repeats */
export const sectionPoseDuration = (section: Section) => section.poses.reduce((sum, p) => sum + (p.duration ?? 0) * timesThrough(p), 0);
/** A section's time over all its rounds */
export const sectionDuration = (section: Section) => (section.sectionDuration ?? sectionPoseDuration(section)) * repetitionsOf(section);

export function sequenceDuration(sequence: Sequence) {
  const computed = sequence.sections.reduce((sum, s) => sum + sectionDuration(s), 0);
  return computed > 0 ? computed : sequence.targetDuration;
}

export const sequencePoseCount = (sequence: Sequence) => sequence.sections.reduce((sum, s) => sum + s.poses.length, 0);

// MARK: - Community

export interface SharedSequence {
  id: string;
  sequence: Sequence;
  authorName: string;
  authorId: string;
  sharedAt: Date;
  likesCount: number;
  savesCount: number;
  commentsCount: number;
}

export function parseSharedSequence(id: string, data: DocumentData): SharedSequence | null {
  const authorId = asString(data.authorId);
  if (!authorId || typeof data.sequence !== "object" || data.sequence === null) return null;
  const sequence = parseSequence(id, { name: "", ...data.sequence }) as Sequence;
  return {
    id, sequence, authorId,
    authorName: asString(data.authorName, "Unknown"),
    sharedAt: asDate(data.sharedAt),
    likesCount: asNumber(data.likesCount) ?? 0,
    savesCount: asNumber(data.savesCount) ?? 0,
    commentsCount: asNumber(data.commentsCount) ?? 0,
  };
}

export interface Comment {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: Date;
  parentCommentId?: string;
  replies: Comment[];
}

export function parseComment(id: string, data: DocumentData): Comment | null {
  const authorId = asString(data.authorId);
  if (!authorId || typeof data.content !== "string") return null;
  return {
    id, authorId, content: data.content,
    authorName: asString(data.authorName, "Unknown"),
    createdAt: asDate(data.createdAt),
    ...(typeof data.parentCommentId === "string" ? { parentCommentId: data.parentCommentId } : {}),
    replies: [],
  };
}

/** Top-level comments, newest first, each with its replies oldest first, as in the app */
export function commentTree(comments: Comment[]): Comment[] {
  return comments
    .filter((c) => !c.parentCommentId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((c) => ({
      ...c,
      replies: comments.filter((r) => r.parentCommentId === c.id).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    }));
}

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  content: string;
  createdAt: Date;
  likesCount: number;
  repliesCount: number;
}

export function parsePost(id: string, data: DocumentData): Post | null {
  const authorId = asString(data.authorId);
  if (!authorId || typeof data.title !== "string" || typeof data.content !== "string") return null;
  return {
    id, authorId, title: data.title, content: data.content,
    authorName: asString(data.authorName, "Unknown"),
    createdAt: asDate(data.createdAt),
    likesCount: asNumber(data.likesCount) ?? 0,
    repliesCount: asNumber(data.repliesCount) ?? 0,
  };
}

// MARK: - Profile

export const EXPERIENCE_LEVELS = [
  { value: "Beginner", detail: "New to yoga, learning the basics" },
  { value: "Intermediate", detail: "Comfortable with common poses" },
  { value: "Advanced", detail: "Experienced with challenging poses" },
  { value: "Expert", detail: "Teaching-level expertise" },
] as const;
export const YOGA_STYLES = ["Vinyasa", "Hatha", "Ashtanga", "Yin", "Restorative", "Power", "Bikram", "Kundalini", "Iyengar"] as const;
export const YOGA_GOALS = ["Flexibility", "Strength", "Balance", "Stress Relief", "Mindfulness", "Weight Loss", "Better Sleep", "Pain Relief", "Energy"] as const;
export const PRACTICE_TIMES = [
  { value: "Early Morning", range: "5–7 AM" },
  { value: "Morning", range: "7–10 AM" },
  { value: "Afternoon", range: "12–5 PM" },
  { value: "Evening", range: "5–8 PM" },
  { value: "Night", range: "8–11 PM" },
] as const;

export interface UserProfile {
  displayName: string;
  bio: string;
  yogaExperienceLevel: string;
  yearsOfPractice: number;
  favoriteStyles: string[];
  goals: string[];
  preferredPracticeTimes: string[];
  totalPracticeMinutes: number;
  likedSequenceIds: string[];
  savedSequenceIds: string[];
  commentedSequenceIds: string[];
  likedPostIds: string[];
  commentedPostIds: string[];
  joinedDate: Date;
}

export function parseProfile(data: DocumentData): UserProfile {
  return {
    displayName: asString(data.displayName),
    bio: asString(data.bio),
    yogaExperienceLevel: asString(data.yogaExperienceLevel, "Beginner") || "Beginner",
    yearsOfPractice: asNumber(data.yearsOfPractice) ?? 0,
    favoriteStyles: asStrings(data.favoriteStyles),
    goals: asStrings(data.goals),
    preferredPracticeTimes: asStrings(data.preferredPracticeTimes),
    totalPracticeMinutes: asNumber(data.totalPracticeMinutes) ?? 0,
    likedSequenceIds: asStrings(data.likedSequenceIds),
    savedSequenceIds: asStrings(data.savedSequenceIds),
    commentedSequenceIds: asStrings(data.commentedSequenceIds),
    likedPostIds: asStrings(data.likedPostIds),
    commentedPostIds: asStrings(data.commentedPostIds),
    joinedDate: asDate(data.joinedDate),
  };
}

/** A new account's profile, with every field the app writes for one */
export function initialProfileData(displayName: string): DocumentData {
  return {
    displayName, bio: "", yogaExperienceLevel: "Beginner", yearsOfPractice: 0,
    favoriteStyles: [], goals: [], preferredPracticeTimes: [], profileImageName: "person.circle.fill",
    totalPracticeMinutes: 0, sequencesCreated: 0, sequencesShared: 0,
    likedSequenceIds: [], savedSequenceIds: [], commentedSequenceIds: [], likedPostIds: [], commentedPostIds: [],
    joinedDate: Timestamp.now(),
  };
}

// MARK: - Subscription

/** Written only by the server (the Stripe webhook, or a redeemed beta code); the user can read their own */
export interface Billing {
  premium: boolean;
  /** A beta tester, with Premium free through a beta code */
  beta: boolean;
  status: string;
  trialUsed: boolean;
  /** A card to charge when the free month ends; without one, Premium ends then */
  hasPaymentMethod: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd?: Date;
  trialEnd?: Date;
}

export function parseBilling(data: DocumentData | undefined): Billing {
  return {
    premium: data?.premium === true,
    beta: data?.beta === true,
    status: asString(data?.status, "none"),
    trialUsed: data?.trialUsed === true,
    // Subscriptions from before the card-free trial all started with a card and weren't marked
    hasPaymentMethod: data?.hasPaymentMethod !== false,
    cancelAtPeriodEnd: data?.cancelAtPeriodEnd === true,
    ...(data?.currentPeriodEnd instanceof Timestamp ? { currentPeriodEnd: data.currentPeriodEnd.toDate() } : {}),
    ...(data?.trialEnd instanceof Timestamp ? { trialEnd: data.trialEnd.toDate() } : {}),
  };
}
