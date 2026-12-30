// How the 3D figure holds each pose, by pose id. Kept free of three.js so pages can check for a pose cheaply.
//
// Angles are degrees from standing with the arms at the sides, turned in the order y, x, z:
//   hips, spine, neck, head: x folds forward (+) or arches back, y twists toward her left (+), z bends to her
//   right (+); the hips turn the whole body
//   arms and legs: x swings the limb back (+) or forward, y rolls it outward on the left (+), z swings a left limb
//   out to her left (+); the right side's y and z go the other way, which both() takes care of
//   elbows bend with -x, knees with +x; a left wrist bends toward the back of the hand with +z
// A one-sided pose works the side it says, as in its photo; its other side mirrors it through her middle, so she
// keeps facing the same way. Keys starting with _ are positions a moving pose goes through, not library poses.

export type Angles = [x: number, y: number, z: number];

export type Joint =
  | "hips" | "spine" | "chest" | "neck" | "head"
  | "shoulderL" | "elbowL" | "wristL" | "shoulderR" | "elbowR" | "wristR"
  | "hipL" | "kneeL" | "ankleL" | "hipR" | "kneeR" | "ankleR";

/** Where a wrist goes in the chest's space (meters: x to her left, y up, z forward), and which way the elbow points */
export interface Reach {
  hand: [number, number, number];
  elbow: [number, number, number];
}

export interface BodyPoseSpec {
  joints?: Partial<Record<Joint, Angles>>;
  reachL?: Reach;
  reachR?: Reach;
  /** Where the hips are over the mat, in meters in her own frame: x to her left, y forward */
  at?: [number, number];
  /** Degrees she turns from facing the front; -90 lies along the mat, head toward its near end */
  facing?: number;
  /** The pose to come back through on the way to its other side, such as standing tall between two twists */
  between?: string;
  /** For a pose done one side at a time, the side it works as given here */
  side?: "right" | "left";
  /** For a moving pose, like Cat-Cow, the positions it goes through and back, a breath each */
  flow?: string[];
}

/** The same angles on both sides: z and y mirror on the right */
const both = (joint: "shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle", [x, y, z]: Angles) => ({
  [`${joint}L`]: [x, y, z],
  [`${joint}R`]: [x, -y, -z],
}) as Partial<Record<Joint, Angles>>;

const standingArms = { ...both("shoulder", [0, 12, 6]), ...both("elbow", [-6, 0, 0]) };

/** On hands and knees: hips over knees, shoulders over wrists, palms flat with the fingers forward */
const allFours = (pelvis: number, spine: number, chest: number): Partial<Record<Joint, Angles>> => ({
  hips: [pelvis, 0, 0], spine: [spine, 0, 0], chest: [chest, 0, 0],
  ...both("hip", [-pelvis, 0, 0]), ...both("knee", [90, 0, 0]), ...both("ankle", [55, 0, 0]),
  // The arms hang straight down, however the back curves
  ...both("shoulder", [-(pelvis + spine + chest), -90, 0]), ...both("wrist", [0, 0, 80]),
});

// The shoulders sit a little higher than the hips, as the arms are longer than the thighs
const tabletop: BodyPoseSpec = { joints: allFours(80, 0, 0), at: [0, -0.05], facing: -90 };

export const BODY_POSES: Record<string, BodyPoseSpec> = {
  "mountain-pose": {
    joints: { chest: [-2, 0, 0], ...standingArms },
  },
  "arms-overhead": {
    joints: { chest: [-6, 0, 0], neck: [-4, 0, 0], head: [-12, 0, 0], ...both("shoulder", [-172, 0, 4]) },
  },
  // Bending to her right with the hands together overhead, the hips easing the other way
  "standing-side-stretch": {
    joints: {
      spine: [0, 0, 10], chest: [-3, 0, 14], neck: [0, 0, 6],
      ...both("shoulder", [-172, 0, 18]),
      hipL: [0, 0, -3], hipR: [0, 0, -3], ankleL: [0, 0, 3], ankleR: [0, 0, 3],
    },
    at: [0.045, 0],
    between: "arms-overhead",
    side: "right",
  },
  // Turning to her right: the left hand on the right shoulder, the right hand behind the back
  "standing-spinal-twist-pose": {
    joints: { spine: [0, -18, 0], chest: [0, -26, 0], neck: [0, -12, 0], head: [0, -22, 0] },
    reachL: { hand: [-0.1, 0.14, 0.12], elbow: [0.2, -0.6, 1] },
    reachR: { hand: [0.06, -0.2, -0.15], elbow: [-1, -0.2, -0.8] },
    between: "mountain-pose",
    side: "right",
  },

  "tabletop-pose": tabletop,
  // Sitting back on the heels, folded over the thighs, forehead down and arms long on the mat
  "child-pose": {
    joints: {
      hips: [66, 0, 0], spine: [25, 0, 0], chest: [20, 0, 0], neck: [10, 0, 0], head: [15, 0, 0],
      ...both("hip", [-120, 0, 0]), ...both("knee", [146, 0, 0]), ...both("ankle", [75, 0, 0]),
      ...both("shoulder", [-180, -90, 6]), ...both("wrist", [0, 0, 15]),
    },
    at: [0, -0.42],
    facing: -90,
  },
  "cat-cow-flow": { ...tabletop, flow: ["_cow", "_cat"] },
  // Cow: the belly drops, the chest and gaze lift. Cat: the back rounds up, the chin tucks
  "_cow": { ...tabletop, joints: { ...allFours(92, -10, -5), neck: [-12, 0, 0], head: [-15, 0, 0] } },
  "_cat": { ...tabletop, joints: { ...allFours(68, 10, 5), neck: [15, 0, 0], head: [20, 0, 0] } },
  // The right arm reaches up as the chest opens to the right, then threads under the left arm, right shoulder and
  // ear to the mat
  "thread-needle-flow": { ...tabletop, flow: ["_thread-reach", "_thread-under"], side: "right", between: "tabletop-pose" },
  "_thread-reach": {
    ...tabletop,
    joints: {
      ...allFours(80, 0, 0), spine: [0, -25, 0], chest: [0, -40, 0], neck: [0, -15, 0], head: [0, -20, 0],
      shoulderL: [-40, -90, 90], elbowL: [-50, 0, 0], shoulderR: [25, 0, -90], wristR: [0, 0, 0],
    },
  },
  "_thread-under": {
    ...tabletop,
    joints: {
      ...allFours(80, 0, 0), spine: [35, 25, 0], chest: [25, 40, 0], neck: [0, 20, 0], head: [0, 15, 0],
      shoulderL: [-25, -90, -90], elbowL: [-90, 0, 0], shoulderR: [-70, 90, 140], wristR: [0, 0, 0],
    },
  },
  // Hips high, a long line from the hands to the hips, heels reaching toward the mat
  "downward-facing-dog": {
    joints: {
      hips: [135, 0, 0], spine: [5, 0, 0],
      ...both("hip", [-105, 0, 0]), ...both("ankle", [-20, 0, 0]),
      ...both("shoulder", [-170, -90, 6]), ...both("wrist", [0, 0, 45]),
    },
    at: [0, -0.12],
    facing: -90,
  },
};

export const hasBodyPose = (poseId: string) => poseId in BODY_POSES && !poseId.startsWith("_");
