// A color and icon for each group of the user's sequences, the same as the app's SequenceGroupStyle
import type { CSSProperties } from "react";
import type { IconName } from "../components/Icon";
import { DEFAULT_GROUP } from "./models";

/** The templates' goal colors, in the app's order */
const PALETTE: { icon: IconName; color: string }[] = [
  { icon: "sunrise", color: "#e39e45" },
  { icon: "flame", color: "#db7854" },
  { icon: "mountain", color: "#8f6bad" },
  { icon: "bolt", color: "#d96361" },
  { icon: "heart", color: "#c97099" },
  { icon: "target", color: "#459499" },
  { icon: "wind", color: "#5987c7" },
  { icon: "moon", color: "#6b6eb8" },
  { icon: "leaf", color: "#59a382" },
];

/**
 * The groups take the colors in turn, in the order the app lists them, so no two share one until there are more
 * groups than colors; the group sequences go in by default is sage. A group not among `groups` gets one from its name
 */
export function groupStyle(group: string, groups: string[]): { icon: IconName; color: string } {
  if (group === DEFAULT_GROUP) return { icon: "sparkles", color: "#7ba688" };
  // The app sorts by character codes, not alphabetically, and that order decides the colors
  const others = [...groups].sort().filter((g) => g !== DEFAULT_GROUP);
  let index = others.indexOf(group);
  if (index < 0) {
    index = 2166136261;
    for (const byte of new TextEncoder().encode(group)) index = Math.imul(index ^ byte, 16777619) >>> 0;
  }
  return PALETTE[index % PALETTE.length];
}

/** The group's color for the CSS inside, as --goal, which the shelves and collages use */
export const groupColor = (group: string, groups: string[]) => ({ "--goal": groupStyle(group, groups).color }) as CSSProperties;
