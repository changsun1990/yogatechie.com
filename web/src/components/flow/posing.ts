import * as THREE from "three";
import { BODY_POSES, type BodyPoseSpec, type Joint, type Reach } from "./bodyPoses";

/** Parents before children */
export const JOINTS: Joint[] = [
  "hips", "spine", "chest", "neck", "head",
  "shoulderL", "elbowL", "wristL", "shoulderR", "elbowR", "wristR",
  "hipL", "kneeL", "ankleL", "hipR", "kneeR", "ankleR",
];

const PARENT: Record<Joint, Joint | null> = {
  hips: null, spine: "hips", chest: "spine", neck: "chest", head: "neck",
  shoulderL: "chest", elbowL: "shoulderL", wristL: "elbowL",
  shoulderR: "chest", elbowR: "shoulderR", wristR: "elbowR",
  hipL: "hips", kneeL: "hipL", ankleL: "kneeL",
  hipR: "hips", kneeR: "hipR", ankleR: "kneeR",
};

/** A whole-body pose, ready to show or blend: each joint's turn, where the hips are and which way she faces */
export interface BodyPose {
  turns: Record<Joint, THREE.Quaternion>;
  /** Meters in her own frame: x to her left, y forward */
  at: THREE.Vector2;
  /** Radians she turns from facing the front, about the vertical */
  facing: number;
}

// The teacher's measurements in meters, for reaching: her left shoulder from the base of her chest, facing +z
const SHOULDER = new THREE.Vector3(0.16, 0.216, 0.012);
const UPPER_ARM = 0.242;
const FOREARM = 0.223;

const DEGREES = Math.PI / 180;

/** A pose from BODY_POSES, on its other side when mirrored */
export function bodyPose(poseId: string, mirror = false): BodyPose {
  const pose = resolve(BODY_POSES[poseId] ?? {});
  return mirror ? mirrored(pose) : pose;
}

/** The positions a moving pose, like Cat-Cow, goes through after its own, on the same side */
export function flowPoses(poseId: string, mirror = false): BodyPose[] {
  return (BODY_POSES[poseId]?.flow ?? []).map((key) => bodyPose(key, mirror));
}

export function emptyPose(): BodyPose {
  return resolve({});
}

/** Between a and b; t from 0 to 1 */
export function blend(a: BodyPose, b: BodyPose, t: number, out: BodyPose) {
  for (const name of JOINTS) out.turns[name].slerpQuaternions(a.turns[name], b.turns[name], t);
  out.at.lerpVectors(a.at, b.at, t);
  out.facing = a.facing + (b.facing - a.facing) * t;
}

export function copyPose(from: BodyPose, out: BodyPose) {
  blend(from, from, 0, out);
}

/** Each joint's turn from standing, counting the joints above it */
export function worldTurns(pose: BodyPose, out: Record<Joint, THREE.Quaternion>) {
  for (const name of JOINTS) {
    const parent = PARENT[name];
    (out[name] ??= new THREE.Quaternion()).copy(parent ? out[parent] : IDENTITY).multiply(pose.turns[name]);
  }
  return out;
}

const IDENTITY = new THREE.Quaternion();

function resolve(spec: BodyPoseSpec): BodyPose {
  const turns = {} as Record<Joint, THREE.Quaternion>;
  for (const name of JOINTS) {
    const [x, y, z] = spec.joints?.[name] ?? [0, 0, 0];
    turns[name] = new THREE.Quaternion().setFromEuler(new THREE.Euler(x * DEGREES, y * DEGREES, z * DEGREES, "ZXY"));
  }
  if (spec.reachL) reach(turns, "L", spec.reachL);
  if (spec.reachR) reach(turns, "R", spec.reachR);
  return { turns, at: new THREE.Vector2(...(spec.at ?? [0, 0])), facing: (spec.facing ?? 0) * DEGREES };
}

/** Bends the arm so the wrist lands on its spot, with the elbow pointing the given way */
function reach(turns: Record<Joint, THREE.Quaternion>, side: "L" | "R", { hand, elbow }: Reach) {
  const shoulder = SHOULDER.clone().setX(side === "L" ? SHOULDER.x : -SHOULDER.x);
  const toHand = new THREE.Vector3(...hand).sub(shoulder);
  const distance = THREE.MathUtils.clamp(toHand.length(), UPPER_ARM - FOREARM + 1e-3, UPPER_ARM + FOREARM - 1e-3);
  const along = toHand.normalize();
  const pole = new THREE.Vector3(...elbow).normalize();
  const out = pole.clone().addScaledVector(along, -pole.dot(along)).normalize();
  const cos = (UPPER_ARM ** 2 + distance ** 2 - FOREARM ** 2) / (2 * UPPER_ARM * distance);
  const elbowAt = shoulder.clone().addScaledVector(along, UPPER_ARM * cos).addScaledVector(out, UPPER_ARM * Math.sqrt(1 - cos * cos));
  const upper = elbowAt.clone().sub(shoulder).normalize();
  const fore = shoulder.clone().addScaledVector(along, distance).sub(elbowAt).normalize();
  let bend = fore.clone().addScaledVector(upper, -fore.dot(upper));
  if (bend.lengthSq() < 1e-6) bend = pole.clone().addScaledVector(upper, -pole.dot(upper));
  bend.normalize();
  // The arm hangs down its own -y and the elbow bends toward its +z
  const down = upper.clone().negate();
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(down, bend), down, bend);
  turns[`shoulder${side}`] = new THREE.Quaternion().setFromRotationMatrix(basis);
  turns[`elbow${side}`] = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -upper.angleTo(fore));
}

/** The same pose on the other side, mirrored through her own middle so she keeps facing the same way */
function mirrored(pose: BodyPose): BodyPose {
  const turns = {} as Record<Joint, THREE.Quaternion>;
  for (const name of JOINTS) {
    const q = pose.turns[otherSide(name)];
    turns[name] = new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
  }
  return { turns, at: new THREE.Vector2(-pose.at.x, pose.at.y), facing: pose.facing };
}

const otherSide = (name: Joint) =>
  (name.endsWith("L") ? `${name.slice(0, -1)}R` : name.endsWith("R") ? `${name.slice(0, -1)}L` : name) as Joint;
