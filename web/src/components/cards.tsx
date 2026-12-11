import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatDuration, formatRelative, plural } from "../lib/format";
import { sequenceDuration, sequencePoseCount, type Pose, type Post, type Sequence, type SharedSequence } from "../lib/models";
import { useData } from "../data/store";
import { Icon } from "./Icon";
import { PoseImage } from "./PoseImage";

/** Up to four pose photos from a sequence, as a small mosaic */
function SequenceMosaic({ sequence }: { sequence: Sequence }) {
  const { posesById } = useData();
  const poses = sequence.sections.flatMap((s) => s.poses).map((e) => posesById.get(e.poseId)).filter((p): p is Pose => !!p);
  const shown = [...new Map(poses.map((p) => [p.id, p])).values()].slice(0, 4);
  return (
    <div className={`mosaic mosaic-${Math.max(shown.length, 1)}`}>
      {shown.length ? shown.map((pose) => <PoseImage key={pose.id} pose={pose} />) : <PoseImage />}
    </div>
  );
}

export function SequenceMeta({ sequence }: { sequence: Sequence }) {
  const duration = sequenceDuration(sequence);
  return (
    <div className="meta-row">
      <span><Icon name="layers" size={14} />{plural(sequence.sections.length, "section")}</span>
      <span><Icon name="sequences" size={14} />{plural(sequencePoseCount(sequence), "pose")}</span>
      {duration > 0 && <span><Icon name="clock" size={14} />{formatDuration(duration)}</span>}
    </div>
  );
}

export function SequenceCard({ sequence, onOpen, actions }: { sequence: Sequence; onOpen: () => void; actions?: ReactNode }) {
  return (
    <article className="sequence-card" onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen()}>
      <SequenceMosaic sequence={sequence} />
      <div className="sequence-card-body">
        <div className="card-title-row">
          <h3>{sequence.name || "Untitled sequence"}</h3>
          {actions && <div onClick={(e) => e.stopPropagation()}>{actions}</div>}
        </div>
        {sequence.description && <p className="card-desc">{sequence.description}</p>}
        <SequenceMeta sequence={sequence} />
      </div>
    </article>
  );
}

export function SharedSequenceCard({ shared, onOpen, liked, saved, onLike, onSave, locked }: {
  shared: SharedSequence;
  onOpen: () => void;
  liked: boolean;
  saved: boolean;
  onLike: () => void;
  onSave: () => void;
  locked?: boolean;
}) {
  return (
    <article className="sequence-card shared" onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen()}>
      <SequenceMosaic sequence={shared.sequence} />
      <div className="sequence-card-body">
        <div className="card-title-row">
          <h3>{shared.sequence.name || "Untitled sequence"}</h3>
          {locked && <Icon name="lock" size={16} className="muted" />}
        </div>
        <p className="byline">by {shared.authorName} · {formatRelative(shared.sharedAt)}</p>
        {shared.sequence.description && <p className="card-desc">{shared.sequence.description}</p>}
        <SequenceMeta sequence={shared.sequence} />
        <div className="reaction-row" onClick={(e) => e.stopPropagation()}>
          <button className={`reaction ${liked ? "liked" : ""}`} onClick={onLike} aria-pressed={liked} aria-label={liked ? "Unlike" : "Like"}>
            <Icon name="heart" size={17} filled={liked} />{shared.likesCount}
          </button>
          <button className={`reaction ${saved ? "saved" : ""}`} onClick={onSave} aria-pressed={saved} aria-label={saved ? "Unsave" : "Save"}>
            <Icon name="bookmark" size={17} filled={saved} />{shared.savesCount}
          </button>
          <span className="reaction static"><Icon name="message" size={17} />{shared.commentsCount}</span>
        </div>
      </div>
    </article>
  );
}

export function PostRow({ post }: { post: Post }) {
  return (
    <Link to={`/community/posts/${post.id}`} className="post-row">
      <div className="post-icon"><Icon name="message" /></div>
      <div className="post-row-body">
        <h3>{post.title}</h3>
        <p className="card-desc">{post.content}</p>
        <div className="meta-row">
          <span>by {post.authorName}</span>
          <span>{formatRelative(post.createdAt)}</span>
          <span><Icon name="heart" size={14} />{post.likesCount}</span>
          <span><Icon name="message" size={14} />{post.repliesCount}</span>
        </div>
      </div>
      <Icon name="chevronRight" className="muted" />
    </Link>
  );
}
