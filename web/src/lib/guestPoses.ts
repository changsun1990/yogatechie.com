// Before making an account, people can browse the whole pose library and open a few poses in full. Which ones
// they've opened is remembered in this browser; opening one again doesn't count twice
const KEY = "guestPoses";

export const GUEST_POSE_LIMIT = 10;

/** Poses a guest has opened, at most GUEST_POSE_LIMIT */
export function guestPosesOpened(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Whether a guest can open this pose: one they've opened before, or a new one while under the limit */
export function guestMayOpen(poseId: string) {
  const opened = guestPosesOpened();
  return opened.includes(poseId) || opened.length < GUEST_POSE_LIMIT;
}

export function rememberGuestPose(poseId: string) {
  const opened = guestPosesOpened();
  if (opened.includes(poseId) || opened.length >= GUEST_POSE_LIMIT) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...opened, poseId]));
  } catch {
    // Not remembered this time
  }
}
