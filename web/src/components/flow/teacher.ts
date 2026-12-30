import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Joint } from "./bodyPoses";
import { worldTurns, type BodyPose } from "./posing";

// The teacher is a MakeHuman character (CC0) made in Blender with its game-engine skeleton, painted in flat colors
// and given hair with a bun (scripts/flow), exported to public/flow/teacher.glb. Her right leg and wrist are
// terracotta and her left ones teal, so viewers can tell the sides apart. She faces +z with her left toward +x,
// like the poses.

export const SIDE_COLORS = { right: "#e8764f", left: "#1c7770" };
/** As painted on her (paint_teacher.py), for the eyes */
const SKIN = "#f6c6a3";
const HAIR = "#3a2419";

/** The bone each joint of a pose turns */
const BONES: Record<Joint, string> = {
  hips: "pelvis", spine: "spine_01", chest: "spine_03", neck: "neck_01", head: "head",
  shoulderL: "upperarm_l", elbowL: "lowerarm_l", wristL: "hand_l",
  shoulderR: "upperarm_r", elbowR: "lowerarm_r", wristR: "hand_r",
  hipL: "thigh_l", kneeL: "calf_l", ankleL: "foot_l",
  hipR: "thigh_r", kneeR: "calf_r", ankleR: "foot_r",
};

/** Bones that can touch the floor, and how far their joint sits above it when they do */
const CONTACTS: [string, number][] = [
  ["ball_l", 0.012], ["ball_r", 0.012], ["foot_l", 0.068], ["foot_r", 0.068],
  ["middle_03_l", 0.012], ["middle_03_r", 0.012], ["calf_l", 0.05], ["calf_r", 0.05],
  ["pelvis", 0.1], ["head", 0.1],
];

const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);

export class Teacher {
  private readonly bones: THREE.Bone[] = [];
  private readonly byName = new Map<string, THREE.Bone>();
  /** Each bone's turn standing with the arms at the sides, as the poses start from */
  private readonly restWorld = new Map<THREE.Bone, THREE.Quaternion>();
  private readonly restLocal = new Map<THREE.Bone, THREE.Quaternion>();
  private readonly jointOf = new Map<THREE.Bone, Joint>();
  private readonly world = {} as Record<Joint, THREE.Quaternion>;
  private readonly q = new THREE.Quaternion();
  private readonly parentQ = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();

  private constructor(readonly object: THREE.Object3D) {
    object.traverse((node) => {
      if (node instanceof THREE.Bone) {
        this.bones.push(node);
        this.byName.set(node.name, node);
      }
      if (node instanceof THREE.Mesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        node.frustumCulled = false;
        node.material = dress(node.material as THREE.MeshStandardMaterial);
      }
    });
    for (const [joint, name] of Object.entries(BONES) as [Joint, string][]) this.jointOf.set(this.bone(name), joint);
    this.standAtRest();
    this.addWristbands();
  }

  static async load(url: string) {
    const gltf = await new GLTFLoader().loadAsync(url);
    return new Teacher(gltf.scene);
  }

  /** Puts her in a pose, standing on the floor at the given height */
  show(pose: BodyPose, floor: number) {
    // Turned to face her way first: each bone's turn is measured from there
    this.object.rotation.y = pose.facing;
    this.object.position.set(pose.at.x, 0, pose.at.y).applyAxisAngle(UP, pose.facing);
    this.object.updateMatrixWorld(true);
    worldTurns(pose, this.world);
    for (const bone of this.bones) {
      const joint = this.jointOf.get(bone);
      let target: THREE.Quaternion | undefined;
      if (joint) target = this.q.copy(this.world[joint]);
      else if (bone.name === "spine_02") target = this.q.slerpQuaternions(this.world.spine, this.world.chest, 0.5);
      else if (bone.name.startsWith("clavicle_")) target = this.shrug(bone.name.endsWith("_l"));
      if (target) {
        target.premultiply(this.object.quaternion).multiply(this.restWorld.get(bone)!);
        bone.parent!.getWorldQuaternion(this.parentQ);
        bone.quaternion.copy(this.parentQ.invert().multiply(target));
      } else {
        bone.quaternion.copy(this.restLocal.get(bone)!);
      }
      bone.updateMatrixWorld();
    }

    this.object.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const [name, clearance] of CONTACTS) lowest = Math.min(lowest, this.bone(name).getWorldPosition(this.v).y - clearance);
    this.object.position.y = floor - lowest;
    this.object.updateMatrixWorld(true);
  }

  /** The collarbone rises as the arm goes up past the shoulder, as a real one does */
  private shrug(left: boolean) {
    const arm = this.v.copy(DOWN).applyQuaternion(this.world[left ? "shoulderL" : "shoulderR"]);
    const lift = THREE.MathUtils.clamp((arm.dot(UP) + 0.3) / 1.3, 0, 1) * 20 * (Math.PI / 180);
    return this.q.copy(this.world.chest).multiply(this.parentQ.setFromAxisAngle(FORWARD, left ? lift : -lift));
  }

  /** A band on each wrist, carried by the forearm */
  private addWristbands() {
    for (const side of ["l", "r"] as const) {
      const elbow = this.bone(`lowerarm_${side}`).getWorldPosition(new THREE.Vector3());
      const wrist = this.bone(`hand_${side}`).getWorldPosition(new THREE.Vector3());
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.029, 0.03, 28), matte(side === "l" ? SIDE_COLORS.left : SIDE_COLORS.right));
      band.position.lerpVectors(elbow, wrist, 0.86);
      band.quaternion.setFromUnitVectors(UP, wrist.clone().sub(elbow).normalize());
      band.castShadow = true;
      this.bone(`lowerarm_${side}`).attach(band);
    }
  }

  private bone(name: string) {
    const bone = this.byName.get(name);
    if (!bone) throw new Error(`The teacher has no ${name} bone`);
    return bone;
  }

  /** Brings her from the model's A-pose to standing with the arms at the sides, palms in, feet forward */
  private standAtRest() {
    const root = this.object;
    root.updateMatrixWorld(true);
    const at = (name: string) => this.bone(name).getWorldPosition(new THREE.Vector3());
    const turnWorld = (name: string, delta: THREE.Quaternion) => {
      const bone = this.bone(name);
      const world = bone.getWorldQuaternion(new THREE.Quaternion());
      const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
      bone.quaternion.copy(parent.invert().multiply(delta.multiply(world)));
      root.updateMatrixWorld(true);
    };
    const aim = (name: string, child: string, direction: THREE.Vector3) => {
      const from = at(child).sub(at(name)).normalize();
      turnWorld(name, new THREE.Quaternion().setFromUnitVectors(from, direction));
    };
    /** Turns a bone about the vertical so a line across it points the given way on the floor */
    const face = (name: string, a: string, b: string, direction: THREE.Vector3) => {
      const across = at(b).sub(at(a)).setY(0).normalize();
      const angle = Math.atan2(across.x, across.z) - Math.atan2(direction.x, direction.z);
      turnWorld(name, new THREE.Quaternion().setFromAxisAngle(UP, -angle));
    };

    for (const side of ["l", "r"]) {
      const out = side === "l" ? 1 : -1;
      aim(`upperarm_${side}`, `lowerarm_${side}`, new THREE.Vector3(out * 0.1, -1, 0).normalize());
      aim(`lowerarm_${side}`, `hand_${side}`, DOWN);
      aim(`hand_${side}`, `middle_01_${side}`, DOWN);
      // Thumb forward, so the palm faces the thigh
      face(`upperarm_${side}`, `index_01_${side}`, `pinky_01_${side}`, new THREE.Vector3(0, 0, -1));

      const footFlat = this.bone(`foot_${side}`).getWorldQuaternion(new THREE.Quaternion());
      aim(`thigh_${side}`, `calf_${side}`, DOWN);
      aim(`calf_${side}`, `foot_${side}`, DOWN);
      const foot = this.bone(`foot_${side}`);
      const parent = foot.parent!.getWorldQuaternion(new THREE.Quaternion());
      foot.quaternion.copy(parent.invert().multiply(footFlat));
      root.updateMatrixWorld(true);
      face(`thigh_${side}`, `foot_${side}`, `ball_${side}`, new THREE.Vector3(out * 0.12, 0, 1).normalize());
    }

    for (const bone of this.bones) {
      this.restLocal.set(bone, bone.quaternion.clone());
      this.restWorld.set(bone, bone.getWorldQuaternion(new THREE.Quaternion()));
    }
  }
}

/** Flat colors that take soft light, like the illustrations; the eyes become skin, for a calm, simple face */
function dress(material: THREE.MeshStandardMaterial): THREE.Material {
  if (/body/.test(material.name)) return new THREE.MeshStandardMaterial({ name: material.name, map: material.map, roughness: 0.9 });
  // A soft sheen on the hair
  if (/hair/.test(material.name)) return new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.55 });
  return matte(SKIN);
}

function matte(color: string) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
}
