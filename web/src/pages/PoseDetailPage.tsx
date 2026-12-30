import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../data/auth";
import { useData } from "../data/store";
import { useAccountLinks } from "../components/guest";
import { Icon } from "../components/Icon";
import { DifficultyBadge, PoseImage } from "../components/PoseImage";
import { EmptyState, Modal, MuscleGroupList, PageLoading } from "../components/ui";
import { usePremium } from "../components/premium";
import { GUEST_POSE_LIMIT, guestMayOpen, rememberGuestPose } from "../lib/guestPoses";
import { playPronunciation } from "../lib/speech";
import { SEARCH_SEQUENCE_ID, sequenceForPose } from "../lib/searchSequence";
import { findVariationPose } from "../lib/variations";
import type { Pose } from "../lib/models";
import { AddToSequenceDialog } from "./sequences/AddToSequenceDialog";

export function PoseDetailPage() {
  const { poseId = "" } = useParams();
  const { posesById, poses, posesLoaded, templates } = useData();
  const { requirePremium } = usePremium();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const pose = posesById.get(poseId);
  const { user } = useAuth();
  const guestLimited = !user && !!pose && !guestMayOpen(pose.id);
  // A sequence can be made with the pose when a template has it
  const makeable = useMemo(() => !!pose && !!sequenceForPose(pose, templates), [pose, templates]);

  // Counts toward the poses a guest can open
  useEffect(() => {
    if (!user && pose && !guestLimited) rememberGuestPose(pose.id);
  }, [user, pose, guestLimited]);

  if (!posesLoaded) return <PageLoading />;
  if (!pose) {
    return (
      <div className="page">
        <EmptyState icon="search" title="Pose not found" actions={<Link className="btn btn-secondary" to="/explore">Back to Explore</Link>} />
      </div>
    );
  }

  if (guestLimited) return <GuestPoseLimit pose={pose} />;

  const { mechanics } = pose;
  const hasMechanics = mechanics.alignmentPrinciple || mechanics.keyEngagement || mechanics.commonCorrection;

  return (
    <div className="page pose-detail">
      <button className="back-link" onClick={() => (history.length > 1 ? navigate(-1) : navigate("/explore"))}>
        <Icon name="chevronLeft" size={18} />Back
      </button>

      <div className="pose-detail-layout">
        <div className="pose-detail-media">
          <button className="pose-detail-image" onClick={() => setZoomed(true)} aria-label="View larger">
            <PoseImage pose={pose} />
            <span className="zoom-hint"><Icon name="maximize" size={16} /></span>
          </button>
          <p className="ai-note"><Icon name="sparkles" size={13} /><a href="/terms.html#ai-content">Made with AI, Crafted with Care, Perfected by People</a></p>
        </div>

        <div className="pose-detail-info">
          <h1>{pose.nameEnglish}</h1>
          {pose.nameSanskrit && (
            <div className="sanskrit-row">
              <span className="sanskrit-name">{pose.nameSanskrit}</span>
              {(pose.pronunciationAudioURL || pose.pronunciation) && (
                <button className="listen-btn" onClick={() => playPronunciation(pose.pronunciationAudioURL, pose.pronunciation || pose.nameSanskrit)}>
                  <Icon name="volume" size={16} />Listen
                </button>
              )}
            </div>
          )}
          {pose.pronunciation && <p className="pronunciation">{pose.pronunciation}</p>}

          <div className="tag-row">
            <DifficultyBadge difficulty={pose.difficulty} />
            {pose.categories.map((c) => <Link key={c} className="chip" to={`/explore?category=${encodeURIComponent(c)}`}>{c}</Link>)}
          </div>

          <button className="btn btn-primary btn-lg add-to-sequence" onClick={() => requirePremium(() => setAdding(true))}>
            <Icon name="plus" />Add to Sequence
          </button>

          {makeable && (
            <Link className="make-sequence pose-make-sequence" to={`/templates/${SEARCH_SEQUENCE_ID}?${new URLSearchParams({ pose: pose.id })}`}>
              <span className="make-sequence-icon"><Icon name="templates" size={20} /></span>
              <span>
                <strong>Make a sequence with {pose.nameEnglish}</strong>
                <small>From YogaGeek's templates that have it, a whole section at a time</small>
              </span>
              <Icon name="chevronRight" size={18} />
            </Link>
          )}

          {pose.description && (
            <DetailSection title="Description" icon="note"><p>{pose.description}</p></DetailSection>
          )}
          {pose.benefit && (
            <DetailSection title="Benefits" icon="heart"><p>{pose.benefit}</p></DetailSection>
          )}
          {pose.sampleCues.length > 0 && (
            <DetailSection title="Teaching Cues" icon="cue">
              <ul className="cue-list">{pose.sampleCues.map((cue) => <li key={cue}>{cue}</li>)}</ul>
            </DetailSection>
          )}
          {hasMechanics && (
            <DetailSection title="Mechanics" icon="layers">
              <dl className="mechanics">
                {mechanics.keyEngagement && <><dt>Key engagement</dt><dd>{mechanics.keyEngagement}</dd></>}
                {mechanics.alignmentPrinciple && <><dt>Alignment principle</dt><dd>{mechanics.alignmentPrinciple}</dd></>}
                {mechanics.commonCorrection && <><dt>Common correction</dt><dd>{mechanics.commonCorrection}</dd></>}
              </dl>
            </DetailSection>
          )}
          {pose.muscleGroups.length > 0 && (
            <DetailSection title="Muscle Groups" icon="user"><MuscleGroupList muscles={pose.muscleGroups} /></DetailSection>
          )}
          {pose.variations.length > 0 && (
            <DetailSection title="Variations" icon="layers">
              <ul className="variation-list">
                {pose.variations.map((variation) => {
                  const match = findVariationPose(variation, pose, poses);
                  return (
                    <li key={variation}>
                      {match ? (
                        <Link to={`/poses/${encodeURIComponent(match.id)}`} className="variation-link">
                          <PoseImage pose={match} className="thumb" />
                          <span>{variation}</span>
                          <Icon name="chevronRight" size={16} />
                        </Link>
                      ) : (
                        <span className="variation-text">{variation}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </DetailSection>
          )}
        </div>
      </div>

      {zoomed && (
        <Modal title={pose.nameEnglish} onClose={() => setZoomed(false)} wide>
          <PoseImage pose={pose} className="zoomed" />
        </Modal>
      )}
      {adding && <AddToSequenceDialog pose={pose} onClose={() => setAdding(false)} />}
    </div>
  );
}

function DetailSection({ title, icon, children }: { title: string; icon: Parameters<typeof Icon>[0]["name"]; children: React.ReactNode }) {
  return (
    <section className="detail-section">
      <h2><Icon name={icon} size={18} />{title}</h2>
      {children}
    </section>
  );
}

/** In place of a pose's details once a guest has opened as many as they can */
function GuestPoseLimit({ pose }: { pose: Pose }) {
  const navigate = useNavigate();
  const links = useAccountLinks();
  return (
    <div className="page pose-detail">
      <button className="back-link" onClick={() => (history.length > 1 ? navigate(-1) : navigate("/explore"))}>
        <Icon name="chevronLeft" size={18} />Back
      </button>
      <div className="pose-detail-layout">
        <div className="pose-detail-media">
          <div className="pose-detail-image masked-content"><PoseImage pose={pose} alt="" /></div>
        </div>
        <div className="pose-detail-info">
          <h1>{pose.nameEnglish}</h1>
          {pose.nameSanskrit && <div className="sanskrit-row"><span className="sanskrit-name">{pose.nameSanskrit}</span></div>}
          <div className="premium-locked guest-pose-limit">
            <div className="premium-locked-icon"><Icon name="explore" size={30} /></div>
            <h2>Keep exploring with a free account</h2>
            <p>You've opened {GUEST_POSE_LIMIT} poses without an account. Create a free account to see this pose and every other in full: pronunciation, teaching cues, alignment, muscle groups and variations.</p>
            <div className="hero-actions center">
              <Link className="btn btn-primary btn-lg" to={links.signUp}>Create a free account</Link>
              <Link className="btn btn-secondary btn-lg" to={links.signIn}>Sign in</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
