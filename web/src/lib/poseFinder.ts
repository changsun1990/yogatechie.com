// Finds poses for what someone is after rather than by a pose's name: "warm-up poses", "something easy", "core",
// "upper body", "lunge". The words people use are matched to the pose library's own labels (its levels, categories
// and the muscles each pose works) and to the poses YogaGeek's templates open and close with. Name search still
// comes first; these are the poses shown besides it. The same as the app's PoseFinder
import type { Difficulty, Pose } from "./models";
import { searchPoses } from "./poseSearch";

/** One thing a search asks for */
interface Concept {
  /** What the search was taken to mean, shown above the poses */
  label: string;
  /** Ways people say it; the longest one found in a search is taken */
  phrases: string[];
  /** Only poses of this level */
  level?: Difficulty;
  /** Beginner poses in a steady position without strong effort; `warmUp` favors the ones templates open with */
  gentle?: boolean;
  warmUp?: boolean;
  /** Restorative poses, and those templates close with */
  rest?: boolean;
  /** Poses in any of these categories, the first a pose lists counting most */
  categories?: string[];
  /** Poses working any of these among their first few muscles */
  muscles?: string[];
  /** Poses whose benefits mention any of these */
  benefits?: string[];
  /** Poses whose names have a word starting with any of these */
  names?: string[];
  /** Not poses whose first category is any of these */
  notFirst?: string[];
  /** Poses in any of these categories, or with a name word starting with any of these, fit as well as those working the muscles most */
  fully?: { categories: string[]; names: string[] };
}

// Muscle labels as the pose library has them
const LEGS = [
  "Legs", "Thighs", "Quadriceps", "Hamstrings", "Calves", "Shins", "Glutes", "Gluteus Medius", "Hip Flexors",
  "Inner Thighs (Adductors)", "Outer Thighs", "Abductors", "IT Band", "Ankles", "Knees", "Feet", "Groin", "Piriformis",
  "Psoas", "Outer Hips",
];
const UPPER_BODY = [
  "Shoulders", "Arms", "Chest", "Upper Back", "Triceps", "Biceps", "Forearms", "Wrists", "Wrist Flexors",
  "Latissimus Dorsi", "Rhomboids", "Rotator Cuff",
];
const CORE = ["Core", "Abdominals", "Obliques", "Rectus Abdominis", "Transverse Abdominis", "Intercostals"];
const BACK = ["Back", "Upper Back", "Lower Back", "Spine", "Spinal Erectors", "Latissimus Dorsi", "Rhomboids", "Quadratus Lumborum", "Spinal Rotators"];

const CONCEPTS: Concept[] = [
  // How hard
  { label: "Warm-up", phrases: ["warm up", "warmup", "warming up", "warm", "wake up", "morning", "get moving", "loosen up"], gentle: true, warmUp: true },
  { label: "Gentle", phrases: ["easy", "gentle", "simple", "basic", "light", "soft", "slow", "low impact", "not too hard", "not hard", "beginner friendly"], gentle: true },
  { label: "Beginner", phrases: ["beginner", "beginners", "newbie", "novice", "first time", "new to yoga", "starter", "starting out"], level: "Beginner" },
  { label: "Intermediate", phrases: ["intermediate", "medium", "moderate"], level: "Intermediate" },
  { label: "Advanced", phrases: ["advanced", "hard", "harder", "difficult", "challenging", "challenge", "expert", "tough", "intense"], level: "Advanced" },
  {
    label: "Relaxing",
    phrases: [
      "relax", "relaxing", "relaxation", "restorative", "restore", "calm", "calming", "rest", "resting", "restful", "cool down",
      "cooldown", "wind down", "unwind", "sleep", "bedtime", "before bed", "soothing", "recovery", "recover", "stress relief",
      "stress", "anxiety", "chill",
    ],
    rest: true,
  },
  // What for
  {
    label: "Strength",
    phrases: ["strength", "strengthen", "strengthening", "strong", "stronger", "power", "build strength", "toning", "tone"],
    // Most benefits mention strengthening something, so it's the poses that take effort
    categories: ["Standing", "Core", "Arm Balance", "Balance"],
    benefits: ["strength"],
    notFirst: ["Restorative", "Seated", "Forward Bend", "Prone"],
  },
  { label: "Stretch", phrases: ["stretch", "stretching", "stretchy", "flexibility", "flexible", "loosen", "lengthen"], benefits: ["stretch", "lengthen", "flexib"] },
  { label: "Posture", phrases: ["posture", "slouching", "desk"], benefits: ["posture"], muscles: ["Spine", "Upper Back", "Spinal Erectors"] },
  // Shape
  { label: "Balance", phrases: ["balance", "balancing", "one leg", "one legged", "stability", "steady"], categories: ["Balance"] },
  { label: "Arm balance", phrases: ["arm balance", "arm balancing", "hand balance", "hand balancing"], categories: ["Arm Balance"] },
  { label: "Inversion", phrases: ["inversion", "invert", "inverted", "upside down"], categories: ["Inversion"] },
  { label: "Twist", phrases: ["twist", "twisting", "twisted", "revolved", "rotation", "rotate", "detox"], categories: ["Twist"] },
  { label: "Backbend", phrases: ["backbend", "back bend", "back bending", "heart opener", "heart opening"], categories: ["Backbend"] },
  { label: "Forward fold", phrases: ["forward bend", "forward fold", "forward folding", "fold", "folding"], categories: ["Forward Bend"] },
  { label: "Hip opener", phrases: ["hip opener", "hip opening", "open hip", "opening hip", "tight hip"], categories: ["Hip Opener"], muscles: ["Hips", "Hip Flexors", "Groin", "Piriformis", "Outer Hips"] },
  { label: "Standing", phrases: ["standing", "on your feet", "stand"], categories: ["Standing"] },
  { label: "Seated", phrases: ["seated", "sitting", "sit", "chair yoga"], categories: ["Seated"] },
  { label: "On your belly", phrases: ["prone", "on your belly", "on my belly", "on the belly", "on your stomach", "on my stomach", "face down"], categories: ["Prone"] },
  {
    label: "On your back",
    phrases: ["supine", "on your back", "on my back", "on the back", "lying down", "lie down", "laying down", "reclined", "reclining"],
    names: ["reclin", "supine", "supta", "lying", "corpse", "savasana", "bridge", "happy", "wind", "wall"],
  },
  { label: "Bind", phrases: ["bind", "binding", "bound"], categories: ["Bind"] },
  // Body
  { label: "Core", phrases: ["core", "abs", "ab", "abdominal", "abdominals", "stomach", "tummy", "belly", "midsection", "six pack"], categories: ["Core"], muscles: CORE },
  { label: "Obliques", phrases: ["oblique", "side body", "waist", "love handle"], muscles: ["Obliques", "Intercostals"] },
  {
    label: "Upper body",
    phrases: ["upper body", "upper half"],
    muscles: UPPER_BODY,
    // Holding the body up on the arms works the whole upper body, though the library lists Core first
    fully: { categories: ["Arm Balance"], names: ["plank", "chaturanga", "dolphin"] },
  },
  { label: "Legs", phrases: ["leg", "lower body", "lower half", "leg day"], muscles: LEGS },
  {
    label: "Arms",
    phrases: ["arm", "bicep", "tricep", "forearm"],
    muscles: ["Arms", "Triceps", "Biceps", "Forearms"],
    fully: { categories: ["Arm Balance"], names: ["plank", "chaturanga", "dolphin"] },
  },
  { label: "Shoulders", phrases: ["shoulder", "rotator cuff", "delt", "delts"], muscles: ["Shoulders", "Rotator Cuff"] },
  { label: "Wrists", phrases: ["wrist"], muscles: ["Wrists", "Wrist Flexors", "Forearms"] },
  { label: "Chest", phrases: ["chest", "chest opener", "pec", "pecs"], categories: ["Chest"], muscles: ["Chest"] },
  { label: "Back", phrases: ["back"], muscles: BACK },
  { label: "Lower back", phrases: ["lower back", "low back", "lumbar"], muscles: ["Lower Back", "Spinal Erectors", "Quadratus Lumborum"] },
  { label: "Upper back", phrases: ["upper back", "lat", "lats", "rhomboid"], muscles: ["Upper Back", "Rhomboids", "Latissimus Dorsi"] },
  { label: "Spine", phrases: ["spine", "spinal"], muscles: ["Spine", "Spinal Erectors", "Spinal Rotators"] },
  { label: "Neck", phrases: ["neck", "throat"], muscles: ["Neck", "Neck Stabilizers", "Throat"] },
  { label: "Hips", phrases: ["hip"], categories: ["Hip Opener"], muscles: ["Hips", "Hip Flexors", "Outer Hips", "Piriformis", "Psoas", "Groin"] },
  { label: "Hip flexors", phrases: ["hip flexor", "psoas"], muscles: ["Hip Flexors", "Psoas"] },
  { label: "Glutes", phrases: ["glute", "gluteus", "butt", "buttock", "booty", "bum"], muscles: ["Glutes", "Gluteus Medius", "Piriformis"] },
  { label: "Hamstrings", phrases: ["hamstring", "back of leg", "back of thigh"], muscles: ["Hamstrings"] },
  { label: "Quads", phrases: ["quad", "quadricep", "quadriceps", "front of thigh"], muscles: ["Quadriceps", "Thighs"] },
  { label: "Thighs", phrases: ["thigh"], muscles: ["Thighs", "Quadriceps", "Hamstrings", "Inner Thighs (Adductors)", "Outer Thighs"] },
  { label: "Inner thighs", phrases: ["inner thigh", "adductor", "groin"], muscles: ["Inner Thighs (Adductors)", "Groin"] },
  { label: "Calves and shins", phrases: ["calf", "calves", "shin", "lower leg"], muscles: ["Calves", "Shins", "Ankles"] },
  { label: "Feet and ankles", phrases: ["foot", "feet", "ankle", "toe"], muscles: ["Feet", "Ankles", "Shins"] },
  { label: "Knees", phrases: ["knee"], muscles: ["Knees", "Quadriceps"] },
  { label: "Full body", phrases: ["full body", "whole body", "total body", "everything"], muscles: ["Full Body", ...CORE, ...LEGS, ...UPPER_BODY] },
];

/** Words that say nothing about which poses, made singular as searches are */
const FILLER = new Set([
  "pose", "asana", "yoga", "for", "the", "a", "an", "and", "or", "to", "of", "in",
  "on", "with", "my", "me", "i", "im", "some", "any", "good", "best", "great", "nice", "show", "find", "give", "want",
  "need", "looking", "help", "helps", "that", "which", "exercise", "exercises", "movement", "movements", "move", "moves",
  "workout", "workouts", "routine", "routines", "sequence", "things", "stuff", "do", "can", "could", "please", "like",
  "really", "very", "work", "works", "working", "target", "targeting", "targets", "area", "areas", "part", "muscle",
  "muscles", "body", "train", "training", "focus", "focused", "focusing", "is", "are", "be", "it", "your", "you", "into",
  "at", "from", "up", "down", "out", "get", "make", "more", "less", "something", "anything", "kind", "type", "types",
  "position", "positions", "practice", "practise", "class", "flow", "flows",
].map(singular));

/** Categories where a pose takes real effort or holds on one point, when they come first */
const STRENUOUS_FIRST = ["Arm Balance", "Inversion", "Balance"];
/** Categories that come with resting or steady positions, when they come first */
const STEADY_FIRST = ["Restorative", "Seated", "Standing", "Forward Bend", "Prone", "Hip Opener"];

/** Lowercase words without accents or punctuation, each one singular: "Runner's Lunges" → ["runners", "lunge"] */
export function words(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(singular);
}

function singular(word: string): string {
  if (word.length <= 3 || word.endsWith("ss") || word.endsWith("us") || word.endsWith("is")) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|x)es$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

/** The root of a word, so "digestion" finds "digestive" and "lunging" finds "lunge" */
function root(word: string): string {
  const stripped = word.replace(/(ations?|ions?|ive|ing|ed|ly|ness|ity)$/, "");
  return stripped.length >= 4 ? stripped : word;
}

/** Each concept under each of its phrases, as words, longest first */
const PHRASES = CONCEPTS.flatMap((concept) => concept.phrases.map((phrase) => ({ words: words(phrase), concept })))
  .sort((a, b) => b.words.length - a.words.length);

/** What a search asks for: the concepts in it, the words left that aren't filler, and every word that isn't */
interface Understanding {
  concepts: Concept[];
  rest: string[];
  typed: string[];
}

function understand(query: string): Understanding {
  const queryWords = words(query);
  const concepts: Concept[] = [];
  const rest: string[] = [];
  for (let i = 0; i < queryWords.length; ) {
    const found = PHRASES.find((p) => p.words.every((w, j) => queryWords[i + j] === w));
    if (found) {
      if (!concepts.includes(found.concept)) concepts.push(found.concept);
      i += found.words.length;
      continue;
    }
    const word = queryWords[i];
    if (!FILLER.has(word) && word.length > 2 && !/^\d+$/.test(word)) rest.push(word);
    i += 1;
  }
  return { concepts, rest, typed: queryWords.filter((word) => !FILLER.has(word) && word.length > 2) };
}

interface Text {
  names: string[];
  variations: string[];
  benefit: string[];
  labels: string[];
}

const textCache = new Map<string, Text>();

function textOf(pose: Pose): Text {
  const cached = textCache.get(pose.id);
  if (cached) return cached;
  const text = {
    names: words(`${pose.nameEnglish} ${pose.nameSanskrit}`),
    variations: words(pose.variations.join(" ")),
    benefit: words(pose.benefit),
    labels: words([...pose.categories, ...pose.muscleGroups].join(" ")),
  };
  textCache.set(pose.id, text);
  return text;
}

const mentions = (text: string[], word: string) => {
  const start = root(word);
  return text.some((w) => w.startsWith(start));
};

/** How a pose is steady: a beginner pose, not one that takes real effort unless templates start or end with it */
function isGentle(pose: Pose) {
  if (pose.difficulty !== "Beginner") return false;
  const strenuous = STRENUOUS_FIRST.includes(pose.categories[0]) || pose.categories.includes("Bind");
  return !strenuous || (WARM_UP[pose.id] ?? 0) + (REST[pose.id] ?? 0) > 0;
}

/** How well a pose fits a concept; undefined when it doesn't */
function fit(concept: Concept, pose: Pose): number | undefined {
  if (concept.level && pose.difficulty !== concept.level) return undefined;
  if (concept.level) return 0;

  if (concept.gentle) {
    if (!isGentle(pose)) return undefined;
    const warmUps = Math.min(WARM_UP[pose.id] ?? 0, 8);
    if (concept.warmUp) {
      // Warming up is moving; lying still comes at the end
      if (pose.categories[0] === "Restorative" && !warmUps) return undefined;
      return 1 + warmUps * 0.3;
    }
    return 1 + (STEADY_FIRST.includes(pose.categories[0]) ? 0.3 : 0) + Math.min(warmUps + (REST[pose.id] ?? 0), 6) * 0.15;
  }

  if (concept.rest) {
    const rests = Math.min(REST[pose.id] ?? 0, 8);
    const restorative = pose.categories.indexOf("Restorative");
    if (pose.difficulty === "Advanced" || (restorative < 0 && !rests)) return undefined;
    return 1 + (restorative === 0 ? 1 : restorative > 0 ? 0.5 : 0) + rests * 0.25;
  }

  if (concept.notFirst?.includes(pose.categories[0])) return undefined;
  let score = 0;
  let found = false;
  if (concept.categories) {
    const index = Math.min(...concept.categories.map((c) => pose.categories.indexOf(c)).filter((i) => i >= 0));
    if (Number.isFinite(index)) {
      found = true;
      score += index === 0 ? 1 : 0.6;
    }
  }
  if (concept.muscles) {
    // A pose's first muscles are the ones it works most
    pose.muscleGroups.slice(0, 3).forEach((muscle, index) => {
      if (concept.muscles!.includes(muscle)) {
        found = true;
        score += 1 / (1 + index);
      }
    });
  }
  const { fully } = concept;
  if (fully && (fully.categories.some((c) => pose.categories.includes(c)) || fully.names.some((name) => mentions(textOf(pose).names, name)))) {
    found = true;
    score = Math.max(score, 1 + 1 / 2 + 1 / 3);
  }
  if (concept.names && concept.names.some((name) => mentions(textOf(pose).names, name))) {
    found = true;
    score += 1;
  }
  if (concept.benefits && concept.benefits.some((b) => mentions(textOf(pose).benefit, b))) {
    found = true;
    score += 0.5;
  }
  return found ? score : undefined;
}

interface FoundPoses {
  /** What the search was taken to mean, to show above the poses */
  meaning: string[];
  poses: Pose[];
}

/**
 * A search's poses in two groups: by name, and for what it asks for. When every word was understood ("easy core"),
 * the search isn't for a pose's name, so names count only as typed, and the poses for it come first
 */
export function searchAll(query: string, poses: Pose[]) {
  const understanding = understand(query);
  const understood = understanding.concepts.length > 0 && !understanding.rest.length;
  let byName = searchPoses(query, poses, { typos: !understood });
  const found = findPoses(understanding, poses);
  let forSearch = found?.poses ?? [];
  const foundFirst = forSearch.length > 0 && (understood || !byName.length);
  if (foundFirst) {
    const shown = new Set(forSearch.map((pose) => pose.id));
    byName = byName.filter((pose) => !shown.has(pose.id));
  } else {
    const shown = new Set(byName.map((pose) => pose.id));
    forSearch = forSearch.filter((pose) => !shown.has(pose.id));
  }
  return { byName, found: forSearch, meaning: found?.meaning ?? [], foundFirst };
}

/**
 * Poses for what a search asks for, best first; undefined when it asks for nothing beyond names, or finds nothing.
 * Every concept must fit a pose, falling back to any of them when no pose fits all; the levels always do. Words left
 * over count for poses that mention them, and on their own find poses whose variations, benefits or labels mention
 * them all
 */
function findPoses({ concepts, rest, typed }: Understanding, poses: Pose[]): FoundPoses | undefined {
  if (!concepts.length && !rest.length) return undefined;

  const extra = (pose: Pose) => {
    const text = textOf(pose);
    return rest.reduce((sum, word) =>
      sum + (mentions(text.names, word) ? 0.8 : mentions(text.variations, word) ? 0.6 : mentions(text.benefit, word) || mentions(text.labels, word) ? 0.4 : 0), 0);
  };

  let scored: { pose: Pose; score: number }[];
  if (!concepts.length) {
    scored = poses.flatMap((pose) => {
      const text = textOf(pose);
      const all = rest.every((word) => mentions(text.names, word) || mentions(text.variations, word) || mentions(text.benefit, word) || mentions(text.labels, word));
      return all ? [{ pose, score: extra(pose) }] : [];
    });
  } else {
    const required = concepts.filter((c) => c.level || c.gentle || c.rest);
    const others = concepts.filter((c) => !required.includes(c));
    const score = (pose: Pose, needAll: boolean) => {
      let total = 0;
      for (const concept of required) {
        const s = fit(concept, pose);
        if (s === undefined) return undefined;
        total += s;
      }
      let matched = 0;
      for (const concept of others) {
        const s = fit(concept, pose);
        if (s === undefined) {
          if (needAll) return undefined;
          continue;
        }
        matched += 1;
        total += s;
      }
      if (others.length && !matched) return undefined;
      // The poses templates use most are the ones people expect: up to half as good again
      total *= 1 + Math.min(USES[pose.id] ?? 0, 5) * 0.1;
      // Fitting more of what was asked comes first, then having its words in the name ("easy pose")
      const named = typed.filter((word) => textOf(pose).names.includes(word)).length;
      return total + matched * 10 + named * 0.5 + extra(pose);
    };
    const rank = (needAll: boolean) => poses.flatMap((pose) => {
      const s = score(pose, needAll);
      return s === undefined ? [] : [{ pose, score: s }];
    });
    scored = rank(true);
    if (!scored.length && others.length > 1) scored = rank(false);
  }

  if (!scored.length) return undefined;
  const level = { Beginner: 0, Intermediate: 1, Advanced: 2 };
  return {
    meaning: [...concepts.map((c) => c.label), ...rest.map((word) => `“${word}”`)],
    poses: scored
      // Among equally good fits, easier poses first; then by id, whatever order the poses came in, as in the app
      .sort((a, b) => b.score - a.score || level[a.pose.difficulty] - level[b.pose.difficulty] || (a.pose.id < b.pose.id ? -1 : a.pose.id > b.pose.id ? 1 : 0))
      .map((s) => s.pose),
  };
}

/** How many of YogaGeek's templates open with each pose, in their first or warm-up section */
const WARM_UP: Record<string, number> = {
  "cat-cow-flow": 26, "downward-facing-dog": 19, "child-pose": 9, "mountain-pose": 7, "easy-pose-with-side-bend": 7,
  "easy-pose": 7, "low-lunge": 7, "tabletop-pose": 6, "bird-dog-pose": 6, "plank-pose": 5,
  "easy-pose-with-a-twist": 4, "standing-forward-fold": 4, "chair-pose": 4, "thread-the-needle-pose": 4,
  "wind-relieving-pose": 3, "supine-spinal-twist": 3, "arms-overhead": 3, "thread-needle-flow": 3,
  "seated-cat-cow": 3, "bird-dog-knee-to-elbow-flow": 3, "standing-hand-to-knee-pose": 3,
  "standing-spinal-twist-pose": 2, "triangle-pose": 2, "seated-forward-fold": 2, "knee-to-nose-plank": 2,
  "three-legged-dog": 2, "cobra-pose": 2, "half-cobra-on-forearms": 2, "dangling-pose": 2, "half-pyramid-pose": 2,
  "eagle-arms-only": 2, "standing-side-stretch": 1, "bent-knee-downward-dog": 1, "warrior-i": 1, "warrior-ii": 1,
  "corpse-pose": 1, "dynamic-side-lunges": 1, "swaying-palm-tree-pose": 1, "low-lunge-half-split-flow": 1,
  "goddess-pose": 1, "toe-squat-pose": 1, "ankle-stretch-pose": 1, "half-forward-fold-with-hands-on-shins": 1,
  "four-limbed-staff-pose": 1, "upward-facing-dog": 1, "lizard-pose-with-quad-stretch-(grabbing-back-foot)": 1,
  "melting-heart-pose": 1, "dolphin-pose": 1, "dolphin-plank-pose": 1, "reclined-bound-angle-crunches": 1,
  "half-plank-on-knees": 1, "half-boat-bent-knee": 1, "half-side-plank-on-knee": 1, "garland-pose": 1,
  "lizard-pose-with-back-knee-down": 1, "wide-angle-seated-forward-bend": 1, "butterfly-pose": 1,
  "head-to-knee-forward-bend": 1, "runners-lunge": 1, "seated-mountain-pose": 1,
  "wide-legged-forward-fold-c-(prasarita-padottanasana-c)": 1, "standing-baby-backbend-cactus": 1,
  "standing-bow-prep": 1, "eagle-legs-only": 1, "tree-pose-with-hands-in-prayer-at-chest": 1, "one-leg-mountain": 1,
  "heels-lifted": 1, "high-lunge": 1, "happy-baby-pose": 1, "caterpillar-pose": 1,
  "supported-caterpillar-(with-bolster-under-torso)": 1, "sphinx-with-bolster": 1,
  "child's-pose-with-bolster-support": 1, "half-split-pose": 1, "supported-side-lunge-(hands-on-blocks)": 1,
  "wide-legged-forward-fold": 1,
};

/** How many of YogaGeek's templates rest in each pose: in a closing section, or anywhere in a wind-down one */
const REST: Record<string, number> = {
  "child-pose": 15, "supine-spinal-twist": 14, "corpse-pose": 14, "legs-up-the-wall": 6, "wind-relieving-pose": 5,
  "happy-baby-pose": 5, "standing-forward-fold": 4, "butterfly-pose": 4, "figure-four-stretch-supine": 4,
  "reclining-big-toe-pose": 4, "thread-the-needle-pose": 4, "seated-forward-fold": 4, "mountain-pose": 3,
  "bridge-pose": 3, "melting-heart-pose": 3, "easy-pose-with-side-bend": 3, "half-split-pose": 3, "low-lunge": 3,
  "downward-facing-dog": 3, "wide-legged-forward-fold": 2, "reclined-bound-angle-pose": 2,
  "supported-fish-pose-(with-block)": 2, "reclining-twist-pose": 2, "easy-pose": 2, "cat-cow-flow": 2,
  "sleeping-swan-pose": 2, "tree-pose": 1, "chair-pose": 1, "boat-pose": 1, "cobra-pose": 1,
  "reclining-big-toe-pose-ii-leg-to-the-side": 1, "hands-at-heart-center": 1, "easy-pose-with-a-twist": 1,
  "caterpillar-pose": 1, "supported-caterpillar-(with-bolster-under-torso)": 1, "sphinx-with-bolster": 1,
  "child's-pose-with-bolster-support": 1, "supported-bridge-pose": 1, "supported-bound-angle-pose": 1,
  "supported-legs-up-the-wall-pose": 1, "eagle-arms-only": 1, "broken-wing-pose": 1, "dangling-pose": 1,
  "half-pyramid-pose": 1, "runners-lunge": 1, "lizard-pose-with-quad-stretch-(grabbing-back-foot)": 1,
  "supported-side-lunge-(hands-on-blocks)": 1, "triangle-pose": 1, "half-pigeon-pose": 1,
  "head-to-knee-forward-bend": 1, "half-cobra-on-forearms": 1,
};

/** How many of YogaGeek's templates use each pose, anywhere in them */
const USES: Record<string, number> = {
  "cat-cow-flow": 28, "downward-facing-dog": 23, "child-pose": 21, "supine-spinal-twist": 19, "corpse-pose": 18,
  "low-lunge": 16, "chair-pose": 14, "mountain-pose": 14, "standing-forward-fold": 13, "tree-pose": 10,
  "arms-overhead": 8, "half-split-pose": 8, "plank-pose": 8, "warrior-iii": 8, "bird-dog-pose": 7, "boat-pose": 7,
  "bridge-pose": 7, "butterfly-pose": 7, "easy-pose": 7, "easy-pose-with-side-bend": 7, "happy-baby-pose": 7,
  "seated-forward-fold": 7, "wind-relieving-pose": 7, "garland-pose": 6, "half-cobra-on-forearms": 6,
  "legs-up-the-wall": 6, "reclining-big-toe-pose": 6, "standing-hand-to-knee-pose": 6, "tabletop-pose": 6,
  "triangle-pose": 6, "warrior-ii": 6, "dangling-pose": 5, "dolphin-plank-pose": 5, "figure-four-stretch-supine": 5,
  "goddess-pose": 5, "melting-heart-pose": 5, "thread-needle-flow": 5, "thread-the-needle-pose": 5, "eagle-pose": 4,
  "easy-pose-with-a-twist": 4, "half-pigeon-pose": 4, "high-lunge": 4, "runners-lunge": 4, "side-plank-pose": 4,
  "standing-spinal-twist-pose": 4, "warrior-i": 4, "bird-dog-knee-to-elbow-flow": 3, "cobra-pose": 3,
  "dancers-pose": 3, "half-forward-fold-with-hands-on-shins": 3, "half-locust-pose": 3,
  "half-moon-pose-(ardha-chandrasana)": 3, "knee-to-nose-plank": 3, "locust-pose": 3, "reverse-warrior": 3,
  "revolved-chair-pose": 3, "seated-cat-cow": 3, "sleeping-swan-pose": 3, "standing-side-stretch": 3,
  "baby-cobra-pose": 2, "bow-pose": 2, "dynamic-side-lunges": 2, "eagle-arms-only": 2, "extended-side-angle": 2,
  "four-limbed-staff-pose": 2, "half-pyramid-pose": 2, "hands-at-heart-center": 2, "head-to-knee-forward-bend": 2,
  "lizard-pose": 2, "lizard-pose-with-quad-stretch-(grabbing-back-foot)": 2, "low-lunge-half-split-flow": 2,
  "low-lunge-with-backbend": 2, "reclined-bound-angle-pose": 2, "reclining-twist-pose": 2,
  "standing-baby-backbend-cactus": 2, "standing-bow-prep": 2, "supported-fish-pose-(with-block)": 2,
  "three-legged-dog": 2, "wide-legged-forward-fold": 2, "ankle-stretch-pose": 1, "baby-cobra-hands-lifted": 1,
  "baby-crow-pose": 1, "bent-knee-downward-dog": 1, "bent-knee-forward-fold": 1, "bent-knee-upward-plank-variation": 1,
  "bound-headstand": 1, "broken-wing-pose": 1, "camel-pose": 1, "caterpillar-pose": 1,
  "child's-pose-with-bolster-support": 1, "cow-face-pose": 1, "crow-pose": 1, "dolphin-pose": 1, "eagle-legs-only": 1,
  "fire-log-pose": 1, "five-pointed-star-pose": 1, "forearm-side-plank": 1, "frog-pose": 1,
  "full-wheel-pose-(chakrasana)": 1, "half-boat-bent-knee": 1, "half-boat-pose": 1, "half-headstand": 1,
  "half-headstand-tuck": 1, "half-plank-on-knees": 1, "half-side-plank-on-knee": 1, "half-upward-bow-pose": 1,
  "heels-lifted": 1, "lizard-pose-with-back-knee-down": 1, "one-leg-mountain": 1, "one-legged-plank": 1,
  "one-legged-seated-forward-fold": 1, "palm-tree-pose": 1, "reclined-bound-angle-crunches": 1,
  "reclining-big-toe-pose-ii-leg-to-the-side": 1, "revolved-boat-pose-with-bent-knees": 1, "seated-mountain-pose": 1,
  "sphinx-with-bolster": 1, "standing-split-pose": 1, "supported-bound-angle-pose": 1, "supported-bridge-pose": 1,
  "supported-caterpillar-(with-bolster-under-torso)": 1, "supported-legs-up-the-wall-pose": 1,
  "supported-side-lunge-(hands-on-blocks)": 1, "swaying-palm-tree-pose": 1, "toe-squat-pose": 1,
  "tree-pose-with-hands-in-prayer-at-chest": 1, "twisted-lizard-pose": 1, "upward-facing-dog": 1,
  "upward-plank-pose": 1, "wide-angle-seated-forward-bend": 1,
  "wide-legged-forward-fold-c-(prasarita-padottanasana-c)": 1,
};
