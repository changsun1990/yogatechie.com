// Her joints, worked out from a few numbers for a pose: where the hips, feet and hands are, and how the back and
// arms bend. The same math as the videos (source/v5-any-pose/motion.py and rig2.py), in meters and degrees with z up.
// She faces -y at yaw 0, toward the viewer; at yaw -90 her head points to the mat's left end.

export type Vec = number[];
/** A turn: 9 numbers, row by row */
export type Turn = number[];

export interface RigPose {
  /** The way her hips face; `face` is the way the whole pose faces, which its other side mirrors across */
  yaw: number;
  face: number;
  pitch: number;
  tilt: number;
  /** Forward, sideways, twist, over the whole back; the head's are added to it */
  spine: Vec;
  head: Vec;
  curlL: number;
  curlR: number;
  /** Elevation, plane, roll, elbow, forearm roll, wrist, wrist sideways */
  armL: Vec;
  armR: Vec;
  /** Which way each knee points */
  poleL: Vec;
  poleR: Vec;
  hip: Vec;
  /** The ball of the foot (3), then its yaw, pitch, roll and the toes' bend */
  footL: Vec;
  footR: Vec;
  /** Whether a hand rests on something that stays put, as the mat */
  plantL: boolean;
  plantR: boolean;
  breath: number;
}

export type Side = "L" | "R";
export const SIDES: Side[] = ["L", "R"];

// ---- turns and arrows
const RAD = Math.PI / 180;
// Places are so common that they have their own quick way
export const add = (a: Vec, b: Vec): Vec => (a.length === 3 ? [a[0] + b[0], a[1] + b[1], a[2] + b[2]] : a.map((v, i) => v + b[i]));
export const sub = (a: Vec, b: Vec): Vec => (a.length === 3 ? [a[0] - b[0], a[1] - b[1], a[2] - b[2]] : a.map((v, i) => v - b[i]));
export const mul = (a: Vec, k: number): Vec => (a.length === 3 ? [a[0] * k, a[1] * k, a[2] * k] : a.map((v) => v * k));
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = (a: Vec) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const unit = (a: Vec): Vec => mul(a, 1 / size(a));
/** The part of v square to a */
const square = (v: Vec, a: Vec) => sub(v, mul(a, dot(v, a)));
const NONE: Turn = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function times(a: Turn, b: Turn): Turn {
  const [a0, a1, a2, a3, a4, a5, a6, a7, a8] = a;
  const [b0, b1, b2, b3, b4, b5, b6, b7, b8] = b;
  return [
    a0 * b0 + a1 * b3 + a2 * b6, a0 * b1 + a1 * b4 + a2 * b7, a0 * b2 + a1 * b5 + a2 * b8,
    a3 * b0 + a4 * b3 + a5 * b6, a3 * b1 + a4 * b4 + a5 * b7, a3 * b2 + a4 * b5 + a5 * b8,
    a6 * b0 + a7 * b3 + a8 * b6, a6 * b1 + a7 * b4 + a8 * b7, a6 * b2 + a7 * b5 + a8 * b8,
  ];
}
export const back = (a: Turn): Turn => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
export const turn = (a: Turn, v: Vec): Vec => [
  a[0] * v[0] + a[1] * v[1] + a[2] * v[2], a[3] * v[0] + a[4] * v[1] + a[5] * v[2], a[6] * v[0] + a[7] * v[1] + a[8] * v[2],
];
/** Mirrored from her left to her right */
const flipVec = (v: Vec): Vec => [-v[0], v[1], v[2]];
const flipTurn = (a: Turn): Turn => [a[0], -a[1], -a[2], -a[3], a[4], a[5], -a[6], a[7], a[8]];
const forSide = (v: Vec, side: Side) => (side === "L" ? v : flipVec(v));

export function about(axis: Vec, degrees: number): Turn {
  const [x, y, z] = unit(axis);
  const s = Math.sin(degrees * RAD), c = Math.cos(degrees * RAD), k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
export const aboutX = (a: number) => about([1, 0, 0], a);
export const aboutY = (a: number) => about([0, 1, 0], a);
export const aboutZ = (a: number) => about([0, 0, 1], a);

/** The shortest turn from one direction to another */
function arc(from: Vec, to: Vec): Turn {
  const a = unit(from), b = unit(to), c = cross(a, b), n = size(c);
  return n < 1e-8 ? NONE : about(c, Math.atan2(n, dot(a, b)) / RAD);
}
function partly(q: Turn, t: number): Turn {
  const angle = Math.acos(Math.max(-1, Math.min(1, (q[0] + q[4] + q[8] - 1) / 2)));
  return angle < 1e-7 ? NONE : about([q[7] - q[5], q[2] - q[6], q[3] - q[1]], (angle / RAD) * t);
}
/** A frame with one side along v and the next as near x as can be */
function frame(v: Vec, x: Vec): Turn {
  const a = unit(v), b = unit(square(x, a)), c = cross(a, b);
  return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
}
export const clamp = (v: number, low = 0, high = 1) => Math.min(Math.max(v, low), high);
export const soft = (t: number) => ((u) => u * u * (3 - 2 * u))(clamp(t));

const SPINE: [string, number][] = [["spine05", 0.12], ["spine04", 0.3], ["spine03", 0.52], ["spine02", 0.78], ["spine01", 1]];
const NECK: [string, number][] = [["neck01", 0.2], ["neck02", 0.4], ["neck03", 0.6], ["head", 1]];
const bend = ([forward, sideways, twist]: Vec, k = 1) => times(times(aboutZ(twist * k), aboutY(sideways * k)), aboutX(forward * k));
export const hipTurn = (p: RigPose) => times(times(aboutZ(p.yaw), aboutX(p.pitch)), aboutY(p.tilt));
/** The yaw, pitch and tilt that make a turn of the hips, the ones nearest to those given */
export function hipAngles(m: Turn, near: Vec): Vec {
  const pitch = Math.asin(clamp(m[7], -1, 1)) / RAD;
  let tilt = Math.atan2(-m[6], m[8]) / RAD, yaw = Math.atan2(-m[1], m[4]) / RAD;
  // Lying flat, yaw and tilt turn her the same way, so only the two together can be told
  if (1 - m[7] * m[7] < 1e-9) {
    tilt = near[2];
    yaw = Math.atan2(m[3], m[0]) / RAD - Math.sign(m[7]) * tilt;
  }
  const fit = (v: Vec) => v.map((a, i) => a + 360 * Math.round((near[i] - a) / 360));
  const far = (v: Vec) => v.reduce((sum, a, i) => sum + Math.abs(a - near[i]), 0);
  const [a, b] = [fit([yaw, pitch, tilt]), fit([yaw + 180, 180 - pitch, tilt + 180])];
  return far(a) <= far(b) ? a : b;
}
/** A turn as x, y, z, w, and back */
export function toFour(m: Turn): Vec {
  const out = [0, 0, 0, 0];
  quaternion(m, out, 0);
  return out;
}
export function fromFour(q: Vec): Turn {
  const [x, y, z, w] = mul(q, 1 / Math.hypot(...q));
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}
export const footTurn = (f: Vec) => times(times(aboutZ(f[3]), aboutX(f[4])), aboutY(f[5]));

interface Arm {
  turns: Record<string, Turn>;
  shoulder: Vec;
  elbow: Vec;
  wrist: Vec;
  palm: Vec;
  finger: Vec;
  /** The knuckle of the middle finger */
  mid: Vec;
}
export interface Trunk {
  turns: Record<string, Turn>;
  /** The hips' shift from standing */
  shift: Vec;
  chest: Turn;
  /** Where the top of the back is */
  at: Vec;
}
/** Where a hand is, the way its palm faces and the way its fingers point */
export interface Hand {
  mid: Vec;
  palm: Vec;
  finger: Vec;
}

const LIFTED = new Set(["clavicle", "shoulder01"]);
const BALL = [0.163, -0.148, 0.024];

export class Rig {
  /** The joints' places at rest */
  private heads: Record<string, Vec>;
  private names: string[];
  private parents: number[];
  private S: Vec; private El: Vec; private W: Vec;
  private upper0: Vec; private fore0: Vec; private hinge0: Vec; private bend0: number;
  private finger0: Vec; private palm0: Vec; private side0: Vec; private knuckle: Vec;
  readonly Hip: Vec; private K: Vec; private A: Vec; readonly hips: Vec;
  readonly thigh: number; readonly shin: number;
  private fingers: { name: string; finger: number; joint: number; along: Vec }[];
  private thumb: Vec; private fan: number; private curl: number;

  /** `tails` are the ends of the left hand's finger bones */
  constructor(names: string[], parents: number[], places: ArrayLike<number>, tails: Record<string, Vec>) {
    this.names = names;
    this.parents = parents;
    this.heads = Object.fromEntries(names.map((name, i) => [name, [places[i * 3], places[i * 3 + 1], places[i * 3 + 2]]]));
    const H = this.heads;
    this.S = H["upperarm01.L"]; this.El = H["lowerarm01.L"]; this.W = H["wrist.L"];
    this.upper0 = unit(sub(this.El, this.S));
    this.fore0 = unit(sub(this.W, this.El));
    this.hinge0 = unit(cross(this.upper0, this.fore0));
    this.bend0 = Math.acos(dot(this.upper0, this.fore0)) / RAD;
    this.knuckle = sub(H["finger3-1.L"], this.W);
    this.finger0 = unit(this.knuckle);
    this.palm0 = unit(square(cross(sub(H["finger5-1.L"], this.W), sub(H["finger2-1.L"], this.W)), this.finger0));
    this.side0 = cross(this.palm0, this.finger0);
    this.Hip = H["upperleg01.L"]; this.K = H["lowerleg01.L"]; this.A = H["foot.L"];
    this.hips = [0, this.Hip[1], this.Hip[2]];
    this.thigh = size(sub(this.K, this.Hip));
    this.shin = size(sub(this.A, this.K));
    const across = sub(H["finger2-1.L"], H["finger5-1.L"]);
    this.thumb = unit(square(square(across, this.finger0), this.palm0));
    this.fan = -1.2 * Math.sign(dot(turn(about(this.palm0, 5), this.finger0), this.thumb));
    this.curl = Math.sign(dot(turn(about(this.side0, 5), this.finger0), this.palm0));
    this.fingers = Object.entries(tails).map(([name, tail]) => ({ name: name.slice(0, -2), finger: +name[6], joint: +name[8], along: unit(sub(tail, H[name])) }));
  }

  /** A left arm by its seven angles, in the chest's frame */
  arm(q: Vec): Arm {
    const [elevation, plane, roll, elbow, forearm, wrist, sideways] = q;
    const se = Math.sin(elevation * RAD), forward = se * Math.sin(plane * RAD);
    const along = [se * Math.cos(plane * RAD), -forward, -Math.cos(elevation * RAD)];
    const swing = arc(this.upper0, along);
    const clavicle = times(aboutZ(-14 * forward), aboutY(-20 * soft((elevation - 35) / 140) - 2 * soft((45 - elevation) / 40)));
    const shoulder01 = times(partly(times(swing, back(clavicle)), 0.38), clavicle);
    const upperarm01 = times(about(along, roll * 0.35), swing);
    const upperarm02 = times(about(along, roll), swing);
    const lower = times(upperarm02, about(this.hinge0, elbow - this.bend0));
    const fore = turn(lower, this.fore0);
    const lowerarm01 = times(about(fore, forearm * 0.3), lower);
    const lowerarm02 = times(about(fore, forearm * 0.75), lower);
    const hand = times(times(times(about(fore, forearm), lower), about(this.side0, wrist)), about(this.palm0, sideways));
    const H = this.heads;
    const c = H["clavicle.L"], s1 = H["shoulder01.L"], u2 = H["upperarm02.L"], l2 = H["lowerarm02.L"];
    const a = add(add(c, turn(clavicle, sub(s1, c))), turn(shoulder01, sub(this.S, s1)));
    const e = add(add(a, turn(upperarm01, sub(u2, this.S))), turn(upperarm02, sub(this.El, u2)));
    const w = add(add(e, turn(lowerarm01, sub(l2, this.El))), turn(lowerarm02, sub(this.W, l2)));
    return {
      turns: { clavicle, shoulder01, upperarm01, upperarm02, lowerarm01, lowerarm02, wrist: hand },
      shoulder: a, elbow: e, wrist: w, palm: turn(hand, this.palm0), finger: turn(hand, this.finger0), mid: add(w, turn(hand, this.knuckle)),
    };
  }

  /** Turns the arm a little at a time toward a goal, staying near where it started */
  private seek(goal: Partial<Record<"mid" | "palm" | "finger" | "elbow", Vec>>, miss: (arm: Arm, q: Vec, goal: Partial<Record<"mid" | "palm" | "finger" | "elbow", Vec>>) => Vec) {
    return (q: Vec) => miss(this.arm(q), q, goal);
  }

  /** The arm that meets a goal, by damped least squares. `stay` is how much each angle would rather not change */
  solve(q0: Vec, goal: Partial<Record<"mid" | "palm" | "finger" | "elbow", Vec>>, stay: Vec): Vec {
    const miss = this.seek(goal, (g, q) => {
      const out = q.map((v, i) => (v - q0[i]) * stay[i]);
      const near = (is: Vec, want: Vec | undefined, k: number) => {
        if (want) for (let i = 0; i < 3; i++) out.push((is[i] - want[i]) * k);
      };
      near(g.mid, goal.mid, 25);
      near(g.palm, goal.palm, 1.2);
      near(g.finger, goal.finger, 1.2);
      near(g.elbow, goal.elbow, 6);
      return out;
    });
    let q = q0.slice();
    let damp = 1e-3;
    const total = (r: Vec) => r.reduce((sum, v) => sum + v * v, 0);
    for (let round = 0; round < 200; round++) {
      const r = miss(q);
      const slopes = slopesOf(miss, q, r);
      const A = gram(slopes);
      for (let i = 0; i < 7; i++) A[i][i] += damp * (A[i][i] + 1e-6);
      const step = linear(A, slopes.map((s) => -s.reduce((sum, v, i) => sum + v * r[i], 0)));
      const next = q.map((v, i) => v + clamp(step[i], -8, 8));
      const before = total(r), after = total(miss(next));
      if (after < before) {
        q = next;
        damp = Math.max(damp * 0.5, 1e-6);
        if (before - after < 1e-13) break;
      } else damp *= 4;
      if (damp > 1e6) break;
    }
    q[3] = Math.max(q[3], 3);
    return q;
  }

  /** The smallest turn of the arm that brings the hand to a place, so neighboring frames get neighboring arms */
  nudge(q0: Vec, { mid, palm, finger, elbow }: { mid: Vec; palm: Vec; finger: Vec; elbow?: Vec }, rounds = 14): Vec {
    const straight = Math.min(q0[3], 9);
    const wristMost = Math.max(80, Math.abs(q0[5])), sidewaysMost = Math.max(32, Math.abs(q0[6]));
    const miss = (q: Vec) => {
      const g = this.arm(q);
      const out: Vec = [];
      for (let i = 0; i < 3; i++) out.push((g.mid[i] - mid[i]) * 12);
      for (let i = 0; i < 3; i++) out.push((g.palm[i] - palm[i]) * 0.8);
      for (let i = 0; i < 3; i++) out.push((g.finger[i] - finger[i]) * 0.8);
      if (elbow) for (let i = 0; i < 3; i++) out.push((g.elbow[i] - elbow[i]) * 5);
      for (let i = 0; i < 7; i++) out.push((q[i] - q0[i]) * 0.004);
      out.push(Math.max(0, straight - q[3]) * 0.06);
      // Wrists only bend so far, unless they already do
      out.push(Math.max(0, Math.abs(q[5]) - wristMost) * 0.05, Math.max(0, Math.abs(q[6]) - sidewaysMost) * 0.05);
      return out;
    };
    let q = q0.slice();
    const ease = [1, 1, 1, 1, 1, 0.8, 0.6];
    for (let round = 0; round < rounds; round++) {
      const r = miss(q);
      const slopes = slopesOf(miss, q, r).map((s, i) => s.map((v) => v * 57.3 * ease[i]));
      // Solved in the angles, which is the same as in the misses and smaller
      const A = gram(slopes);
      for (let i = 0; i < 7; i++) A[i][i] += 0.02;
      const step = linear(A, slopes.map((s) => -s.reduce((sum, v, i) => sum + v * r[i], 0))).map((v, i) => v * 57.3 * ease[i]);
      const most = Math.max(...step.map(Math.abs));
      const k = Math.min(1, 12 / Math.max(most, 1e-9));
      q = q.map((v, i) => v + step[i] * k);
      q[3] = Math.max(q[3], 2);
      if (most < 0.02) break;
    }
    return q;
  }

  trunk(p: RigPose): Trunk {
    const H = this.heads, r0 = H["root"], root = hipTurn(p);
    const shift = sub(sub(p.hip, r0), turn(root, sub(this.hips, r0)));
    const turns: Record<string, Turn> = { root };
    for (const [name, k] of SPINE) turns[name] = times(root, bend([p.spine[0] * k - 1.3 * p.breath * k, p.spine[1] * k, p.spine[2] * k]));
    const chest = turns.spine01;
    for (const [name, k] of NECK) turns[name] = times(times(chest, bend([p.head[0] + p.breath * 0.9, p.head[1], p.head[2]], k)), aboutX(name === "head" ? -1 : -7));
    let at = add(r0, shift);
    let before = "root";
    for (const [name] of SPINE) {
      at = add(at, turn(turns[before], sub(H[name], H[before])));
      before = name;
    }
    return { turns, shift, chest, at };
  }

  /** A place on a side's arm, from the chest's frame to the mat's */
  out(t: Trunk, side: Side, v: Vec) {
    return add(t.at, turn(t.chest, sub(forSide(v, side), this.heads.spine01)));
  }
  outward(t: Trunk, side: Side, v: Vec) {
    return turn(t.chest, forSide(v, side));
  }
  into(t: Trunk, side: Side, v: Vec) {
    return forSide(add(this.heads.spine01, turn(back(t.chest), sub(v, t.at))), side);
  }
  inward(t: Trunk, side: Side, v: Vec) {
    return forSide(turn(back(t.chest), unit(v)), side);
  }

  /** A place on her trunk or head, given as it is when she stands at rest, to where a bone has taken it */
  on(t: Trunk, bone: string, v: Vec): Vec {
    const H = this.heads;
    let at = add(H.root, t.shift);
    let before = "root";
    if (bone !== before) {
      for (const [name] of [...SPINE, ...NECK]) {
        at = add(at, turn(t.turns[before], sub(H[name], H[before])));
        before = name;
        if (name === bone) break;
      }
    }
    return add(at, turn(t.turns[bone], sub(v, H[bone])));
  }

  hip(t: Trunk, side: Side) {
    const r0 = this.heads.root;
    return add(add(r0, t.shift), turn(t.turns.root, sub(forSide(this.Hip, side), r0)));
  }
  ankle(p: RigPose, side: Side) {
    const f = p[`foot${side}`];
    return add(f.slice(0, 3), turn(footTurn(f), forSide(sub(this.A, BALL), side)));
  }

  /** How a leg swings from the hip: forward (+) or back, out to the side, in degrees, and how long it reaches */
  swing(p: RigPose, side: Side): Vec {
    const t = this.trunk(p);
    const v = turn(back(t.turns.root), sub(this.ankle(p, side), this.hip(t, side)));
    const length = size(v);
    // A leg reaches much farther forward than back, so what looks like far behind is folded up in front
    const forward = Math.atan2(-v[1], -v[2]) / RAD;
    return [forward < -110 ? forward + 360 : forward, Math.asin(clamp(v[0] / length, -1, 1)) / RAD, length];
  }
  /** Puts a foot, turned as it is, where a swing brings it */
  swingTo(p: RigPose, t: Trunk, side: Side, [forward, sideways, length]: Vec, foot: Vec) {
    const c = Math.cos(sideways * RAD);
    const v = [Math.sin(sideways * RAD), -c * Math.sin(forward * RAD), -c * Math.cos(forward * RAD)];
    const ankle = add(this.hip(t, side), turn(t.turns.root, mul(v, length)));
    const ball = sub(ankle, turn(footTurn(foot), forSide(sub(this.A, BALL), side)));
    p[`foot${side}`] = [...ball, ...foot.slice(3)];
  }

  hand(p: RigPose, side: Side, t = this.trunk(p)): Hand {
    const g = this.arm(p[`arm${side}`]);
    return { mid: this.out(t, side, g.mid), palm: this.outward(t, side, g.palm), finger: this.outward(t, side, g.finger) };
  }

  /**
   * Brings the hips closer when a leg can't reach its foot. On the move (`loose`, up to 1) legs stop a little short
   * of straight, easing into it, as a knee near straight would otherwise snap
   */
  settle(p: RigPose, loose = 0) {
    const whole = this.thigh + this.shin;
    const most = whole * (0.9985 - 0.012 * loose), give = whole * 0.012 * loose;
    const reach = (side: Side) => sub(this.ankle(p, side), this.hip(this.trunk(p), side));
    const allowed = SIDES.map((side) => {
      const d = size(reach(side));
      const past = (d - most) / Math.max(give, 1e-6);
      return past > 30 ? most : d - give * Math.log1p(Math.exp(past));
    });
    for (let round = 0; round < 24; round++) {
      let pull = [0, 0, 0];
      let count = 0;
      SIDES.forEach((side, i) => {
        const d = reach(side);
        const over = size(d) - allowed[i];
        if (over > 1e-5) {
          pull = add(pull, mul(unit(d), over));
          count++;
        }
      });
      if (!count) break;
      p.hip = add(p.hip, mul(pull, 1 / count));
    }
  }

  private pole(p: RigPose, t: Trunk, side: Side, along: Vec) {
    let pole = square(p[`pole${side}`], along);
    if (size(pole) < 0.05) pole = square(turn(t.turns.root, [0, -1, 0]), along);
    return unit(pole);
  }
  /** Which way a knee would point if the leg swung there from standing without turning */
  private ahead(t: Trunk, along: Vec) {
    const root = t.turns.root;
    // Measured from a leg a little forward, as far as can be from anywhere a leg can't go
    return turn(arc(turn(root, [0, -0.64, -0.77]), along), turn(root, [0, -0.77, 0.64]));
  }
  /** How far the thigh is turned out or in, in degrees: unlike the way the knee points, it never flips as a leg swings */
  thighTurn(p: RigPose, side: Side) {
    const t = this.trunk(p);
    const along = unit(sub(this.ankle(p, side), this.hip(t, side)));
    const ahead = this.ahead(t, along), pole = this.pole(p, t, side, along);
    return Math.atan2(dot(cross(ahead, pole), along), dot(ahead, pole)) / RAD;
  }
  /** Points a knee by how far the thigh is turned */
  aim(p: RigPose, t: Trunk, side: Side, degrees: number) {
    const along = unit(sub(this.ankle(p, side), this.hip(t, side)));
    p[`pole${side}`] = turn(about(along, degrees), this.ahead(t, along));
  }
  /**
   * Rolls a thigh just enough to keep its knee above the mat, as a knee falls outward when she sits down. Gives how
   * far the knee is still too low when no roll is enough
   */
  clear(p: RigPose, t: Trunk, side: Side, least: number): number {
    const { hip, along, knee, length, pole } = this.leg(p, t, side);
    if (knee[2] >= least) return 0;
    const { thigh, shin } = this;
    const c = (thigh * thigh + length * length - shin * shin) / (2 * thigh * length);
    const out = thigh * Math.sqrt(Math.max(1e-9, 1 - c * c));
    const across = cross(along, pole);
    const most = Math.hypot(pole[2], across[2]);
    const need = (least - hip[2] - along[2] * thigh * c) / out / Math.max(most, 1e-6);
    const top = Math.atan2(across[2], pole[2]);
    // Pointing straight down, as when she kneels or lies on her belly, the hips lift instead
    if (need > 0.98 || Math.abs(top) > 2.6) return least - knee[2];
    const spread = Math.acos(clamp(need, -1, 1));
    const roll = top > 0 ? top - spread : top + spread;
    p[`pole${side}`] = turn(about(along, roll / RAD), pole);
    return 0;
  }
  private leg(p: RigPose, t: Trunk, side: Side) {
    const hip = this.hip(t, side);
    const d = sub(this.ankle(p, side), hip);
    const { thigh, shin } = this;
    const length = Math.min(size(d), (thigh + shin) * 0.9999);
    const along = unit(d);
    const c = (thigh * thigh + length * length - shin * shin) / (2 * thigh * length);
    const pole = this.pole(p, t, side, along);
    const knee = add(add(hip, mul(along, thigh * c)), mul(pole, thigh * Math.sqrt(Math.max(0, 1 - c * c))));
    return { hip, along, length, pole, knee };
  }
  knee(p: RigPose, side: Side, t = this.trunk(p)) {
    return this.leg(p, t, side).knee;
  }

  /** A shin's own turn: along it, and the way its front faces. A foot in the air goes with it */
  shinTurn(p: RigPose, side: Side, t = this.trunk(p)): Turn {
    const { along, pole, knee } = this.leg(p, t, side);
    const shin = sub(this.ankle(p, side), knee);
    return frame(shin, cross(shin, cross(pole, along)));
  }
  /** How far the toes are turned from where the front of the shin faces, in degrees; counts less the more the foot points */
  toesOut(p: RigPose, side: Side, t = this.trunk(p)) {
    const m = this.shinTurn(p, side, t);
    const own = turn(back(m), turn(footTurn(p[`foot${side}`]), [0, -1, 0]));
    return { turned: Math.atan2(own[2], own[1]) / RAD, sure: soft((0.9 - Math.abs(own[0])) / 0.25) };
  }
  /** Turns a foot about its ankle */
  turnFoot(p: RigPose, side: Side, to: Turn) {
    const foot = p[`foot${side}`];
    const ball = sub(this.ankle(p, side), turn(to, forSide(sub(this.A, BALL), side)));
    p[`foot${side}`] = [...ball, ...hipAngles(to, foot.slice(3, 6)), foot[6]];
  }
  /** How high the lowest part of a foot is */
  sole(p: RigPose, side: Side) {
    const foot = p[`foot${side}`], to = footTurn(foot);
    // The toes' tip, the ball and the heel; where toes bend on the mat their tip doesn't count
    return Math.min(...[[0, 0, -0.024], [0, 0.17, -0.02], ...(foot[6] > 20 ? [] : [[0, -0.06, -0.015]])].map((v) => foot[2] + turn(to, v)[2]));
  }

  /** Which way a knee points, how far out of a straight leg it is, and how high */
  bend(p: RigPose, side: Side, t = this.trunk(p)) {
    const { hip, along, pole, knee } = this.leg(p, t, side);
    return { way: pole, out: size(square(sub(knee, hip), along)), height: knee[2] };
  }

  /** Every joint's turn from its parent, as x, y, z, w one after another, and the hips' shift */
  pack(p: RigPose, turns: Float32Array, at: number, shift: Float32Array, shiftAt: number) {
    const t = this.trunk(p);
    const D: Record<string, Turn> = { ...t.turns };
    const X = [1, 0, 0];
    for (const side of SIDES) {
      const lift = p[`plant${side}`] ? NONE : aboutY(-1.6 * p.breath);
      const arm = this.arm(p[`arm${side}`]).turns;
      for (const name in arm) {
        const own = LIFTED.has(name) ? times(lift, arm[name]) : arm[name];
        D[`${name}.${side}`] = times(t.chest, side === "L" ? own : flipTurn(own));
      }
      const { hip, along, length, pole, knee } = this.leg(p, t, side);
      const hinge = cross(pole, along);
      const thigh = times(frame(sub(knee, hip), hinge), back(frame(sub(forSide(this.K, side), forSide(this.Hip, side)), X)));
      const shin = times(frame(sub(add(hip, mul(along, length)), knee), hinge), back(frame(sub(forSide(this.A, side), forSide(this.K, side)), X)));
      const foot = footTurn(p[`foot${side}`]);
      D[`pelvis.${side}`] = t.turns.root;
      D[`upperleg01.${side}`] = D[`upperleg02.${side}`] = thigh;
      D[`lowerleg01.${side}`] = D[`lowerleg02.${side}`] = shin;
      D[`foot.${side}`] = foot;
      const toes = times(foot, aboutX(-p[`foot${side}`][6]));
      for (let i = 1; i <= 5; i++) D[`toe${i}-1.${side}`] = toes;
      const curl = p[`curl${side}`];
      for (const { name, finger, joint, along: rest } of this.fingers) {
        const own = arc(rest, this.fingerWay(finger, joint, curl));
        D[`${name}.${side}`] = times(D[`wrist.${side}`], side === "L" ? own : flipTurn(own));
      }
    }
    for (let j = 0; j < this.names.length; j++) {
      const world = D[this.names[j]];
      const parent = this.parents[j];
      quaternion(parent < 0 ? world : times(back(D[this.names[parent]]), world), turns, at + j * 4);
    }
    for (let i = 0; i < 3; i++) shift[shiftAt + i] = t.shift[i];
  }

  private fingerWay(finger: number, joint: number, curl: number): Vec {
    if (finger === 1) {
      const a = (26 - 7 * joint) * RAD;
      return unit(add(add(mul(this.finger0, Math.cos(a)), mul(this.thumb, Math.sin(a))), mul(this.palm0, 0.16)));
    }
    const bent = about(this.side0, this.curl * curl * (joint - 0.4) * (1 + 0.08 * (finger - 3)));
    return turn(bent, turn(about(this.palm0, this.fan * (finger - 3)), this.finger0));
  }
}

/** How each miss changes with each angle */
function slopesOf(miss: (q: Vec) => Vec, q: Vec, r: Vec): Vec[] {
  return q.map((_, k) => {
    const moved = q.slice();
    moved[k] += 0.05;
    return miss(moved).map((v, i) => (v - r[i]) / 0.05);
  });
}
const gram = (rows: Vec[]) => rows.map((a) => rows.map((b) => a.reduce((sum, v, i) => sum + v * b[i], 0)));

/** Solves A x = b, changing both */
function linear(A: Vec[], b: Vec): Vec {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[best][c])) best = r;
    [A[c], A[best]] = [A[best], A[c]];
    [b[c], b[best]] = [b[best], b[c]];
    for (let r = c + 1; r < n; r++) {
      const k = A[r][c] / A[c][c];
      for (let i = c; i < n; i++) A[r][i] -= k * A[c][i];
      b[r] -= k * b[c];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r];
    for (let i = r + 1; i < n; i++) sum -= A[r][i] * x[i];
    x[r] = sum / A[r][r];
  }
  return x;
}

function quaternion(m: Turn, out: Float32Array | number[], at: number) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const t = [1 + a - e - i, 1 - a + e - i, 1 - a - e + i, 1 + a + e + i];
  const k = t.indexOf(Math.max(...t));
  const q = [[t[0], d + b, c + g, h - f], [d + b, t[1], h + f, c - g], [c + g, h + f, t[2], d - b], [h - f, c - g, d - b, t[3]]][k];
  const n = Math.hypot(...q);
  for (let j = 0; j < 4; j++) out[at + j] = q[j] / n;
}
