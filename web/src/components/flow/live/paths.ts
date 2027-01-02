import { armsApart, legsApart, smooth, turned } from "./apart";
import { SIDES, about, add, clamp, cross, mul, size, soft, sub, unit, hipTurn, hipAngles, toFour, fromFour, times, back, footTurn, turn, type Hand, type Rig, type RigPose, type Side, type Trunk, type Vec } from "./rig";

// How she gets from one pose to the next: feet step or slide on their own time, hands on the mat stay put until
// they lift, knees and elbows never flip or go through the mat. The same steps as the videos
// (source/v5-any-pose/anim2.py and extra.py), for any two poses.

const clock = (t: number) => ((u) => u ** 3 * (10 - 15 * u + 6 * u * u))(clamp(t));
const far = (a: Vec, b: Vec) => size(sub(a, b));
/** The short way round */
const nearTurn = (a: number, b: number) => a + ((((b - a + 180) % 360) + 360) % 360) - 180;
const HEIGHT = 2;

export const copyPose = (p: RigPose): RigPose => ({
  ...p, spine: p.spine.slice(), head: p.head.slice(), armL: p.armL.slice(), armR: p.armR.slice(), poleL: p.poleL.slice(), poleR: p.poleR.slice(),
  hip: p.hip.slice(), footL: p.footL.slice(), footR: p.footR.slice(),
});

/** The pose facing another way, turned about the mat's middle */
export function facing(p: RigPose, face: number): RigPose {
  const by = face - p.face;
  if (!by) return p;
  const s = Math.sin((by * Math.PI) / 180), c = Math.cos((by * Math.PI) / 180);
  const round = ([x, y, ...rest]: Vec): Vec => [c * x - s * y, s * x + c * y, ...rest];
  const foot = (f: Vec) => round([f[0], f[1], f[2], f[3] + by, ...f.slice(4)]);
  return { ...p, yaw: p.yaw + by, face, hip: round(p.hip), poleL: round(p.poleL), poleR: round(p.poleR), footL: foot(p.footL), footR: foot(p.footR) };
}

/** The pose on its other side, mirrored through her own middle */
export function mirrored(p: RigPose): RigPose {
  const own = facing({ ...p }, 0);
  const across = ([x, ...rest]: Vec): Vec => [-x, ...rest];
  const foot = (f: Vec): Vec => [-f[0], f[1], f[2], -f[3], f[4], -f[5], f[6]];
  const other = ([a, b, c]: Vec): Vec => [a, -b, -c];
  return facing({
    ...own, yaw: -own.yaw, tilt: -own.tilt, spine: other(own.spine), head: other(own.head), curlL: own.curlR, curlR: own.curlL, armL: own.armR, armR: own.armL,
    poleL: across(own.poleR), poleR: across(own.poleL), hip: across(own.hip), footL: foot(own.footR), footR: foot(own.footL), plantL: own.plantR, plantR: own.plantL,
  }, p.face);
}

/** Smoothly through values at given times, without stopping at them or going past them */
function through(keys: Vec[], at: number[], t: number): Vec {
  const last = keys.length - 1;
  let i = 0;
  while (i < last - 1 && t >= at[i + 1] - 1e-9) i++;
  const h = at[i + 1] - at[i], u = (t - at[i]) / h;
  const w0 = 2 * u ** 3 - 3 * u * u + 1, w1 = (u ** 3 - 2 * u * u + u) * h, w2 = -2 * u ** 3 + 3 * u * u, w3 = (u ** 3 - u * u) * h;
  const slope = (j: number, k: number) => {
    if (j === 0 || j === last) return 0;
    const before = (keys[j][k] - keys[j - 1][k]) / (at[j] - at[j - 1]), after = (keys[j + 1][k] - keys[j][k]) / (at[j + 1] - at[j]);
    if (before * after <= 0) return 0;
    const middle = (keys[j + 1][k] - keys[j - 1][k]) / (at[j + 1] - at[j - 1]);
    return Math.sign(middle) * Math.min(Math.abs(middle), 2.4 * Math.min(Math.abs(before), Math.abs(after)));
  };
  return keys[i].map((a, k) => w0 * a + w1 * slope(i, k) + w2 * keys[i + 1][k] + w3 * slope(i + 1, k));
}

/** How many degrees apart two turns are */
const apartBy = (a: Vec, b: Vec) => (2 * Math.acos(clamp(Math.abs(a.reduce((sum, v, i) => sum + v * b[i], 0)) / Math.hypot(...a) / Math.hypot(...b), 0, 1)) * 180) / Math.PI;
/** The turn this far from one to another, the short way and evenly */
function between4(a: Vec, b: Vec, t: number): Vec {
  const close = a.reduce((sum, v, i) => sum + v * b[i], 0);
  const angle = Math.acos(clamp(Math.abs(close), 0, 1)), to = close < 0 ? mul(b, -1) : b;
  if (angle < 0.01) return add(mul(a, 1 - t), mul(to, t));
  return add(mul(a, Math.sin((1 - t) * angle) / Math.sin(angle)), mul(to, Math.sin(t * angle) / Math.sin(angle)));
}

/** Resting on its top, or on the heel */
const resting = (f: Vec) => f[4] > 120 || f[4] < -40;

interface Step {
  foot: Vec;
  swing?: Vec;
  /** In the air, how the foot sits on its shin, as x, y, z, w, and how much that counts: less as it nears the mat */
  sits?: Vec;
  free?: number;
}

/** Each foot moves in its own part of the move, so one of them holds her up. A foot in the air also gets how its leg
 * swings from the hip, as a straight line from one place to the other could go through her */
function feet(chain: RigPose[], at: number[], t: number, swings: Record<Side, Vec[]>, sits: Record<Side, Vec[]>): Record<Side, Step> {
  const out = {} as Record<Side, Step>;
  let i = 0;
  while (i < at.length - 2 && t >= at[i + 1] - 1e-9) i++;
  const u = (t - at[i]) / (at[i + 1] - at[i]);
  SIDES.forEach((side, order) => {
    const other = side === "L" ? "R" : "L";
    const F = chain.map((p) => p[`foot${side}`].slice());
    for (let j = 1; j < F.length; j++) F[j][3] = nearTurn(F[j - 1][3], F[j][3]);
    // A foot passing through the air on the way glides on instead of stopping there
    for (let j = 1; j < F.length - 1; j++) {
      if (F[j][2] > 0.12 && t >= at[j - 1] && t <= at[j + 1]) {
        const whole = at[j + 1] - at[j - 1];
        const three = (keys: Vec[]) => through([keys[j - 1], keys[j], keys[j + 1]], [0, (at[j] - at[j - 1]) / whole, 1], (t - at[j - 1]) / whole);
        out[side] = { foot: three(F), swing: three(swings[side]), sits: three(sits[side]), free: 1 };
        return;
      }
    }
    const a = F[i], b = F[i + 1];
    const d = far(a, b), otherD = far(chain[i][`foot${other}`], chain[i + 1][`foot${other}`]);
    let q: Vec;
    let swing: Vec | undefined, sit: Vec | undefined, free = 0;
    if (d < 0.012 || Math.max(a[HEIGHT], b[HEIGHT]) > 0.12 || (resting(chain[i][`foot${side}`]) && resting(chain[i + 1][`foot${side}`]))) {
      q = add(a, mul(sub(b, a), clock(u)));
      if (d > 0.1 && Math.max(a[HEIGHT], b[HEIGHT]) > 0.12) {
        swing = add(swings[side][i], mul(sub7(swings[side][i + 1], swings[side][i]), clock(u)));
        sit = between4(sits[side][i], sits[side][i + 1], clock(u));
        free = 1;
      }
    } else {
      // She walks when both feet have far to go; one foot alone swings through in one step
      const steps = Math.min(d, otherD) > 0.3 ? Math.ceil(Math.max(d, otherD) / 0.5) : 1;
      // Coming onto her shins, or off them, both feet slide together
      const kneeling = [chain[i], chain[i + 1]].some((p) => p.footL[4] > 120 && p.footR[4] > 120);
      const both = otherD > 0.03 && !kneeling;
      const w = both ? 1 / (2 * steps) : 1;
      q = a.slice();
      let gone = 0;
      for (let k = 0; k < steps; k++) {
        const from = both ? (2 * k + (order ? 0 : 1)) * w : 0;
        const e = clock((u - from * 0.92 - 0.02) / (both ? w * 1.02 : 0.96));
        q = add(q, mul(sub(b, a), e / steps));
        gone += e / steps;
        free = Math.max(free, soft(1.5 * Math.sin(Math.PI * e)));
        q[HEIGHT] += Math.min(0.1, 0.04 + (0.12 * d) / steps) * Math.sin(Math.PI * e);
      }
      sit = between4(sits[side][i], sits[side][i + 1], gone);
      // Turned the short way, not angle by angle
      const lies = between4(toFour(footTurn(a)), toFour(footTurn(b)), gone);
      q = [...q.slice(0, 3), ...hipAngles(fromFour(lies), q.slice(3, 6)), q[6]];
    }
    const pitch = q[4];
    if (pitch > 0 && pitch < 150 && q[HEIGHT] < 0.12) {
      q[6] = Math.max(q[6], pitch < 80 ? pitch : 80 * (1 - soft((pitch - 80) / 70)));
      q[HEIGHT] = Math.max(q[HEIGHT], 0.024 + 0.034 * Math.sin(Math.PI * clamp((pitch - 70) / 80)));
    }
    out[side] = { foot: q, swing, sits: sit, free };
  });
  return out;
}

const LAG: Record<string, number> = { spine: 0.03, head: 0.06, armL: 0.04, armR: 0.04 };

interface Between {
  pose: RigPose;
  /** Where a hand on the mat should be, and how much to hold it there */
  hands: Partial<Record<Side, { hand: Hand; hold: number }>>;
  /** How a foot in the air sits on its shin, how much that counts, and how the foot would be turned otherwise */
  sits: Partial<Record<Side, { on: Vec; free: number; lies: Vec; stepping: boolean }>>;
}

const mixHand = (a: Hand, b: Hand, t: number): Hand => ({
  mid: add(a.mid, mul(sub(b.mid, a.mid), t)), palm: add(a.palm, mul(sub(b.palm, a.palm), t)), finger: add(a.finger, mul(sub(b.finger, a.finger), t)),
});

/** When she passes each pose on the way, from 0 to 1: longer for bigger moves */
function passing(chain: RigPose[]) {
  const legs = chain.slice(1).map((p, i) => 0.35 + far(chain[i].hip, p.hip) + Math.abs(chain[i].pitch - p.pitch) / 200);
  const whole = legs.reduce((a, b) => a + b, 0);
  const at = [0];
  for (const leg of legs) at.push(at[at.length - 1] + leg / whole);
  at[at.length - 1] = 1;
  return at;
}

class Mover {
  readonly at: number[];
  private thighs: Record<Side, Vec[]>;
  private yaws: Vec[];
  /** How her hips are turned in each pose. Empty when two are so far apart that the way round has to come from the angles */
  private hips: Vec[] = [];
  private holds: Record<Side, (Hand | null)[]>;
  private swings: Record<Side, Vec[]>;
  private sits: Record<Side, Vec[]>;

  private rig: Rig;
  private chain: RigPose[];

  constructor(rig: Rig, chain: RigPose[]) {
    this.rig = rig;
    this.chain = chain;
    this.at = passing(chain);
    const thighs = (side: Side) => {
      const turns = chain.map((p) => [rig.thighTurn(p, side)]);
      for (let i = 1; i < turns.length; i++) turns[i][0] = nearTurn(turns[i - 1][0], turns[i][0]);
      return turns;
    };
    this.thighs = { L: thighs("L"), R: thighs("R") };
    this.yaws = [[chain[0].yaw]];
    for (const p of chain.slice(1)) this.yaws.push([nearTurn(this.yaws[this.yaws.length - 1][0], p.yaw)]);
    const turns = chain.map(hipTurn);
    if (turns.every((t, i) => !i || turned(turns[i - 1], t) < 150)) {
      this.hips = turns.map(toFour);
      for (let i = 1; i < turns.length; i++) if (this.hips[i].reduce((sum, v, k) => sum + v * this.hips[i - 1][k], 0) < 0) this.hips[i] = mul(this.hips[i], -1);
    }
    this.swings = { L: chain.map((p) => rig.swing(p, "L")), R: chain.map((p) => rig.swing(p, "R")) };
    const sits = (side: Side) => {
      const all = chain.map((p) => toFour(times(back(rig.shinTurn(p, side)), footTurn(p[`foot${side}`]))));
      for (let i = 1; i < all.length; i++) if (all[i].reduce((sum, v, k) => sum + v * all[i - 1][k], 0) < 0) all[i] = mul(all[i], -1);
      return all;
    };
    this.sits = { L: sits("L"), R: sits("R") };
    const held = (side: Side) => chain.map((p) => (p[`plant${side}`] ? rig.hand(p, side) : null));
    this.holds = { L: held("L"), R: held("R") };
  }

  /** The frames, out of this many, at which she's in each of the poses */
  passes(frames: number): number[] {
    const ease = (v: number) => (this.chain.length === 2 ? clock(v) : soft(v));
    return this.at.map((at, j) => {
      if (!j) return 0;
      if (j === this.at.length - 1) return frames;
      let i = 1;
      while (i < frames - 1 && ease(i / frames) < at) i++;
      return i;
    });
  }

  between(t: number): Between {
    const { rig, chain, at } = this;
    const direct = chain.length === 2;
    const ease = (v: number) => (direct ? clock(v) : soft(v));
    const s = ease(t);
    const value = (key: string, pick: (p: RigPose) => Vec) => through(chain.map(pick), at, ease((t - (LAG[key] ?? 0)) / (1 - (LAG[key] ?? 0))));
    const step = feet(chain, at, s, this.swings, this.sits);
    const pose: RigPose = {
      yaw: through(this.yaws, at, s)[0], face: chain[chain.length - 1].face,
      pitch: value("pitch", (p) => [p.pitch])[0], tilt: value("tilt", (p) => [p.tilt])[0],
      spine: value("spine", (p) => p.spine), head: value("head", (p) => p.head),
      curlL: value("curlL", (p) => [p.curlL])[0], curlR: value("curlR", (p) => [p.curlR])[0],
      armL: value("armL", (p) => p.armL), armR: value("armR", (p) => p.armR),
      poleL: [0, -1, 0], poleR: [0, -1, 0], hip: value("hip", (p) => p.hip), footL: step.L.foot, footR: step.R.foot, plantL: false, plantR: false, breath: 0,
    };
    // Turned as one, the shortest way: angle by angle, rolling onto her side would lift her off the mat
    if (this.hips.length) [pose.yaw, pose.pitch, pose.tilt] = hipAngles(fromFour(through(this.hips, at, s)), [pose.yaw, pose.pitch, pose.tilt]);
    const trunk = rig.trunk(pose);
    for (const side of SIDES) {
      const { foot, swing } = step[side];
      if (!swing) continue;
      rig.swingTo(pose, trunk, side, swing, foot);
      // High enough over the mat to pass, without a jolt
      const ball = pose[`foot${side}`];
      const least = Math.min(chain[0][`foot${side}`][HEIGHT], chain[chain.length - 1][`foot${side}`][HEIGHT], 0.1) + 0.07 * soft(Math.min(s, 1 - s) / 0.15);
      const past = (least - ball[HEIGHT]) / 0.03;
      ball[HEIGHT] += (past > 20 ? least - ball[HEIGHT] : 0.03 * Math.log1p(Math.exp(past))) * soft(Math.min(s, 1 - s) / 0.1);
    }
    rig.settle(pose, soft(Math.min(s, 1 - s) / 0.12));
    const knees = () => {
      const trunk = rig.trunk(pose);
      for (const side of SIDES) rig.aim(pose, trunk, side, through(this.thighs[side], at, s)[0]);
    };
    knees();
    // Knees stay on top of the mat; at the ends they are where the poses have them
    const least = 0.052 - 0.1 * (1 - soft(Math.min(s, 1 - s) / 0.1));
    for (let round = 0; round < 10; round++) {
      const trunk = rig.trunk(pose);
      const low = Math.max(rig.clear(pose, trunk, "L", least), rig.clear(pose, trunk, "R", least));
      if (low < 0.002) break;
      pose.hip[HEIGHT] += low * 0.8;
      knees();
    }
    let i = 0;
    while (i < at.length - 2 && s >= at[i + 1] - 1e-9) i++;
    const u = (s - at[i]) / (at[i + 1] - at[i]);
    const hands: Between["hands"] = {};
    for (const side of SIDES) {
      const a = this.holds[side][i], b = this.holds[side][i + 1];
      if (a && b) {
        const d = far(a.mid, b.mid);
        const v = clock(d < 0.03 ? u : (u - (side === "R" ? 0 : 0.35)) / 0.65);
        const hand = mixHand(a, b, v);
        if (d > 0.03) hand.mid[HEIGHT] += 0.05 * Math.sin(Math.PI * v);
        hands[side] = { hand, hold: 1 };
      } else if (a && u < 0.35) hands[side] = { hand: a, hold: 1 - soft(u / 0.35) };
      else if (b && u > 0.65) hands[side] = { hand: b, hold: soft((u - 0.65) / 0.35) };
    }
    const sits: Between["sits"] = {};
    for (const side of SIDES) {
      const { sits: on, free = 0 } = step[side];
      if (on) sits[side] = { on, free, lies: toFour(footTurn(pose[`foot${side}`])), stepping: !step[side].swing };
    }
    return { pose, hands, sits };
  }
}

function reach(rig: Rig, side: Side, hand: Hand, trunk: Trunk, q: Vec) {
  return rig.nudge(q, { mid: rig.into(trunk, side, hand.mid), palm: rig.inward(trunk, side, hand.palm), finger: rig.inward(trunk, side, hand.finger) });
}

/** Lifts an arm that would go through the mat */
function offMat(rig: Rig, side: Side, trunk: Trunk, q: Vec) {
  const g = rig.arm(q);
  const mid = rig.out(trunk, side, g.mid), elbow = rig.out(trunk, side, g.elbow);
  let finger = rig.outward(trunk, side, g.finger), palm = rig.outward(trunk, side, g.palm);
  if (mid[2] >= 0.045 && elbow[2] >= 0.05 && mid[2] + 0.15 * Math.min(finger[2], 0) >= 0.03) return q;
  mid[2] = Math.max(mid[2], 0.045);
  elbow[2] = Math.max(elbow[2], 0.05);
  if (mid[2] + 0.15 * finger[2] < 0.03) {
    finger = unit([finger[0], finger[1], (0.03 - mid[2]) / 0.15]);
    palm = unit(sub(palm, mul(finger, palm[0] * finger[0] + palm[1] * finger[1] + palm[2] * finger[2])));
  }
  return rig.nudge(q, { mid: rig.into(trunk, side, mid), palm: rig.inward(trunk, side, palm), finger: rig.inward(trunk, side, finger), elbow: rig.into(trunk, side, elbow) });
}

/** The same pose with each arm turned the way nearest to how it was before */
export function like(rig: Rig, p: RigPose, before: RigPose): RigPose {
  const out = { ...p };
  for (const side of SIDES) {
    const q = p[`arm${side}`], from = before[`arm${side}`];
    const g = rig.arm(q);
    const r = rig.solve(from, { mid: g.mid, palm: g.palm, finger: g.finger, elbow: g.elbow }, new Array(7).fill(0.0008));
    const h = rig.arm(r);
    const facing_ = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const most = (a: Vec) => Math.max(...a.map((v, i) => Math.abs(v - from[i])));
    if (far(h.mid, g.mid) < 0.006 && far(h.elbow, g.elbow) < 0.012 && facing_(h.palm, g.palm) > 0.985 && facing_(h.finger, g.finger) > 0.985
      && Math.max(Math.abs(r[2]), Math.abs(r[4])) < 125 && most(r) < most(q)) out[`arm${side}`] = r;
  }
  return out;
}

/** Lifts a hand passing close over the mat, evenly over the frames around it, so no part of it goes through */
function above(rig: Rig, frames: RigPose[], side: Side) {
  const n = frames.length;
  const trunks = frames.map((p) => rig.trunk(p));
  const hands = frames.map((p, i) => rig.hand(p, side, trunks[i]));
  const need = hands.map(({ mid, palm, finger }) => {
    const across = cross(palm, finger);
    let low = 1;
    for (const a of [-0.09, 0, 0.1]) for (const b of [-0.045, 0, 0.045]) for (const c of [-0.022, 0.012]) low = Math.min(low, mid[2] + finger[2] * a + across[2] * b - c * palm[2]);
    return Math.max(0, 0.012 - low);
  });
  // The ends are as the poses have them
  need[0] = need[n - 1] = 0;
  if (Math.max(...need) < 0.004) return;
  const most = need.map((_, i) => Math.max(...need.slice(Math.max(0, i - 5), i + 6)));
  const window_ = Array.from({ length: 13 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 12));
  for (let i = 1; i < n - 1; i++) {
    let lift = 0;
    for (let j = 0; j < 13; j++) lift += (window_[j] / 6) * most[clamp(i + j - 6, 0, n - 1)];
    lift *= soft(Math.min(i, n - 1 - i) / 8);
    if (lift < 0.0005) continue;
    const hand = { ...hands[i], mid: add(hands[i].mid, [0, 0, lift]) };
    frames[i][`arm${side}`] = reach(rig, side, hand, trunks[i], frames[i][`arm${side}`]);
  }
}

/** Turns an arm into (and out of) the poses at the ends over half a second instead of in the last frame */
function easeEnds(rig: Rig, frames: RigPose[], over = 16, big = 2.4) {
  const last = frames.length - 1;
  if (last + 1 < 2 * over) return;
  for (const side of SIDES) {
    const arms = frames.map((p) => p[`arm${side}`]);
    const hands = frames.map((p) => rig.hand(p, side));
    for (const [end, next, way] of [[last, last - 1, -1], [0, 1, 1]]) {
      const change = sub7(arms[end], arms[next]);
      if (Math.max(...change.map(Math.abs)) < big) continue;
      const shift = { mid: sub(hands[end].mid, hands[next].mid), palm: sub(hands[end].palm, hands[next].palm), finger: sub(hands[end].finger, hands[next].finger) };
      for (let k = 1; k <= over; k++) {
        const i = end + way * k;
        const e = soft(1 - k / (over + 1));
        const hand = { mid: add(hands[i].mid, mul(shift.mid, e)), palm: add(hands[i].palm, mul(shift.palm, e)), finger: add(hands[i].finger, mul(shift.finger, e)) };
        frames[i][`arm${side}`] = reach(rig, side, hand, rig.trunk(frames[i]), add(arms[i], mul(change, e)));
      }
    }
  }
}
const sub7 = (a: Vec, b: Vec) => a.map((v, i) => v - b[i]);

/** Turns feet in the air with their shins, as an ankle only bends and turns so far */
function follow(rig: Rig, all: Between[]) {
  for (const side of SIDES) {
    const ups = all.map(({ pose, sits }) => (sits[side] ? toFour(times(rig.shinTurn(pose, side), fromFour(sits[side].on))) : undefined));
    const off = ups.map((up, i) => (up ? apartBy(all[i].sits[side]!.lies, up) : 0));
    for (let from = 0; from < all.length; from++) {
      const sit = all[from].sits[side];
      if (!sit) continue;
      // All of one step, or of several without a rest between them
      let to = from;
      while (to + 1 < all.length && all[to + 1].sits[side]?.stepping === sit.stepping) to++;
      // Stepping, it stays level as far as the ankle allows; lifted, or turning far over, it goes all the way with the leg
      const level = sit.stepping && Math.max(...off.slice(from, to + 1)) < 130;
      for (let i = from; i <= to; i++) {
        const { lies, free, stepping } = all[i].sits[side]!, { pose } = all[i];
        const share = level ? free * Math.max(0, 1 - 30 / Math.max(off[i], 1)) : stepping ? soft(Math.min(i - from, to - i) / 8) : free;
        rig.turnFoot(pose, side, fromFour(between4(lies, ups[i]!, share)));
        const low = 0.001 - rig.sole(pose, side);
        if (low > 0) pose[`foot${side}`] = pose[`foot${side}`].map((v, k) => (k === HEIGHT ? v + low : v));
      }
      from = to;
    }
  }
}

/** An ankle hardly turns, so a knee goes the way its toes point when they'd be too far from each other on the way */
function track(rig: Rig, frames: RigPose[], keys: number[]) {
  const n = frames.length;
  for (const side of SIDES) {
    const at = keys.map((k) => rig.toesOut(frames[k], side)).map(({ turned: v, sure }) => Math.max(25, sure > 0.1 ? Math.abs(v) : 0));
    for (let round = 0; round < 7; round++) {
      let i = 0, any = false;
      const over = frames.map((p, f) => {
        while (i < keys.length - 2 && f >= keys[i + 1]) i++;
        if (!f || f === n - 1) return [0];
        const { turned: v, sure } = rig.toesOut(p, side);
        const most = at[i] + (at[i + 1] - at[i]) * soft((f - keys[i]) / (keys[i + 1] - keys[i]));
        const past = Math.max(0, Math.abs(v) - most) * sure * Math.sign(v) * soft(Math.min(f, n - 1 - f) / 8);
        if (Math.abs(past) > 2) any = true;
        return [past];
      });
      if (!any) break;
      const eased = smooth(smooth(over, 2.5), 2.5);
      frames.forEach((p, f) => {
        const by = eased[f][0] * 1.2;
        if (Math.abs(by) < 0.2) return;
        const t = rig.trunk(p);
        const { way, height } = rig.bend(p, side, t);
        p[`pole${side}`] = turn(about(sub(rig.ankle(p, side), rig.hip(t, side)), by), way);
        rig.clear(p, t, side, Math.min(0.05, height));
      });
    }
  }
}

/** Knees that came too low are rolled up off the mat, or lifted with the hips where rolling isn't enough */
function offKnees(rig: Rig, frames: RigPose[]) {
  const n = frames.length;
  const ends = Math.min(...[frames[0], frames[n - 1]].flatMap((p) => SIDES.map((side) => rig.bend(p, side).height)), 0.045);
  for (let round = 0; round < 4; round++) {
    const low = frames.map((p, i) => {
      if (!i || i === n - 1) return [0];
      const t = rig.trunk(p);
      return [Math.max(0, ...SIDES.map((side) => rig.clear(p, t, side, ends)))];
    });
    if (Math.max(...low.map(([v]) => v)) < 0.004) break;
    const lift = smooth(low.map((_, i) => [Math.max(...low.slice(Math.max(0, i - 3), i + 4).map(([v]) => v))]), 2);
    frames.forEach((p, i) => {
      if (!i || i === n - 1 || lift[i][0] < 0.0005) return;
      p.hip = [p.hip[0], p.hip[1], p.hip[2] + lift[i][0] * soft(Math.min(i, n - 1 - i) / 5)];
      rig.settle(p, soft(Math.min(i, n - 1 - i) / (0.12 * n)));
    });
  }
}

/** Every frame of a move through the poses in order, and its last pose, arms turned the way they arrived */
export function move(rig: Rig, poses: RigPose[], frames: number, finish = true): RigPose[] {
  const chain = [poses[0]];
  for (const p of poses.slice(1)) chain.push(like(rig, p, chain[chain.length - 1]));
  const mover = new Mover(rig, chain);
  const all = Array.from({ length: frames + 1 }, (_, i) => mover.between(i / frames));
  const keys = mover.passes(frames);
  follow(rig, all);
  track(rig, all.map(({ pose }) => pose), keys);
  legsApart(rig, all.map(({ pose }) => pose), keys);
  follow(rig, all);
  offKnees(rig, all.map(({ pose }) => pose));
  const trunks = all.map(({ pose }) => rig.trunk(pose));
  for (const side of SIDES) {
    let x = all.map(({ pose }) => pose[`arm${side}`]);
    for (let round = 0; round < 3; round++) {
      x = x.map((q, i) => {
        if (i === 0 || i === frames) return q;
        let out = offMat(rig, side, trunks[i], q);
        const held = all[i].hands[side];
        if (held) {
          const near = reach(rig, side, held.hand, trunks[i], out);
          out = out.map((v, k) => v + (near[k] - v) * held.hold);
        }
        return out;
      });
      x = smooth(x, round < 2 ? 2.2 : 1.3);
    }
    x.forEach((q, i) => (all[i].pose[`arm${side}`] = q));
  }
  const out = all.map(({ pose }) => pose);
  armsApart(rig, out, keys, (i, side) => all[i].hands[side]?.hold ?? 0);
  if (finish) {
    // Exactly the poses at the ends, so nothing jumps when a hold starts
    for (const [i, p] of [[0, chain[0]], [frames, chain[chain.length - 1]]] as const) out[i] = { ...copyPose(p), yaw: nearTurn(out[i].yaw, p.yaw), footL: out[i].footL, footR: out[i].footR };
    for (const side of SIDES) above(rig, out, side);
    easeEnds(rig, out);
  }
  return out;
}

/** The pose this far into a breath; hands on the mat stay put */
export function held(rig: Rig, p: RigPose, breath: number): RigPose {
  const q = { ...p, breath };
  const trunk = rig.trunk(q);
  for (const side of SIDES) if (p[`plant${side}`]) q[`arm${side}`] = reach(rig, side, rig.hand(p, side), trunk, p[`arm${side}`]);
  return q;
}

/** Meters a second no part of her should pass */
const FASTEST = 1.2;

/**
 * How a move's frames are spread over time: slower where a part of her has far to go, so nothing rushes. Gives the
 * seconds it needs, at least `least`, and when each frame comes, from 0 to 1
 */
export function pace(rig: Rig, frames: RigPose[], least: number): { seconds: number; when: number[] } {
  const places = frames.map((pose) => {
    const trunk = rig.trunk(pose);
    return [trunk.at, ...SIDES.flatMap((side) => [rig.ankle(pose, side), rig.knee(pose, side, trunk), rig.hand(pose, side, trunk).mid, rig.out(trunk, side, rig.arm(pose[`arm${side}`]).elbow)])];
  });
  const steps = frames.length - 1;
  const need = places.slice(1).map((now, i) => Math.max(least / steps, ...now.map((v, k) => far(v, places[i][k]) / (k === 0 ? 0.7 : k % 4 === 0 ? 1.4 : 1) / FASTEST)));
  // Spread over the neighbors, so she slows down and speeds up gently
  const spread = need.map((_, i) => {
    let sum = 0, whole = 0;
    for (let j = -6; j <= 6; j++) {
      const w = Math.exp(-0.5 * (j / 2.5) ** 2);
      sum += w * Math.max(...need.slice(clamp(i + j - 1, 0, steps - 1), clamp(i + j + 2, 1, steps)));
      whole += w;
    }
    return sum / whole;
  });
  const seconds = spread.reduce((sum, v) => sum + v, 0);
  const when = [0];
  for (const v of spread) when.push(when[when.length - 1] + v / seconds);
  when[steps] = 1;
  return { seconds, when };
}

/** How far her hips and trunk go in a move, for how long it takes and which way to go */
export function effort(a: RigPose, b: RigPose) {
  const tip = turn(hipTurn(a), [0, 0, 1]), tip2 = turn(hipTurn(b), [0, 0, 1]);
  const reach_ = (s: Side) => far(a[`foot${s}`], b[`foot${s}`]);
  return far(a.hip, b.hip) + far(tip, tip2) * 0.35 + (reach_("L") + reach_("R")) * 0.3 + Math.abs(nearTurn(a.yaw, b.yaw) - a.yaw) / 300;
}
