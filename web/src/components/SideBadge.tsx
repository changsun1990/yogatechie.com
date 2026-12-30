import { Fragment } from "react";
import type { Pose, PoseEntry } from "../lib/models";
import { SIDE_NAMES, isOneSided, otherSide, roundSides } from "../lib/sides";

/**
 * The side or sides a one-sided pose works, in order, in the colors the 3D teacher wears. In a section that switches
 * sides each round, "→" is both sides every round and "⇄" one side a round, switching, as in the app
 */
export function SideBadge({ entry, pose, switchSides = false }: { entry: PoseEntry; pose?: Pose; switchSides?: boolean }) {
  const sides = roundSides(entry, 1, switchSides, isOneSided(entry.poseId, pose));
  if (!sides) return null;
  const oneEachRound = switchSides && sides.length === 1;
  const shown = oneEachRound ? [sides[0], otherSide(sides[0])] : sides;
  return (
    <span className="side-badge" title={switchSides ? (oneEachRound ? "One side a round" : "Both sides every round") : undefined}>
      {shown.map((side, i) => (
        <Fragment key={i}>
          {/* Both in a row, or the other side the next round */}
          {i > 0 && <span aria-label={oneEachRound ? "the next round" : "then"}>{oneEachRound ? "⇄" : "→"}</span>}
          <i className={side} />{SIDE_NAMES[side]}
        </Fragment>
      ))}
    </span>
  );
}
