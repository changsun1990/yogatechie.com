import { isCustomPoseId, type PoseEntry } from "../../lib/models";
import { KNOWN } from "./live/known";

/** Whether the 3D teacher can show a flow: she knows every library pose in it. Poses the user made up are left out */
export function canWatch(sections: { poses: PoseEntry[] }[]) {
  const poses = sections.flatMap((section) => section.poses).filter((entry) => !isCustomPoseId(entry.poseId));
  return poses.length > 0 && poses.every((entry) => KNOWN.has(entry.poseId));
}
