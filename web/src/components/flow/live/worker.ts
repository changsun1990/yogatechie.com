import { held, like, move, pace } from "./paths";
import { Rig, type RigPose, type Vec } from "./rig";

// Works out her moves away from the page, one part at a time, so the page never stutters.

export interface Ask {
  names: string[];
  parents: number[];
  heads: Float32Array;
  tails: Record<string, Vec>;
  /** The poses each part goes through */
  paths: RigPose[][];
  /** Which of the workers sharing the parts this is, and how many there are */
  worker: number;
  workers: number;
}
export interface Answer {
  part: number;
  /** The move's length, and when each of its frames comes, from 0 to 1. No frames when she stays where she is */
  seconds: number;
  when: number[];
  /** The move's frames, then a breath's start and its fullest */
  turns: Float32Array;
  shifts: Float32Array;
}

/** How deep she breathes */
const FULLEST = 0.75;

onmessage = ({ data }: MessageEvent<Ask>) => {
  const rig = new Rig(data.names, data.parents, data.heads, data.tails);
  const size = data.names.length * 4;
  // How she holds each pose follows from the one before, so nothing jumps. It's quick, so every worker goes through
  // them all, then works out the moves of its own parts
  let last: RigPose = data.paths[0][0];
  const ends = data.paths.map((path) => {
    const from = last;
    for (const pose of path.slice(1)) last = like(rig, pose, last);
    return { from, to: last };
  });
  data.paths.forEach((path, part) => {
    if (part % data.workers !== data.worker) return;
    const { from, to } = ends[part];
    const moved = path.length > 1 ? move(rig, [from, ...path.slice(1)], 20 + 22 * path.length) : [];
    const { seconds, when } = moved.length ? pace(rig, moved, 1.2 + 0.35 * path.length) : { seconds: 0, when: [] };
    const end = moved.length ? moved[moved.length - 1] : to;
    const shown = [...moved, held(rig, end, 0), held(rig, end, FULLEST)];
    const answer: Answer = { part, seconds, when, turns: new Float32Array(shown.length * size), shifts: new Float32Array(shown.length * 3) };
    shown.forEach((pose, i) => rig.pack(pose, answer.turns, i * size, answer.shifts, i * 3));
    postMessage(answer, { transfer: [answer.turns.buffer, answer.shifts.buffer] });
  });
};
