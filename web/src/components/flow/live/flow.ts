import { cuePieces } from "../../../lib/cueMarkdown";
import { displayName, displaySanskrit, type Pose, type PoseEntry, type SequenceTemplate } from "../../../lib/models";
import { entryCues, isOneSided, roundSides, swapSides, type Side } from "../../../lib/sides";
import { spoken } from "../../../lib/speech";
import { effort, facing, mirrored } from "./paths";
import type { Prop } from "./props";
import type { RigPose } from "./rig";

// What she does, says and passes through for any sequence whose poses she knows (poses.json, made by export_lib.py).

type Kind = "stand" | "squat" | "lunge" | "dog" | "knees" | "kneel" | "prone" | "seat" | "supine" | "shoulders" | "arm" | "invert";
type Breath = "in" | "out";

interface LibraryPose {
  /** The figure's pose; a one-sided one works the right side */
  pose: string;
  kind: Kind;
  one?: 1;
  /** Always shown on both sides, one after the other, as its photo shows it */
  both?: 1;
  /** Where she comes back to between two sides, on an inhale */
  center?: string;
  /** The breath she moves in on, and whether the other would do as well */
  breath?: Breath;
  easy?: 1;
  /** Two short things to say while she's in it, for the right side */
  cues?: string[];
  /** A moving pose's positions, each on a breath */
  flow?: [pose: string, breath: Breath, say: string][];
  /** Poses to pass through whichever way she comes in */
  via?: string[];
}
export interface Library {
  poses: Record<string, RigPose>;
  /** Positions she can pass through between poses */
  gates: Record<string, Kind>;
  library: Record<string, LibraryPose>;
  /** What stands or lies with her in a pose: kind, how far left and forward, turn, height */
  props: Record<string, [kind: Prop["kind"], left: number, forward: number, turn: number, height: number][]>;
}

/** One part of a flow: moving into a pose, then holding it, with what's shown and said */
export interface Part {
  /** The poses she goes through, ending in this part's */
  path: RigPose[];
  hold: number;
  number?: number;
  side?: Side;
  round?: number;
  rounds?: number;
  name: string;
  sanskrit?: string;
  cue?: string;
  /** Said as she moves */
  say: string[];
  /** Said once she's nearly there: what to do in the pose, and a breath before the next one */
  tips?: string[];
  props?: Prop[];
}

/** What a flow is made from: a template, or a sequence of the user's own */
export type FlowSource = Pick<SequenceTemplate, "id" | "name"> & { sections: Pick<SequenceTemplate["sections"][number], "poses" | "repetitions" | "switchSides">[] };

interface Stop {
  pose: RigPose;
  kind: Kind;
  part: Omit<Part, "path">;
  via?: RigPose[];
}

const HOLD = 1.6;
/** Poses of these kinds can follow each other without passing through another */
const DIRECT: Partial<Record<Kind, Kind[]>> = {
  stand: ["stand", "squat", "lunge"], squat: ["squat", "stand", "arm", "seat"], lunge: ["lunge", "stand"], dog: ["dog", "knees", "prone"],
  knees: ["knees", "dog", "kneel", "prone"], kneel: ["kneel", "knees"], prone: ["prone", "dog", "knees"], seat: ["seat"], supine: ["supine"], shoulders: ["shoulders"],
  arm: ["arm", "squat"], invert: ["invert"],
};
/** Further ways between the poses she passes through */
const LINKS: [string, string][] = [
  ["fold", "dog"], ["fold", "plank"], ["runner_b", "plank"], ["runner_b", "dog"], ["runner_b", "fold"], ["runner_b_L", "plank"], ["runner_b_L", "dog"], ["runner_b_L", "fold"],
  ["tabletop", "over"], ["tabletop", "side_sit"], ["over", "side_sit"], ["side_sit", "sit"], ["side_sit", "easy"], ["sit", "recline"], ["recline", "knees_up"], ["sit", "easy"], ["squat", "sit"], ["runner_b", "tabletop"], ["runner_b_L", "tabletop"],
];
const LINKED = new Set(LINKS.flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`]));
/** Which poses on the way lead into a kind that isn't reached directly */
const DOORS: Partial<Record<Kind, string[]>> = { lunge: ["runner_b", "runner_b_L", "mountain", "wide"], seat: ["sit", "easy", "side_sit"], supine: ["knees_up", "recline"], shoulders: ["legs_90"], invert: ["dolphin_clasp", "dog"], dog: ["runner_b", "runner_b_L", "fold", "plank", "dog", "tabletop"] };

interface Node {
  name?: string;
  pose: RigPose;
  kind: Kind;
}

/** Whether she can go straight from one to the other */
function straight(a: Node, b: Node) {
  if (a.name && b.name && LINKED.has(`${a.name}>${b.name}`)) return true;
  if (a.name && DOORS[b.kind]?.includes(a.name) && a.kind !== b.kind && !b.name) return true;
  if (b.name && DOORS[a.kind]?.includes(b.name) && a.kind !== b.kind && !a.name) return true;
  // From Downward Dog the shin comes straight forward into a pigeon, and back again
  const [dog, low] = a.kind === "dog" ? [a, b] : [b, a];
  if (dog.kind === "dog" && low.kind === "lunge" && !low.name && low.pose.hip[2] < 0.2) return true;
  if (!DIRECT[a.kind]?.includes(b.kind)) return false;
  const feet = Math.max(gap(a.pose.footL, b.pose.footL), gap(a.pose.footR, b.pose.footR));
  // A lunge's feet don't trade places in one go
  if (a.kind === "lunge" && b.kind === "lunge") return feet < 0.7;
  return true;
}
const far3 = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const gap = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The easiest way from one pose to another, through as few others as it takes */
function route(from: Node, to: Node, gates: Node[]): RigPose[] {
  const nodes = [from, ...gates, to];
  const cost = nodes.map((_, i) => (i ? Infinity : 0));
  const before = nodes.map(() => -1);
  const open = new Set(nodes.keys());
  while (open.size) {
    const at = [...open].reduce((a, b) => (cost[b] < cost[a] ? b : a));
    open.delete(at);
    if (at === nodes.length - 1 || cost[at] === Infinity) break;
    for (const next of open) {
      if (!straight(nodes[at], nodes[next])) continue;
      const through = cost[at] + 0.45 + effort(nodes[at].pose, nodes[next].pose);
      if (through < cost[next]) {
        cost[next] = through;
        before[next] = at;
      }
    }
  }
  const path: RigPose[] = [];
  for (let at = nodes.length - 1; at > 0; at = before[at]) path.unshift(nodes[at].pose);
  return path;
}

/** Where a foot is along the way she faces, in front of her hips (+) or behind */
const ahead = (pose: RigPose, foot: number[]) => {
  const face = (pose.face * Math.PI) / 180;
  return (foot[0] - pose.hip[0]) * Math.sin(face) - (foot[1] - pose.hip[1]) * Math.cos(face);
};

/**
 * With her hands down, a foot comes forward from behind (or goes back) through a tucked knee, her hips over her hands,
 * as there's no other way past the other leg. A lifted leg draws the knee to the chest; one on the floor steps low
 */
function tucked(path: RigPose[], library: Library): RigPose[] {
  return path.flatMap((pose, i) => {
    const before = path[i - 1];
    // Down to one side, or up from it, her legs just fold
    if (pose === library.poses.side_sit || before === library.poses.side_sit) return [pose];
    if (!before || before.hip[2] > 0.8 || pose.hip[2] > 0.6 || !before.plantL || !(pose.plantL || pose.plantR) || Math.abs(before.face - pose.face) > 20) return [pose];
    for (const side of ["L", "R"] as const) {
      const from = before[`foot${side}`], to = pose[`foot${side}`];
      const start = ahead(before, from), front = ahead(pose, to);
      if (Math.min(start, front) > -0.25 || Math.max(start, front) < 0.12) continue;
      const lifted = Math.max(from[2], to[2]) > 0.35;
      const through = library.poses[lifted ? "knee_in" : "step_back"];
      return [facing(side === "R" ? through : mirrored(through), pose.face), pose];
    }
    return [pose];
  });
}

const both = (sides?: Side[]): Side[] => (sides?.[0] === "left" ? ["left", "right"] : ["right", "left"]);

const plain = (cue: string) => cuePieces(cue).map((piece) => piece.text).join("").trim();

const BREATHS = /\b(inhal|exhal|breath)/i;

/** What to say in a pose: the user's own cues when they wrote some short enough, then the library's. Breaths are left
 * out, as the flow gives its own */
function spokenCues(entry: PoseEntry, known: LibraryPose, side?: Side) {
  const own = entry.customCues.length ? entryCues(entry, undefined, side).flatMap((cue) => plain(cue).split(/(?<=[.!?])\s+/)) : [];
  const library = (known.cues ?? []).map((cue) => (side === "left" ? swapSides(cue) : cue));
  return [...own.filter((cue) => cue.length > 3 && cue.length <= 90 && !BREATHS.test(cue)), ...library].slice(0, 2).map((cue) => (/[.!?]$/.test(cue) ? cue : `${cue}.`));
}

/** Every part of a sequence's flow, in order: each pose once, on each side the sequence gives it */
export function planFlow(template: FlowSource, posesById: Map<string, Pose>, library: Library): Part[] {
  const entries: { entry: PoseEntry; known: LibraryPose; side?: Side; number: number; round: number; rounds: number }[] = [];
  let number = 0;
  for (const section of template.sections) {
    const repeats = section.repetitions ?? 1;
    // Rounds that work the other side are shown one after the other; rounds that repeat are shown once
    const rounds = section.switchSides && repeats > 1 ? 2 : 1;
    const first = number;
    for (let round = 1; round <= rounds; round++) {
      number = first;
      for (const entry of section.poses) {
        number += 1;
        const known = library.library[entry.poseId];
        if (!known) continue;
        const sides = known.one || known.flow ? roundSides(entry, round, rounds > 1, !!known.one || isOneSided(entry.poseId, posesById.get(entry.poseId))) : undefined;
        for (const side of known.one ? (known.both ? both(sides) : (sides ?? [undefined])) : [undefined]) entries.push({ entry, known, side, number, round, rounds });
      }
    }
  }

  // Standing on her own she turns a little toward the viewer; in a flow along the mat she faces more along it
  const alongMat = entries.some(({ known }) => ["lunge", "dog", "prone", "knees"].includes(known.kind));
  const place = (name: string, side?: Side) => {
    let pose = library.poses[name];
    if (alongMat && library.gates[name] !== "seat" && [-15, -30].includes(pose.face) && Math.hypot(pose.footL[0], pose.footL[1]) < 0.4 && pose.hip[2] > 0.6) pose = facing(pose, -60);
    return side === "left" ? mirrored(pose) : pose;
  };
  /** A pose on its side. Sitting cross-legged, she turns or bends to the other side without changing her legs over */
  const sided = (name: string, side: Side | undefined, center?: string) => {
    const pose = place(name, side);
    if (side !== "left" || !center) return pose;
    const middle = facing(place(center), pose.face), right = place(name);
    const same = (["footL", "footR"] as const).every((foot) => far3(right[foot], middle[foot]) < 0.03) && far3(right.hip, middle.hip) < 0.03;
    return same ? { ...pose, footL: middle.footL, footR: middle.footR, poleL: middle.poleL, poleR: middle.poleR } : pose;
  };
  /** A pose's props, turned and mirrored with it */
  const around = (name: string, side?: Side, face = place(name, side).face): Prop[] | undefined => {
    const s = Math.sin((face * Math.PI) / 180), c = Math.cos((face * Math.PI) / 180);
    const across = side === "left" ? -1 : 1;
    return library.props[name]?.map(([kind, left, forward, turn, height]) => ({ kind, x: c * left * across + s * forward, y: s * left * across - c * forward, turn: face + turn * across, height }));
  };
  const gates: Node[] = Object.entries(library.gates).map(([name, kind]) => ({ name, kind, pose: place(name) }));

  const stops: Stop[] = [];
  // Breaths always alternate, in then out. A pose that goes with either takes the one that's next; when one needs the
  // breath just used, she takes the other first
  let last: Breath | undefined;
  const other = (breath: Breath | undefined): Breath => (breath === "in" ? "out" : "in");
  const word = (breath: Breath) => (breath === "in" ? "Inhale" : "Exhale");
  const low = (line: string) => line[0].toLowerCase() + line.slice(1);
  const breathe = (breath: Breath, line: string, easy = false) => {
    const taken = easy && last ? other(last) : breath;
    if (taken === last) stops[stops.length - 1]?.part.tips?.push(`${word(other(taken))} here.`);
    last = taken;
    return `${word(taken)}, ${low(line)}.`;
  };
  /** How often each pose has come up, so its cues take turns */
  const times = new Map<string, number>();
  const brief = entries.length <= 8;
  entries.forEach(({ entry, known, side, number, round, rounds }, i) => {
    const pose = posesById.get(entry.poseId);
    const before = entries[i - 1];
    const name = displayName(entry, pose);
    const again = before && before.entry === entry && before.round === round;
    // A flow that begins or ends in the middle comes back to it by itself
    const turning = !!before && before.known.pose === known.pose && before.side !== side;
    if (known.center && before && !known.flow?.some(([position], at, all) => (!at || at === all.length - 1) && position === known.center) && before.known.pose === known.pose && before.side !== side) {
      const line = breathe(other(last), "back to center");
      // Only her body comes to the middle; she doesn't turn on the mat for it
      const { face } = stops[stops.length - 1].pose;
      stops.push({ pose: facing(place(known.center), face), kind: known.kind, part: { number, round, rounds, name, sanskrit: displaySanskrit(entry, pose) || undefined, cue: line.replace("back", "come back"), say: [line], tips: [], hold: 0.5, props: around(known.center, undefined, face) } });
    }
    const said = times.get(entry.poseId) ?? 0;
    times.set(entry.poseId, said + 1);
    const cues = spokenCues(entry, known, side);
    const tips = brief && !said ? cues.slice(0, 2) : cues.slice(said % 2, (said % 2) + 1);
    const shown = { number, side, round, rounds, name, sanskrit: displaySanskrit(entry, pose) || undefined, cue: tips.join(" ") || plain(entryCues(entry, pose, side)[0] ?? "") };
    const called = spoken(name.replace(/\s*\(.*?\)/g, "").replace(/\s*\/.*$/, ""));
    const label = again ? `now the ${side} side` : side ? `${called}, ${side} side` : called;
    const via = known.via?.map((name_) => place(name_, side));
    if (known.flow) {
      const end = known.flow.length - 1;
      known.flow.forEach(([position, breath, say], at) => {
        const line = breathe(breath, !at && turning && position === known.center ? "back to center" : say);
        stops.push({
          pose: sided(position, side, known.center), kind: known.kind, via: at ? undefined : via,
          part: { ...shown, props: around(position, side), say: at ? [line] : [`${label[0].toUpperCase()}${label.slice(1)}.`, line], tips: at === end ? [...tips] : [], hold: 1 },
        });
      });
    } else {
      const line = i ? breathe(known.breath ?? "in", label, !!known.easy) : `Begin in ${low(label)}.`;
      stops.push({ pose: sided(known.pose, side, known.center), kind: known.kind, via, part: { ...shown, props: around(known.pose, side), say: [line], tips: [...tips], hold: HOLD } });
    }
  });
  if (!stops.length) return [];

  const count = template.sections.reduce((sum, section) => sum + section.poses.length, 0);
  const start: Part = { path: [stops[0].pose], hold: 2.4, name: template.name, cue: `${count} ${count === 1 ? "pose" : "poses"}`, say: [], props: stops[0].part.props };
  const parts = [start];
  let from: Node = { pose: stops[0].pose, kind: stops[0].kind };
  for (const stop of stops) {
    const to: Node = { pose: stop.pose, kind: stop.kind };
    let path = [from.pose];
    if (stop.pose !== from.pose) {
      for (const pose of stop.via ?? []) {
        if (effort(from.pose, pose) < 0.05) continue;
        path.push(...route(from, { pose, kind: stop.kind }, gates));
        from = { pose, kind: stop.kind };
      }
      path.push(...route(from, to, gates));
    }
    path = tucked(path.filter((pose, i) => i === 0 || pose !== path[i - 1]), library);
    parts.push({ ...stop.part, path });
    from = to;
  }
  const resting = from.pose.hip[2] < 0.35;
  parts.push({ path: [from.pose], hold: 1.6, name: "Well done", cue: resting ? "Rest, and breathe" : "Breathe, and stand tall", say: [resting ? "Well done. Rest, and breathe." : "Well done. Breathe, and stand tall."], props: stops[stops.length - 1].part.props });
  return parts;
}

