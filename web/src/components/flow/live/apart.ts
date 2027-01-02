import { SIDES, add, clamp, dot, mul, size, soft, sub, turn, type Rig, type RigPose, type Side, type Trunk, type Vec } from "./rig";

/** Evens out each angle over the frames around it, leaving the ends alone */
export function smooth(x: Vec[], width: number): Vec[] {
  const weights = Array.from({ length: 11 }, (_, i) => Math.exp(-0.5 * ((i - 5) / width) ** 2));
  const whole = weights.reduce((a, b) => a + b, 0);
  const n = x.length;
  return x.map((row, i) => {
    const keep = clamp(Math.min(i, n - 1 - i) / 6);
    return row.map((v, k) => {
      let sum = 0;
      for (let j = 0; j < 11; j++) sum += weights[j] * x[clamp(i + j - 5, 0, n - 1)][k];
      return v * (1 - keep) + (sum / whole) * keep;
    });
  });
}

// Keeps her arms and legs from going through her on the way between two poses. Each part of her is a rounded rod;
// where two come too near, they're eased apart the way they lie apart in the poses at the ends.

interface Rod {
  name: string;
  side?: Side;
  a: Vec;
  b: Vec;
  /** How thick it is at a and at b */
  ra: number;
  rb: number;
}

/** The trunk as rounded slabs: the bone it moves with, height, half width, thickness, how far back */
const TRUNK: [string, number, number, number, number][] = [["root", 0.9, 0.05, 0.085, -0.015], ["spine03", 1.03, 0.035, 0.073, -0.05], ["spine02", 1.15, 0.05, 0.083, -0.05], ["spine01", 1.25, 0.07, 0.083, -0.035]];

function legs(rig: Rig, p: RigPose, t: Trunk): Rod[] {
  return SIDES.flatMap((side) => {
    const hip = rig.hip(t, side), knee = rig.knee(p, side, t), ankle = rig.ankle(p, side);
    return [
      { name: "thigh", side, a: add(hip, mul(sub(knee, hip), 0.25)), b: knee, ra: 0.078, rb: 0.056 },
      { name: "shin", side, a: knee, b: ankle, ra: 0.048, rb: 0.03 },
      { name: "foot", side, a: ankle, b: p[`foot${side}`].slice(0, 3), ra: 0.03, rb: 0.025 },
    ];
  });
}
function body(rig: Rig, t: Trunk): Rod[] {
  const rods: Rod[] = TRUNK.map(([bone, height, half, thick, back]) => ({ name: "trunk", a: rig.on(t, bone, [-half, back, height]), b: rig.on(t, bone, [half, back, height]), ra: thick, rb: thick }));
  rods.push({ name: "head", a: rig.on(t, "head", [0, -0.055, 1.545]), b: rig.on(t, "head", [0, -0.045, 1.585]), ra: 0.085, rb: 0.088 });
  return rods;
}
function arm(rig: Rig, p: RigPose, t: Trunk, side: Side): Rod[] {
  const g = rig.arm(p[`arm${side}`]);
  const [shoulder, elbow, wrist, mid] = [g.shoulder, g.elbow, g.wrist, g.mid].map((v) => rig.out(t, side, v));
  return [
    { name: "upper", side, a: add(shoulder, mul(sub(elbow, shoulder), 0.5)), b: elbow, ra: 0.038, rb: 0.032 },
    { name: "fore", side, a: elbow, b: wrist, ra: 0.032, rb: 0.02 },
    { name: "hand", side, a: wrist, b: add(mid, mul(rig.outward(t, side, g.finger), 0.07)), ra: 0.02, rb: 0.012 },
  ];
}

interface Touch {
  /** How far one goes into the other; negative when they're apart */
  deep: number;
  /** How far along the first rod, 0 to 1 */
  along: number;
  /** From the second rod to the first */
  way: Vec;
}
/** Where two rods are nearest */
function nearest(one: Rod, two: Rod): Touch {
  return touching(one, two, -Infinity)!;
}
/** The same, or nothing when they're less than `least` into each other. In plain numbers, as it runs very often */
function touching({ a: A, b: B, ra, rb }: Rod, { a: C, b: D, ra: rc, rb: rd }: Rod, least: number): Touch | undefined {
  const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - C[0], vy = D[1] - C[1], vz = D[2] - C[2];
  const wx = A[0] - C[0], wy = A[1] - C[1], wz = A[2] - C[2];
  const a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz;
  const f = vx * wx + vy * wy + vz * wz, c = ux * wx + uy * wy + uz * wz, b = ux * vx + uy * vy + uz * vz;
  const flat = a * e - b * b;
  let s = flat > 1e-9 ? clamp((b * f - c * e) / flat) : 0;
  let t = (b * s + f) / e;
  if (t < 0) {
    t = 0;
    s = clamp(-c / a);
  } else if (t > 1) {
    t = 1;
    s = clamp((b - c) / a);
  }
  const x = wx + ux * s - vx * t, y = wy + uy * s - vy * t, z = wz + uz * s - vz * t;
  const gap = Math.sqrt(x * x + y * y + z * z);
  const deep = ra + (rb - ra) * s + rc + (rd - rc) * t - gap;
  if (deep < least) return undefined;
  return { deep, along: s, way: gap > 1e-6 ? [x / gap, y / gap, z / gap] : [0, 0, 1] };
}

/** At some frames (the poses she passes through), how two rods lie to each other, and in between */
class Apart {
  private keys: { at: number; touch: Touch }[];
  constructor(at: number[], touches: Touch[]) {
    this.keys = at.map((k, i) => ({ at: k, touch: touches[i] }));
  }
  /** The last pose she passed by this frame */
  after(frame: number) {
    let i = 0;
    while (i < this.keys.length - 2 && frame >= this.keys[i + 1].at) i++;
    return i;
  }
  /** Which side of the second the first one lies to, in front (+) or behind, in the poses around a frame; 0 when they don't trade places */
  trade(i: number, front: Vec) {
    const a = this.keys[i].touch, b = this.keys[i + 1].touch;
    return dot(a.way, b.way) > 0.3 ? 0 : dot(add(a.way, b.way), front) * (Math.max(a.deep, b.deep) > -0.12 ? 1 : 0.2);
  }
  /** How deep they may be, and the way to move the first one to get them apart. Trading places, it goes around by the front or the back */
  between(frame: number, now: Touch, front?: Vec, round = 1): { allowed: number; way: Vec } {
    const i = this.after(frame);
    const a = this.keys[i], b = this.keys[i + 1];
    const u = clamp((frame - a.at) / Math.max(1, b.at - a.at));
    let way = add(mul(a.touch.way, 1 - u), mul(b.touch.way, u));
    if (front) {
      if (dot(a.touch.way, b.touch.way) < 0.3) way = add(way, mul(front, round * 4 * u * (1 - u) * 1.5));
    } else if (size(way) < 0.5) way = add(add(way, mul(now.way, 0.7)), [0, 0, 0.35]);
    const clear = size(way);
    return { allowed: Math.max(0, a.touch.deep * (1 - u) + b.touch.deep * u) + 0.004, way: clear > 0.25 ? mul(way, 1 / clear) : now.way };
  }
}

/** Straight out of her front */
const frontOf = (t: Trunk) => turn(t.turns.root, [0, -1, 0]);

const SPREAD = Array.from({ length: 13 }, (_, i) => Math.exp(-0.5 * ((i - 6) / 2.6) ** 2));
const WHOLE = SPREAD.reduce((a, b) => a + b, 0);
/** Spreads pushes over the frames around them, so she eases around instead of jolting; none at the ends */
function spread(pushes: Vec[]): Vec[] {
  const n = pushes.length;
  // The longest push near each frame, so evening them out doesn't leave the middle short
  const most = pushes.map((_, i) => {
    let big = pushes[i];
    for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) big = larger(big, pushes[j]);
    return big;
  });
  return pushes.map((_, i) => {
    const keep = soft(Math.min(i, n - 1 - i) / 7);
    const out = [0, 0, 0];
    for (let j = 0; j < 13; j++) {
      const from = most[clamp(i + j - 6, 0, n - 1)];
      for (let k = 0; k < 3; k++) out[k] += (SPREAD[j] / WHOLE) * from[k];
    }
    return mul(out, keep);
  });
}
const larger = (a: Vec, b: Vec) => (size(b) > size(a) ? b : a);
const none = (n: number): Vec[] => Array.from({ length: n }, () => [0, 0, 0]);

/** How far to move along `way` so the overlap is gone, which goes `now.way` most directly */
const distance = (over: number, way: Vec, now: Vec) => over / clamp(dot(way, now), 0.45, 1);

/** Eases crossing legs apart. `keys` are the frames at which she's in the poses she passes through */
export function legsApart(rig: Rig, frames: RigPose[], keys: number[]) {
  const before = frames.map((p) => ({ footL: p.footL, footR: p.footR, poleL: p.poleL, poleR: p.poleR }));
  // When legs trade places they go by each other straight, by the front or by the back, whichever leaves them clearest
  let best: { left: number; legs: typeof before } | undefined;
  for (const round of [1, 0, -1]) {
    const left = ease(rig, frames, keys, round);
    if (!best || left < best.left * 0.8) best = { left, legs: frames.map((p) => ({ footL: p.footL, footR: p.footR, poleL: p.poleL, poleR: p.poleR })) };
    if (best.left < 0.02) break;
    frames.forEach((p, i) => Object.assign(p, before[i]));
  }
  frames.forEach((p, i) => Object.assign(p, best!.legs[i]));
}

/** Gives how much they're still in each other at the worst */
function ease(rig: Rig, frames: RigPose[], keys: number[], by: number): number {
  const n = frames.length;
  let worst = 0;
  const rods = frames.map((p) => legs(rig, p, rig.trunk(p)));
  const pairs: [number, number][] = [];
  for (let i = 0; i < 3; i++) for (let j = 3; j < 6; j++) if (i || j > 3) pairs.push([i, j]);
  const speed = (i: number, side: Side) => size(sub(frames[Math.min(i + 2, n - 1)][`foot${side}`].slice(0, 3), frames[Math.max(i - 2, 0)][`foot${side}`].slice(0, 3)));
  const apart = pairs.map(([i, j]) => new Apart(keys, keys.map((k) => nearest(rods[k][i], rods[k][j]))));
  // Her chest comes close to a shin as she folds over it, but moving a leg aside never brings it closer
  const turns = frames.map((p) => rig.trunk(p));
  const fronts = turns.map(frontOf);
  const trunks = turns.map((t) => body(rig, t));
  // Crossing, the whole leg goes by the front or by the back of the other
  const sides = keys.slice(1).map((_, i) => (apart.reduce((sum, pair) => sum + pair.trade(i, fronts[keys[i]]) + pair.trade(i, fronts[keys[i + 1]]), 0) < 0 ? -1 : 1));
  const close = rods.map((r, f) => r.map((rod) => trunks[f].map((part) => (rod.name === "thigh" ? 1 : Math.max(0, nearest(rod, part).deep)))));
  for (let round = 0; round < 8; round++) {
    const knee = { L: none(n), R: none(n) }, ankle = { L: none(n), R: none(n) };
    let any = false;
    worst = 0;
    for (let f = 1; f < n - 1; f++) {
      pairs.forEach(([i, j], which) => {
        const one = rods[f][i], two = rods[f][j];
        const now = touching(one, two, 0.004);
        if (!now) return;
        const { allowed, way } = apart[which].between(f, now, fronts[f], by * sides[apart[which].after(f)]);
        const over = now.deep - allowed;
        worst = Math.max(worst, over);
        if (over < 0.006) return;
        any = true;
        const back = nearest(two, one);
        const total = distance(over, way, now.way) * 1.25;
        const left = speed(f, "L") + 1e-4, right = speed(f, "R") + 1e-4;
        const share = left / (left + right);
        for (const [rod, along, by] of [[one, now.along, mul(way, total * share)], [two, back.along, mul(way, -total * (1 - share))]] as const) {
          const side = rod.side!;
          const low = rod.name === "thigh" ? 0 : rod.name === "shin" ? along : 1;
          knee[side][f] = larger(knee[side][f], mul(by, rod.name === "thigh" ? along : 1 - low));
          ankle[side][f] = larger(ankle[side][f], mul(by, low));
        }
      });
    }
    if (!any) break;
    for (let f = 1; round && f < n - 1; f++) {
      rods[f].forEach((rod, i) => {
        if (rod.name === "thigh") return;
        trunks[f].forEach((part, j) => {
          const now = nearest(rod, part);
          const over = now.deep - close[f][i][j];
          if (over < 0.006) return;
          const low = rod.name === "shin" ? now.along : 1;
          const by = mul(now.way, over * 1.2);
          knee[rod.side!][f] = add(knee[rod.side!][f], mul(by, 1 - low));
          ankle[rod.side!][f] = add(ankle[rod.side!][f], mul(by, low));
        });
      });
    }
    for (const side of SIDES) {
      const knees = spread(knee[side]), ankles = spread(ankle[side]);
      for (let f = 1; f < n - 1; f++) {
        const atAnkle = ankles[f];
        if (size(atAnkle) + size(knees[f]) < 5e-4) continue;
        const p = frames[f];
        const foot = p[`foot${side}`];
        // A foot on the mat stays on it
        const up = foot[2] < 0.06 ? Math.max(0, atAnkle[2]) : Math.max(atAnkle[2], 0.05 - foot[2]);
        const t = rig.trunk(p);
        const bend = rig.bend(p, side, t);
        // A leg that's all but straight may stay so; one pulled straighter than that would snap
        const hip = rig.hip(t, side), most = Math.max(size(sub(rig.ankle(p, side), hip)), (rig.thigh + rig.shin) * 0.992);
        const moved = [foot[0] + atAnkle[0], foot[1] + atAnkle[1], foot[2] + up, ...foot.slice(3)];
        p[`foot${side}`] = moved;
        const reach = sub(rig.ankle(p, side), hip);
        if (size(reach) > most) {
          const pull = mul(reach, most / size(reach) - 1);
          p[`foot${side}`] = [moved[0] + pull[0], moved[1] + pull[1], moved[2] + pull[2], ...moved.slice(3)];
        }
        // A knee that's nearly straight hardly shows which way it points, so a push counts less against it
        p[`pole${side}`] = add(mul(bend.way, Math.max(bend.out, 0.08)), add(knees[f], mul(atAnkle, 0.3)));
        const least = Math.min(0.05, bend.height);
        // Pushed down toward the mat, the knee turns up until it's clear of it
        for (let up = 0; up < 6 && rig.clear(p, t, side, least) > 0.004; up++) p[`pole${side}`] = add(mul(rig.bend(p, side, t).way, 0.1), [0, 0, 0.12]);
      }
    }
    for (let f = 1; f < n - 1; f++) rods[f] = legs(rig, frames[f], turns[f]);
  }
  return worst;
}

/** Eases arms around her legs, trunk, head and the other arm. `hold` is how much a hand has to stay where it is */
export function armsApart(rig: Rig, frames: RigPose[], keys: number[], hold: (frame: number, side: Side) => number) {
  const before = frames.map((p) => ({ armL: p.armL, armR: p.armR }));
  // An arm that trades places with a leg goes over it, in front of it or around the outside, whichever leaves it clearest
  let best: { left: number; arms: typeof before } | undefined;
  const trunks = frames.map((p) => rig.trunk(p));
  const still = frames.map((p, f) => [...legs(rig, p, trunks[f]), ...body(rig, trunks[f])]);
  for (const around of ["over", "outside", "front"] as const) {
    let left = 0;
    // Around what's in the way, then evened out, a little less each time
    for (const [rounds, width] of [[3, 2.6], [3, 2.2], [3, 1.8], [3, 1.3], [2, 1]] as const) {
      const was = { L: frames.map((p) => p.armL), R: frames.map((p) => p.armR) };
      left = easeArms(rig, frames, trunks, still, keys, hold, around, rounds);
      if (left < 0) break;
      for (const side of SIDES) if (frames.some((p, f) => p[`arm${side}`] !== was[side][f])) even(rig, frames, side, width, hold);
    }
    if (left < 0 && around === "over" && !touched(frames, before)) return;
    left = Math.max(left, 0);
    for (const side of SIDES) {
      // An elbow that jolts is as bad as one that touches
      const elbows = frames.map((p, f) => rig.out(trunks[f], side, rig.arm(p[`arm${side}`]).elbow));
      for (let f = 1; f < elbows.length - 1; f++) left = Math.max(left, size(sub(add(elbows[f - 1], elbows[f + 1]), mul(elbows[f], 2))) * 1.5);
    }
    if (!best || left < best.left * 0.75) best = { left, arms: frames.map((p) => ({ armL: p.armL, armR: p.armR })) };
    if (best.left < 0.025) break;
    frames.forEach((p, i) => Object.assign(p, before[i]));
  }
  frames.forEach((p, i) => Object.assign(p, best!.arms[i]));
}

const touched = (frames: RigPose[], before: { armL: Vec; armR: Vec }[]) => frames.some((p, i) => p.armL !== before[i].armL || p.armR !== before[i].armR);

/** Evens out an arm over the frames; a hand that's on the mat stays there */
function even(rig: Rig, frames: RigPose[], side: Side, width: number, hold: (frame: number, side: Side) => number) {
  smooth(frames.map((p) => p[`arm${side}`]), width).forEach((q, f) => {
    if (!f || f === frames.length - 1) return;
    const held = hold(f, side);
    if (held > 0) {
      const g = rig.arm(frames[f][`arm${side}`]);
      const near = rig.nudge(q, { mid: g.mid, palm: g.palm, finger: g.finger }, 5);
      q = q.map((v, k) => v + (near[k] - v) * held);
    }
    frames[f][`arm${side}`] = q;
  });
}

/** Gives how much they're still in something at the worst; -1 when nothing was in the way */
function easeArms(rig: Rig, frames: RigPose[], trunks: Trunk[], still: Rod[][], keys: number[], hold: (frame: number, side: Side) => number, go: "over" | "outside" | "front", rounds: number): number {
  let worst = 0;
  const n = frames.length;
  const ways = { L: [] as Vec[], R: [] as Vec[] };
  if (go !== "over") for (const side of SIDES) ways[side] = trunks.map((t) => turn(t.turns.root, go === "front" ? [0, -1, 0] : [side === "L" ? 1 : -1, 0, 0]));
  for (let round = 0; round < rounds; round++) {
    let any = false;
    worst = 0;
    for (const side of SIDES) {
      const other = side === "L" ? "R" : "L";
      const mine = frames.map((p, f) => arm(rig, p, trunks[f], side));
      const around = frames.map((p, f) => [...still[f], ...arm(rig, p, trunks[f], other)]);
      const elbows = none(n), hands = none(n);
      let moved = false;
      mine[0].forEach((_, i) => {
        around[0].forEach((thing, j) => {
          const kind = mine[0][i].name;
          if (kind === "upper" && (thing.name === "trunk" || thing.name === "head")) return;
          if ((kind === "hand" && (thing.name === "hand" || thing.name === "fore")) || (kind === "fore" && thing.name === "hand")) return;
          let apart: Apart | undefined;
          for (let f = 1; f < n - 1; f++) {
            const now = touching(mine[f][i], around[f][j], 0.004);
            if (!now) continue;
            apart ??= new Apart(keys, keys.map((k) => nearest(mine[k][i], around[k][j])));
            const { allowed, way } = apart.between(f, now, go === "over" ? undefined : ways[side][f]);
            const over = now.deep - allowed;
            worst = Math.max(worst, over);
            if (over < 0.005) continue;
            moved = true;
            const by = mul(way, distance(over, way, now.way) * (thing.side === other && !["thigh", "shin", "foot"].includes(thing.name) ? 0.7 : 1.25));
            const along = kind === "upper" ? 0 : kind === "fore" ? now.along : 1;
            elbows[f] = larger(elbows[f], mul(by, kind === "upper" ? 0.5 + 0.5 * now.along : 1 - along * 0.75));
            hands[f] = larger(hands[f], mul(by, along));
          }
        });
      });
      if (!moved) continue;
      any = true;
      const atElbow = spread(elbows), atHand = spread(hands);
      for (let f = 1; f < n - 1; f++) {
        const free = 1 - hold(f, side);
        if (size(atElbow[f]) + size(atHand[f]) < 5e-4) continue;
        const p = frames[f], t = trunks[f], q = p[`arm${side}`];
        const g = rig.arm(q);
        const mid = add(rig.out(t, side, g.mid), mul(atHand[f], free)), elbow = add(rig.out(t, side, g.elbow), atElbow[f]);
        mid[2] = Math.max(mid[2], Math.min(0.045, rig.out(t, side, g.mid)[2]));
        elbow[2] = Math.max(elbow[2], 0.045);
        p[`arm${side}`] = rig.nudge(q, { mid: rig.into(t, side, mid), palm: g.palm, finger: g.finger, elbow: rig.into(t, side, elbow) }, 5);
      }
    }
    if (!any) {
      if (!round) return -1;
      break;
    }
  }
  return worst;
}

/** How much a straight line between two turns would swing her: the angle from one to the other, in degrees */
export const turned = (a: number[], b: number[]) => (Math.acos(clamp((a.reduce((sum, v, i) => sum + v * b[i], 0) - 1) / 2, -1, 1)) * 180) / Math.PI;
