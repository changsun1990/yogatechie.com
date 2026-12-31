import { useState } from "react";
import { Link } from "react-router-dom";
import type { Pose } from "../lib/models";
import { Icon } from "./Icon";

/** A pose's photo, or a soft placeholder when there isn't one (or it doesn't load); `mirrored` flips it to face the other way */
export function PoseImage({ pose, className = "", alt, mirrored = false }: { pose?: Pose; className?: string; alt?: string; mirrored?: boolean }) {
  const [failed, setFailed] = useState(false);
  const url = pose?.imageURL ?? "";
  const hasImage = /^https?:\/\//.test(url) && !failed;
  return (
    <div className={`pose-image ${className} ${mirrored ? "mirrored" : ""}`}>
      {hasImage ? (
        <img src={url} alt={alt ?? pose?.nameEnglish ?? ""} loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <div className="pose-image-placeholder" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="40%" height="40%" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="4.2" r="2" />
            <path d="M12 8v7.5M12 15.5 10 21M12 15.5c-1.6-.2-3-.9-3.4-2.2l3.4-.5M7 3.5 12 9l5-5.5" />
          </svg>
        </div>
      )}
    </div>
  );
}

export function DifficultyBadge({ difficulty }: { difficulty: string }) {
  return <span className={`difficulty difficulty-${difficulty.toLowerCase()}`}>{difficulty}</span>;
}

/** On the poses YogaGeek's templates use most */
export function PopularFlame({ templates }: { templates: number }) {
  const label = `Popular: in ${templates} of YogaGeek's templates`;
  return <span className="popular-flame" role="img" title={label} aria-label={label}><Icon name="flame" size={14} filled /></span>;
}

export function PoseCard({ pose }: { pose: Pose }) {
  return (
    <Link to={`/poses/${encodeURIComponent(pose.id)}`} className="pose-card">
      <PoseImage pose={pose} />
      <div className="pose-card-body">
        <h3>{pose.nameEnglish}</h3>
        {pose.nameSanskrit && <p className="sanskrit">{pose.nameSanskrit}</p>}
        <DifficultyBadge difficulty={pose.difficulty} />
      </div>
    </Link>
  );
}
