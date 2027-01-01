// A sequence for what someone searched for ("easy core"), made of YogaGeek's templates, which are reviewed: whole
// sections only, never a pose swapped. It starts from the template with the section that fits the search best, as
// that template has it, and for a longer practice adds other templates' middle sections that fit between its first
// and last, only where a template already moves between the poses either side of each join. The same as the app's
// SearchSequence. A pose's page makes one the same way, from the templates that have the pose
import type { Pose, SequenceTemplate, TemplateSection } from "./models";
import { searchAll, words } from "./poseFinder";

/** About how long the sequence can be, in minutes */
export const SEQUENCE_LENGTHS = [10, 15, 20, 30, 45, 60];

/**
 * The id a sequence for a search has in place of a template's, as in /templates/for-search?q=easy%20core, or one made
 * with a pose, /templates/for-search?pose=warrior-ii
 */
export const SEARCH_SEQUENCE_ID = "for-search";

/** How far from the length asked for a sequence can come out, in seconds */
const SLACK = 90;

/** Unless a length is asked for, as long as the template fitting best, within these, in seconds */
const SHORTEST = 5 * 60;
const LONGEST = 20 * 60;

/** The templates' goals that suit what a search was taken to mean */
const GOALS: Record<string, string[]> = {
  Core: ["Core Strength"], Obliques: ["Core Strength"], Balance: ["Balance & Focus"],
  Relaxing: ["Wind Down"], "Warm-up": ["Warm-Up", "Morning Stretch"],
  Shoulders: ["Shoulders & Chest"], Chest: ["Shoulders & Chest"], "Upper body": ["Shoulders & Chest"],
  "Hip opener": ["Hips & Hamstrings"], Hips: ["Hips & Hamstrings"], "Hip flexors": ["Hips & Hamstrings"], Hamstrings: ["Hips & Hamstrings"],
  Back: ["Back & Posture"], "Lower back": ["Back & Posture"], "Upper back": ["Back & Posture"], Spine: ["Back & Posture"],
  Posture: ["Back & Posture"], "Full body": ["Full Body Flow"],
};

interface Part {
  template: SequenceTemplate;
  index: number;
  section: TemplateSection;
  /**
   * How well the section fits the search: its poses' weight over the square root of how many it has, so one with more
   * of the poses found fits better, and one with more poses besides them less
   */
  fit: number;
  /** Its fit, more in a template for what the search asks for, less in one harder than it asks for */
  score: number;
  /** Whether it's there for the search, rather than to lead into it or out of it */
  focus: boolean;
}

/**
 * The sequence for a search typed in Explore, of about `minutes` or as long as the template fitting it best (5 to 20
 * minutes), or undefined when no template has its poses
 */
export function sequenceForQuery(query: string, poses: Pose[], templates: SequenceTemplate[], minutes?: number) {
  const { byName, found, meaning, foundFirst } = searchAll(query, poses);
  return sequenceForSearch(query, meaning, foundFirst ? [...found, ...byName] : [...byName, ...found], templates, minutes);
}

/**
 * The sequence made with a pose, from the templates that have it, of about `minutes` or as long as the one fitting
 * best (5 to 20 minutes), or undefined when no template has the pose
 */
export function sequenceForPose(pose: Pose, templates: SequenceTemplate[], minutes?: number) {
  const made = compose([], [pose], templates, minutes);
  return made && sequenceOf(made, flowNamed(pose.nameEnglish), `Made with ${pose.nameEnglish}`);
}

/** The lengths a sequence for a search or a pose can come out at, shortest first, each with the length to ask for */
export function sequenceLengths(make: (minutes?: number) => SequenceTemplate | undefined) {
  const lengths: { asked?: number; minutes: number }[] = [];
  for (const asked of [undefined, ...SEQUENCE_LENGTHS]) {
    const sequence = make(asked);
    if (sequence && !lengths.some((length) => length.minutes === sequence.minutes)) lengths.push({ asked, minutes: sequence.minutes });
  }
  return lengths.sort((a, b) => a.minutes - b.minutes);
}

/**
 * A sequence of about `minutes`, or as long as the template fitting best (5 to 20 minutes), for a search's poses (best first) and what
 * it was taken to mean, or undefined when no template section has any of the poses
 */
export function sequenceForSearch(query: string, meaning: string[], found: Pose[], templates: SequenceTemplate[], minutes?: number) {
  const made = compose(meaning, found, templates, minutes);
  return made && sequenceOf(made, searchName(query, meaning, found, made.parts), `Made for “${query.trim()}”`);
}

/** The template sections making the sequence for poses found (best first) and what they were found for */
function compose(meaning: string[], found: Pose[], templates: SequenceTemplate[], minutes?: number) {
  // The first pose found counts 1, the 11th a half, the 31st a quarter
  const weight = new Map<string, number>();
  found.forEach((pose, rank) => {
    if (!weight.has(pose.id)) weight.set(pose.id, 1 / (1 + rank / 10));
  });
  const library = [...templates].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const moves = transitions(library);
  const ease = levelFit(meaning);
  const goals = meaning.flatMap((label) => GOALS[label] ?? []);
  const suits = (template: SequenceTemplate) => ease(template.level) * (goals.includes(template.goal) ? 1.5 : 1);
  const all: Part[] = library.flatMap((template) => template.sections.map((section, index) => {
    const fit = section.poses.reduce((sum, entry) => sum + (weight.get(entry.poseId) ?? 0), 0) / Math.sqrt(section.poses.length);
    return { template, index, section, fit, score: fit * suits(template), focus: false };
  }));
  // Fitting best first; then the template that comes first, and the earlier section
  const byScore = (a: Part, b: Part) => b.score - a.score || library.indexOf(a.template) - library.indexOf(b.template) || a.index - b.index;
  const fitting = all.filter((part) => part.score > 0).sort(byScore);
  if (!fitting.length) return undefined;
  const length = (template: SequenceTemplate) => template.sections.reduce((sum, section) => sum + section.seconds, 0);
  const target = minutes ? minutes * 60 : Math.min(Math.max(length(fitting[0].template), SHORTEST), LONGEST);
  // Another template's middle sections, one or more in a row as it has them, to add for a longer practice
  const blocks = library.flatMap((template) => {
    const middle = all.filter((part) => part.template === template && part.index > 0 && part.index < template.sections.length - 1);
    return middle.flatMap((_, start) => middle.slice(start).map((__, end) => {
      const run = middle.slice(start, start + end + 1);
      const poses = run.flatMap((part) => part.section.poses);
      const fit = poses.reduce((sum, entry) => sum + (weight.get(entry.poseId) ?? 0), 0) / Math.sqrt(poses.length);
      return { run, poses, seconds: run.reduce((sum, part) => sum + part.section.seconds, 0), score: fit * suits(template) };
    }));
  }).sort((a, b) => b.score - a.score || byScore(a.run[0], b.run[0]) || a.run.length - b.run.length);

  /** A template as it is, around its section that fits best, made about as long as asked */
  const build = (best: Part) => {
    // The sections fitting about as well as the best one are for the search too
    const parts = all.filter((part) => part.template === best.template).map((part) => ({ ...part, focus: part.fit >= best.fit / 2 }));
    const seconds = () => parts.reduce((sum, part) => sum + part.section.seconds, 0);
    // Longer: blocks for the search between the first section and the last, joined where a template makes the same move
    while (seconds() < target - SLACK) {
      const poses = new Set(parts.flatMap((part) => part.section.poses.map((entry) => entry.poseId)));
      const gaps = parts.length > 1 ? parts.slice(1).map((_, index) => index + 1) : [1];
      const next = blocks
        .filter((block) =>
          // Fitting the search at least half as well as the section that fits best
          block.score >= fitting[0].score / 2
          && block.poses.length >= 3
          && seconds() + block.seconds <= target + SLACK
          && !block.run.some((part) => parts.some((p) => p.template === part.template && p.index === part.index))
          // A pose again at most
          && block.poses.filter((entry) => poses.has(entry.poseId)).length <= 1)
        .flatMap((block) => gaps
          .filter((gap) => flows(parts[gap - 1].section, block.run[0].section, moves) && flows(block.run[block.run.length - 1].section, parts[gap]?.section, moves))
          .map((gap) => ({ block, gap })))[0];
      if (!next) break;
      parts.splice(next.gap, 0, ...next.block.run.map((part) => ({ ...part, focus: true })));
    }
    // Shorter: without sections that aren't for the search, where the ones either side flow into each other; the
    // first and last stay, to start and finish as the template does
    while (seconds() > target + SLACK) {
      const dropping = parts
        .map((part, index) => ({ part, index }))
        .filter(({ part, index }) => index > 0 && index < parts.length - 1 && !part.focus && flows(parts[index - 1].section, parts[index + 1].section, moves))
        .sort((a, b) => a.part.fit - b.part.fit || a.index - b.index)[0];
      if (!dropping) break;
      parts.splice(dropping.index, 1);
    }
    return { best, parts, seconds: seconds() };
  };

  // How well a whole template fits: the average weight of its poses
  const whole = new Map(library.map((template) => {
    const entries = template.sections.flatMap((section) => section.poses);
    return [template, entries.reduce((sum, entry) => sum + (weight.get(entry.poseId) ?? 0), 0) / entries.length * suits(template)];
  }));
  const wholeBest = Math.max(...whole.values());
  // Templates whose best section fits nearly as well as the best of all, or, like a long flow with a part for the
  // search, whose best section fits fairly well and which fit the search as a whole too
  const leads = fitting.filter((part, index) =>
    fitting.findIndex((p) => p.template === part.template) === index
    && (part.score >= fitting[0].score * 0.6 || (part.score >= fitting[0].score * 0.3 && whole.get(part.template)! >= wholeBest * 0.2)));
  // Of those, the one fitting best for how close it comes to the length: one a quarter of the length or less counts a
  // quarter, so for a long practice a long flow that fits less wins over a short template that fits more
  const value = (option: ReturnType<typeof build>) => option.best.score * (1 - Math.min(Math.abs(option.seconds - target) / target, 0.75));
  const options = leads.map(build);
  // Unless a length was asked for, one 5 to 20 minutes long when a template makes one
  const within = minutes ? options : options.filter((option) => option.seconds >= SHORTEST - SLACK && option.seconds <= LONGEST + SLACK);
  return (within.length ? within : options).reduce((chosen, option) => value(option) > value(chosen) ? option : chosen);
}

/** The sequence of the sections made, as a template's page shows it */
function sequenceOf({ best, parts, seconds }: { best: Part; parts: Part[]; seconds: number }, name: string, made: string): SequenceTemplate {
  const used = parts.map((part) => part.template).filter((template, index, list) => list.indexOf(template) === index);
  const levels = ["Beginner", "All levels", "Intermediate", "Advanced"];
  const level = used.every((template) => template.level === best.template.level)
    ? best.template.level
    : used.map((template) => template.level).sort((a, b) => levels.indexOf(b) - levels.indexOf(a))[0];
  return {
    id: SEARCH_SEQUENCE_ID,
    name,
    description: `${made} from YogaGeek's templates, a whole section at a time: ${sources(parts)}.`,
    goal: best.template.goal,
    // To the nearest 5, as templates have it: "about 15 minutes" for 17
    minutes: Math.max(5, Math.round(seconds / 300) * 5),
    level,
    sections: parts.map((part) => part.section),
    order: 0,
    published: true,
  };
}

/**
 * What a sequence for a search is called: what the search was taken to mean, with a word typed partway finished as the
 * poses found have it ("warr" → "Warrior Flow"); for a search matching only names, the first pose found it has
 */
function searchName(query: string, meaning: string[], found: Pose[], parts: Part[]) {
  const titled = (text: string) => text.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  if (!meaning.length) {
    const has = new Set(parts.flatMap((part) => part.section.poses.map((entry) => entry.poseId)));
    const first = found.find((pose) => has.has(pose.id));
    return first ? flowNamed(first.nameEnglish) : `${titled(query.trim())} Flow`;
  }
  const label = (text: string) => {
    const word = text.replace(/[“”]/g, "");
    return (text.startsWith("“") && spelled(word, found)) || titled(word);
  };
  // Once each: "Runner's Lunge", not "Runner's Lunge Lunge"
  const named = meaning.map(label).join(" ").split(" ").filter((word, index, list) => word.toLowerCase() !== list[index - 1]?.toLowerCase());
  return `${named.join(" ")} Flow`;
}

/**
 * A search's word as the poses found have it, from a name with a word it starts, or else from what they are, work or
 * are good for: "warr" → "Warrior", "chil" → "Child's Pose", "hamstr" → "Hamstrings"
 */
function spelled(word: string, found: Pose[]) {
  const texts = [
    (pose: Pose) => pose.nameEnglish,
    (pose: Pose) => [...pose.categories, ...pose.muscleGroups].join(" "),
    (pose: Pose) => pose.variations.join(" "),
    (pose: Pose) => pose.benefit,
  ];
  for (const [kind, text] of texts.entries()) {
    for (const pose of found) {
      const parts = text(pose).split(/[^\p{L}\p{N}'’]+/u).filter(Boolean);
      const index = parts.findIndex((part) => words(part).join("").startsWith(word));
      if (index < 0) continue;
      const spelling = parts[index][0].toUpperCase() + parts[index].slice(1);
      // "Child's" with what it's of
      return kind === 0 && /['’]s$/.test(spelling) && parts[index + 1] ? `${spelling} ${parts[index + 1]}` : spelling;
    }
  }
  return undefined;
}

/** A pose's name, without its notes, as a flow: "Warrior II Flow", and "Cat-Cow Flow" as it is */
function flowNamed(name: string) {
  const plain = name.replace(/\s*\([^)]*\)/g, "").trim();
  return /\bflow$/i.test(plain) ? plain : `${plain} Flow`;
}

/** How a template's level suits the search: as well, unless it's harder than an easy search or one with no level */
function levelFit(meaning: string[]) {
  if (meaning.some((label) => label === "Intermediate" || label === "Advanced")) return () => 1;
  const easy = meaning.some((label) => ["Gentle", "Beginner", "Warm-up", "Relaxing"].includes(label));
  return (level: string) => level === "Intermediate" ? (easy ? 0.4 : 0.85) : level === "Advanced" ? (easy ? 0.2 : 0.7) : 1;
}

/** Every move from one pose to the next in a template, either way round */
function transitions(templates: SequenceTemplate[]) {
  const moves = new Set<string>();
  for (const template of templates) {
    const order = template.sections.flatMap((section) => section.poses.map((entry) => entry.poseId));
    order.slice(1).forEach((pose, index) => {
      if (pose === order[index]) return;
      moves.add(`${order[index]}>${pose}`);
      moves.add(`${pose}>${order[index]}`);
    });
  }
  return moves;
}

/** Whether a section's last pose leads into the next section's first, as some template does */
function flows(from: TemplateSection | undefined, to: TemplateSection | undefined, moves: Set<string>) {
  if (!from || !to) return true;
  return moves.has(`${from.poses[from.poses.length - 1].poseId}>${to.poses[0].poseId}`);
}

/** "Warm Up and Core from Gentle Core, then Rest from Sleep Well" */
function sources(parts: Part[]) {
  const runs: { template: SequenceTemplate; names: string[] }[] = [];
  for (const part of parts) {
    const last = runs[runs.length - 1];
    if (last?.template === part.template) last.names.push(part.section.name);
    else runs.push({ template: part.template, names: [part.section.name] });
  }
  const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0];
  return runs.map((run, index) => `${index ? "then " : ""}${list(run.names)} from ${run.template.name}`).join(", ");
}
