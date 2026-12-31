// Suggests poses to add to a section. Ones that follow easily from the pose before come first, then ones that fit what
// the section is for, by its name ("Integration", "Sun A", "Cool Down"), then ones most people know and use; the
// first pose of a sequence is an easy one to warm up with. What follows what, and what goes in each kind of section,
// comes from YogaGeek's templates and the user's own sequences, and a pose is popular ("hot") by how many templates
// use it, until there are people's sequences to count. The same as the app's PoseSuggestions
import { isCustomPoseId, type Pose, type PoseEntry, type SequenceTemplate } from "./models";
import { words } from "./poseFinder";
import { POSE_POSITIONS, POSITIONS, type Position } from "./posePositions";

// MARK: - Kinds of section

type Kind =
  | "start" | "warmUp" | "sunA" | "sunB" | "standing" | "balance" | "core" | "peak" | "hips" | "twist" | "backbend"
  | "floor" | "coolDown" | "rest";

interface SectionKind {
  kind: Kind;
  /** Ways a section's name says it; any of them among the name's words */
  phrases: string[];
  /** Not when the name also says this, as "Sun B" isn't "Sun A" */
  unless?: Kind;
  /** Poses a teacher reaches for first */
  poses?: string[];
  categories?: string[];
  positions?: Position[];
  /** Easy poses: harder ones fit less */
  gentle?: boolean;
  /** Poses to build up to: harder ones fit more */
  challenging?: boolean;
}

const KINDS: SectionKind[] = [
  {
    // The very beginning, gathering energy and heat before stronger movement
    kind: "start",
    phrases: [
      "integration", "integrate", "arrive", "arrival", "arriving", "centering", "center", "centre", "begin", "beginning",
      "intention", "welcome", "check in", "breathe", "breath", "breathing", "landing",
    ],
    poses: [
      "child-pose", "cat-cow-flow", "easy-pose", "easy-pose-with-side-bend", "tabletop-pose", "easy-pose-with-a-twist",
      "seated-cat-cow", "hands-at-heart-center", "seated-mountain-pose", "thread-the-needle-pose", "reclined-bound-angle-pose",
    ],
    categories: ["Seated", "Restorative"],
    positions: ["seat", "knees", "kneel", "supine"],
    gentle: true,
  },
  {
    kind: "warmUp",
    phrases: [
      "warm", "warm up", "warmup", "warming", "wake", "awaken", "awake", "mobilize", "mobilise", "mobility", "loosen",
      "activate", "activation", "energize", "energise", "rise", "reach", "get moving", "morning",
    ],
    poses: [
      "cat-cow-flow", "downward-facing-dog", "child-pose", "tabletop-pose", "low-lunge", "bird-dog-pose", "mountain-pose",
      "arms-overhead", "standing-side-stretch", "thread-needle-flow",
    ],
    positions: ["knees", "dog", "stand", "seat", "lunge"],
    gentle: true,
  },
  {
    // Sun Salutation B: a stronger flow for the whole body, lunges and the arms moving with them
    kind: "sunB",
    phrases: ["sun b", "salutation b", "surya b", "namaskar b"],
    poses: [
      "chair-pose", "warrior-i", "high-lunge", "low-lunge", "runners-lunge", "warrior-ii", "reverse-warrior",
      "extended-side-angle", "four-limbed-staff-pose", "upward-facing-dog", "downward-facing-dog", "standing-forward-fold",
      "half-forward-fold-with-hands-on-shins", "mountain-pose",
    ],
    categories: ["Standing"],
    positions: ["stand", "lunge", "dog"],
  },
  {
    // Sun Salutation A: the first long warm-up, standing and steady, moving mostly the arms and legs, with some core and
    // spine
    kind: "sunA",
    phrases: ["sun a", "salutation a", "surya a", "namaskar a", "sun salutation", "salutation", "surya", "namaskar", "sun"],
    unless: "sunB",
    poses: [
      "mountain-pose", "arms-overhead", "standing-forward-fold", "half-forward-fold-with-hands-on-shins", "plank-pose",
      "four-limbed-staff-pose", "upward-facing-dog", "cobra-pose", "baby-cobra-pose", "downward-facing-dog",
    ],
    categories: ["Standing", "Forward Bend"],
    positions: ["stand", "dog", "prone"],
  },
  {
    kind: "standing",
    phrases: ["standing", "stand", "warrior", "lunge", "leg", "lower body", "build", "strength", "strong", "power"],
    categories: ["Standing"],
    positions: ["stand", "lunge", "squat"],
  },
  { kind: "balance", phrases: ["balance", "balancing", "focus", "steady", "stability"], categories: ["Balance"] },
  {
    kind: "core",
    phrases: ["core", "abs", "ab", "abdominal", "plank", "fire", "strength", "strong", "power"],
    categories: ["Core"],
    positions: ["dog", "supine", "seat"],
  },
  {
    kind: "peak",
    phrases: ["peak", "apex", "challenge", "arm balance", "inversion", "invert", "crow", "headstand", "handstand"],
    categories: ["Arm Balance", "Inversion"],
    positions: ["arm", "invert"],
    challenging: true,
  },
  { kind: "hips", phrases: ["hip", "hip opener", "pigeon", "groin", "lower body"], categories: ["Hip Opener"] },
  { kind: "twist", phrases: ["twist", "spine", "spinal", "detox", "wring"], categories: ["Twist"] },
  { kind: "backbend", phrases: ["backbend", "back bend", "chest", "heart", "upper body", "shoulder", "wheel"], categories: ["Backbend", "Chest"] },
  {
    kind: "floor",
    phrases: [
      "floor", "seated", "sit", "sitting", "mat", "kneeling", "kneel", "tabletop", "table", "on your back", "reclined",
      "reclining", "supine", "lie down", "lying", "belly", "prone",
    ],
    positions: ["seat", "supine", "prone", "knees", "kneel"],
  },
  {
    kind: "coolDown",
    phrases: [
      "cool", "cool down", "cooldown", "wind down", "unwind", "release", "soften", "recover", "recovery", "restore",
      "stretch", "fold", "slow", "slow down",
    ],
    categories: ["Forward Bend", "Hip Opener", "Twist", "Restorative"],
    positions: ["seat", "supine", "knees"],
    gentle: true,
  },
  {
    kind: "rest",
    phrases: [
      "rest", "surrender", "savasana", "shavasana", "final", "relax", "relaxation", "close", "closing", "finish", "end",
      "ending", "sleep", "bedtime", "meditation", "meditate", "stillness", "corpse",
    ],
    poses: [
      "corpse-pose", "legs-up-the-wall", "happy-baby-pose", "supine-spinal-twist", "child-pose", "wind-relieving-pose",
      "reclined-bound-angle-pose", "supported-bridge-pose",
    ],
    categories: ["Restorative"],
    positions: ["supine", "knees", "seat"],
    gentle: true,
  },
];

const PHRASES = new Map(KINDS.map((k) => [k.kind, k.phrases.map((phrase) => ` ${words(phrase).join(" ")} `)]));

/** What a section is for, by its name: none for a name like "Test", several for "Standing and Balance" */
export function sectionKinds(name: string): Kind[] {
  const text = ` ${words(name).join(" ")} `;
  const found = KINDS.filter((k) => PHRASES.get(k.kind)!.some((phrase) => text.includes(phrase)));
  return found.filter((k) => !found.some((other) => other.kind === k.unless)).map((k) => k.kind);
}

// MARK: - Moving from one pose to the next

/** Positions one easy move apart, such as stepping from standing into a lunge */
const NEXT_TO: Record<Position, Position[]> = {
  stand: ["lunge", "squat", "dog"],
  lunge: ["dog", "knees"],
  squat: ["seat", "arm"],
  dog: ["knees", "prone", "invert", "arm"],
  arm: [],
  invert: ["knees"],
  knees: ["kneel", "seat", "prone"],
  kneel: ["seat"],
  seat: ["supine"],
  supine: ["shoulders"],
  prone: [],
  shoulders: [],
};

/** Moves from each position to each other, the fewest */
const MOVES = (() => {
  const near = new Map(POSITIONS.map((p) => [p, new Set<Position>()]));
  for (const [from, list] of Object.entries(NEXT_TO) as [Position, Position[]][]) {
    for (const to of list) {
      near.get(from)!.add(to);
      near.get(to)!.add(from);
    }
  }
  const moves = new Map<Position, Map<Position, number>>();
  for (const start of POSITIONS) {
    const found = new Map([[start, 0]]);
    const queue: Position[] = [start];
    while (queue.length) {
      const at = queue.shift()!;
      for (const next of near.get(at)!) {
        if (!found.has(next)) {
          found.set(next, found.get(at)! + 1);
          queue.push(next);
        }
      }
    }
    moves.set(start, found);
  }
  return moves;
})();

const POSITION_OF = new Map(Object.entries(POSE_POSITIONS).flatMap(([position, ids]) => ids.map((id) => [id, position as Position])));

/** For a pose the 3D teacher doesn't know yet, by its first category that says */
const CATEGORY_POSITION: Record<string, Position> = {
  Standing: "stand", Balance: "stand", Seated: "seat", Prone: "prone", Inversion: "invert", "Arm Balance": "arm",
  Restorative: "supine", "Forward Bend": "stand",
};

function positionOf(pose: Pose): Position | undefined {
  return POSITION_OF.get(pose.id) ?? pose.categories.map((c) => CATEGORY_POSITION[c]).find(Boolean);
}

/** How easily the body gets from one pose to the other: 1 in the same position, nothing when it's far */
function ease(from: Pose, to: Pose) {
  const a = positionOf(from);
  const b = positionOf(to);
  if (!a || !b) return 0.5;
  return [1, 0.7, 0.3][MOVES.get(a)!.get(b) ?? 3] ?? 0;
}

// MARK: - What people use

/** Sections with poses, from a template or a sequence */
interface PosedSections {
  sections: { name: string; poses: PoseEntry[] }[];
}

export interface PoseUse {
  /** How many templates have each pose */
  templates: Map<string, number>;
  /** How many times each pose comes straight after another, in templates and the user's sequences */
  next: Map<string, Map<string, number>>;
  /** How many of the templates' sections of each kind there are, and how many have each pose */
  inKind: Map<Kind, { sections: number; poses: Map<string, number> }>;
  /** How many templates open with each pose, among their first three */
  opening: Map<string, number>;
  /** How many of the user's sequences have each pose */
  yours: Map<string, number>;
  /** The poses templates use most, shown with a flame */
  hot: Set<string>;
}

/** Up to this many poses are hot, the ones in the most templates, if they're in at least HOT_LEAST */
const HOT_COUNT = 10;
const HOT_LEAST = 5;

const libraryIds = (sections: PosedSections["sections"]) =>
  sections.flatMap((s) => s.poses.map((p) => p.poseId)).filter((id) => !isCustomPoseId(id));

const bump = <K>(counts: Map<K, number>, key: K) => counts.set(key, (counts.get(key) ?? 0) + 1);

export function poseUse(templates: SequenceTemplate[], sequences: PosedSections[]): PoseUse {
  const use: PoseUse = { templates: new Map(), next: new Map(), inKind: new Map(), opening: new Map(), yours: new Map(), hot: new Set() };
  const follow = (ids: string[]) => ids.forEach((id, i) => {
    const after = ids[i + 1];
    if (after && after !== id) {
      if (!use.next.has(id)) use.next.set(id, new Map());
      bump(use.next.get(id)!, after);
    }
  });
  for (const template of templates) {
    const ids = libraryIds(template.sections);
    new Set(ids).forEach((id) => bump(use.templates, id));
    new Set(ids.slice(0, 3)).forEach((id) => bump(use.opening, id));
    follow(ids);
    for (const section of template.sections) {
      for (const kind of sectionKinds(section.name)) {
        if (!use.inKind.has(kind)) use.inKind.set(kind, { sections: 0, poses: new Map() });
        const counts = use.inKind.get(kind)!;
        counts.sections += 1;
        new Set(libraryIds([section])).forEach((id) => bump(counts.poses, id));
      }
    }
  }
  for (const sequence of sequences) {
    const ids = libraryIds(sequence.sections);
    new Set(ids).forEach((id) => bump(use.yours, id));
    follow(ids);
  }
  const most = [...use.templates.values()].sort((a, b) => b - a);
  const least = Math.max(HOT_LEAST, most[HOT_COUNT - 1] ?? 0);
  use.templates.forEach((count, id) => { if (count >= least) use.hot.add(id); });
  return use;
}

// MARK: - Suggestions

/** Where poses are being added: at the end of one of a sequence's sections */
export interface Place {
  sections: { name: string; poses: PoseEntry[] }[];
  index: number;
  /** The category a guided sequence is built around */
  focus?: string;
}

/** Poses most practitioners know */
const FAMILIAR = new Set([
  "downward-facing-dog", "child-pose", "mountain-pose", "warrior-i", "warrior-ii", "warrior-iii", "reverse-warrior",
  "triangle-pose", "extended-side-angle", "tree-pose", "chair-pose", "plank-pose", "four-limbed-staff-pose",
  "upward-facing-dog", "cobra-pose", "cat-cow-flow", "tabletop-pose", "standing-forward-fold", "arms-overhead",
  "half-forward-fold-with-hands-on-shins", "low-lunge", "high-lunge", "runners-lunge", "bridge-pose", "half-pigeon-pose",
  "seated-forward-fold", "butterfly-pose", "happy-baby-pose", "supine-spinal-twist", "corpse-pose", "easy-pose",
  "boat-pose", "crow-pose", "camel-pose", "half-moon-pose-(ardha-chandrasana)", "eagle-pose", "garland-pose",
  "half-cobra-on-forearms", "locust-pose", "dancers-pose", "legs-up-the-wall", "shoulder-stand", "bound-headstand",
  "full-wheel-pose-(chakrasana)", "side-plank-pose", "pyramid-pose",
]);

const KIND_RULES = new Map(KINDS.map((k) => [k.kind, k]));

/** How well a pose fits a kind of section, about 0 to 3 */
function fit(kind: Kind, pose: Pose, use: PoseUse) {
  const rule = KIND_RULES.get(kind)!;
  let score = rule.poses?.includes(pose.id) ? 1 : 0;
  const learned = use.inKind.get(kind);
  if (learned?.sections) score += Math.min(1, (2 * (learned.poses.get(pose.id) ?? 0)) / learned.sections);
  if (rule.categories) {
    const index = Math.min(...rule.categories.map((c) => pose.categories.indexOf(c)).filter((i) => i >= 0));
    if (index === 0) score += 0.6;
    else if (Number.isFinite(index)) score += 0.4;
  }
  // Staying on the floor to cool down, standing to salute the sun
  const position = positionOf(pose);
  if (position && rule.positions) score += rule.positions.includes(position) ? 0.3 : -0.3;
  if (rule.gentle) score -= pose.difficulty === "Advanced" ? 1.5 : pose.difficulty === "Intermediate" ? 0.5 : 0;
  if (rule.challenging) score += pose.difficulty === "Advanced" ? 0.5 : pose.difficulty === "Beginner" ? -0.5 : 0;
  return score;
}

const DIFFICULTY_START = { Beginner: 1, Intermediate: 0, Advanced: -1.5 };

/** The poses to suggest adding at a place, best first, from the poses given (the library, or a category of it) */
export function suggestPoses(place: Place, poses: Pose[], posesById: Map<string, Pose>, use: PoseUse, count = 8): Pose[] {
  const section = place.sections[place.index];
  if (!section) return [];
  const before = place.sections.slice(0, place.index + 1).flatMap((s) => s.poses).filter((p) => posesById.has(p.poseId));
  const previous = before.length ? posesById.get(before[before.length - 1].poseId) : undefined;
  const named = sectionKinds(section.name);
  // The first pose of all is an easy one to warm up with
  const kinds: Kind[] = named.length || previous ? named : ["start", "warmUp"];
  const inSection = new Map<string, number>();
  section.poses.forEach((p) => bump(inSection, p.poseId));

  const scored = poses.flatMap((pose) => {
    if (pose.id === previous?.id) return [];
    // Moving on easily from the pose before matters most
    let score = 0;
    if (previous) {
      const times = use.next.get(previous.id)?.get(pose.id) ?? 0;
      const learned = times ? 0.6 + 0.4 * Math.min(1, (times - 1) / 3) : 0;
      const easy = ease(previous, pose);
      score += 1.8 * learned + 1.2 * easy - (learned || easy ? 0 : 1.5);
    }
    if (kinds.length) score += 1.2 * Math.max(...kinds.map((kind) => fit(kind, pose, use)));
    score += (FAMILIAR.has(pose.id) ? 0.5 : 0) + (0.8 * Math.min(use.templates.get(pose.id) ?? 0, 15)) / 15
      + (0.4 * Math.min(use.yours.get(pose.id) ?? 0, 5)) / 5;
    if (!previous) score += DIFFICULTY_START[pose.difficulty] + (0.8 * Math.min(use.opening.get(pose.id) ?? 0, 5)) / 5;
    if (place.focus && pose.categories.includes(place.focus)) score += 0.8;
    score -= 0.6 * (inSection.get(pose.id) ?? 0);
    return [{ pose, score }];
  });

  return scored
    .sort((a, b) => b.score - a.score || (use.templates.get(b.pose.id) ?? 0) - (use.templates.get(a.pose.id) ?? 0)
      || (a.pose.id < b.pose.id ? -1 : a.pose.id > b.pose.id ? 1 : 0))
    .slice(0, count)
    .map(({ pose }) => pose);
}
