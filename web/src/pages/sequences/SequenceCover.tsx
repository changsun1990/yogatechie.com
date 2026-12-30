// The look of the user's own sequences: a cover photo fading into the group's color, and their poses as little
// circles, so they look like their own beside the templates' fanned photos. The same as the app's SequenceCover
import type { CSSProperties, ReactNode } from "react";
import { Icon, type IconName } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import type { Pose, Sequence } from "../../lib/models";

/** One pose from late in the sequence, where its peak usually is, as a cover in the group's color (--goal) */
export function SequenceCover({ sequence, posesById, icon, fade = 0.65, className = "", children }: {
  sequence: Sequence;
  posesById: Map<string, Pose>;
  icon: IconName;
  /** How far up the color reaches, from the bottom */
  fade?: number;
  className?: string;
  children?: ReactNode;
}) {
  const entries = sequence.sections.flatMap((s) => s.poses).filter((p) => posesById.has(p.poseId));
  const entry = entries.length ? entries[Math.round((entries.length - 1) * 0.7)] : undefined;
  return (
    <div className={`sequence-cover ${className}`} style={{ "--fade": fade } as CSSProperties}>
      {entry ? (
        <PoseImage pose={posesById.get(entry.poseId)} mirrored={entry.mirrored} alt="" className="cover-photo" />
      ) : (
        <span className="cover-mark" aria-hidden="true"><Icon name={icon} size={44} /></span>
      )}
      <span className="cover-fade" aria-hidden="true" />
      {children}
    </div>
  );
}

/** The sequence's first few poses as overlapping circles, then how many more there are */
export function PoseBubbles({ sequence, posesById, size = 26, shown = 4 }: { sequence: Sequence; posesById: Map<string, Pose>; size?: number; shown?: number }) {
  // Each pose once, in order
  const ids = [...new Set(sequence.sections.flatMap((s) => s.poses.map((p) => p.poseId)))].filter((id) => posesById.has(id));
  return (
    <span className="pose-bubbles" style={{ "--bubble": `${size}px` } as CSSProperties} aria-hidden="true">
      {ids.slice(0, shown).map((id) => <PoseImage key={id} pose={posesById.get(id)} alt="" className="bubble" />)}
      {ids.length > shown && <span className="bubble more">+{ids.length - shown}</span>}
    </span>
  );
}
