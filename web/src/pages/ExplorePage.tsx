import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../data/auth";
import { useData } from "../data/store";
import { useAccountLinks } from "../components/guest";
import { useSearchLog } from "../components/analytics";
import { PageHeader } from "../components/Layout";
import { DifficultyBadge, PoseCard, PoseImage } from "../components/PoseImage";
import { EmptyState, Modal, PageLoading } from "../components/ui";
import { Icon } from "../components/Icon";
import { GUEST_POSE_LIMIT, guestPosesOpened } from "../lib/guestPoses";
import { searchAll } from "../lib/poseFinder";
import { SEARCH_SEQUENCE_ID, sequenceForQuery } from "../lib/searchSequence";
import { DIFFICULTIES, POSE_CATEGORIES, type Pose } from "../lib/models";

/** Searches to show what can be typed besides a pose's name */
const SEARCH_IDEAS = ["warm-up", "easy", "core", "legs", "upper body", "hip openers", "relaxing", "lunge"];

/** The pose library, free for everyone; search and filters live in the address so Back keeps them */
export function ExplorePage() {
  const { user } = useAuth();
  const { poses, posesLoaded, templates } = useData();
  const [params, setParams] = useSearchParams();
  const search = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const difficulty = params.get("difficulty") ?? "";

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  // Once a guest has opened as many poses as they can, the ones they've opened stay and the rest are masked
  const opened = user ? [] : guestPosesOpened();
  const guestLimitReached = opened.length >= GUEST_POSE_LIMIT;
  const [asking, setAsking] = useState<Pose | null>(null);

  // Poses by name, and the ones for what the search asks for, like "easy core" or "upper body"
  const { byName, found, meaning, foundFirst } = useMemo(() => {
    const filtered = poses.filter((p) => (!category || p.categories.includes(category)) && (!difficulty || p.difficulty === difficulty));
    return searchAll(search, filtered);
  }, [poses, search, category, difficulty]);
  useSearchLog(search, byName.length + found.length, meaning, "explore");
  // A sequence for the search can be made when a template has some of its poses
  const makeable = useMemo(() => !!search.trim() && !!sequenceForQuery(search, poses, templates), [search, poses, templates]);

  const isMasked = (pose: Pose) => !opened.includes(pose.id);
  const grid = (list: Pose[], showUnlock: boolean) =>
    guestLimitReached ? (
      <div className="pose-grid">
        {list.filter((pose) => !isMasked(pose)).map((pose) => <PoseCard key={pose.id} pose={pose} />)}
        {showUnlock && list.some(isMasked) && <GuestUnlock total={poses.length} />}
        {list.filter(isMasked).map((pose) => <MaskedPoseCard key={pose.id} pose={pose} onOpen={() => setAsking(pose)} />)}
      </div>
    ) : (
      <div className="pose-grid">
        {list.map((pose) => <PoseCard key={pose.id} pose={pose} />)}
      </div>
    );

  return (
    <div className="page">
      <PageHeader title="Explore" subtitle={posesLoaded ? `${poses.length} poses with cues, alignment and Sanskrit pronunciation` : undefined} />

      <div className="toolbar sticky">
        <label className="search-field">
          <Icon name="search" size={18} />
          <input
            type="search"
            value={search}
            onChange={(e) => update("q", e.target.value)}
            placeholder="Search by name, or by what you're after — “warrior 2”, “easy core”"
            aria-label="Search poses"
          />
        </label>
        <select className="select" value={category} onChange={(e) => update("category", e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {POSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="select" value={difficulty} onChange={(e) => update("difficulty", e.target.value)} aria-label="Difficulty">
          <option value="">All levels</option>
          {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {!search && (
        <div className="search-ideas">
          <span className="muted">Try</span>
          {SEARCH_IDEAS.map((idea) => <button key={idea} type="button" className="chip chip-button" onClick={() => update("q", idea)}>{idea}</button>)}
        </div>
      )}

      {makeable && (
        <Link className="make-sequence" to={`/templates/${SEARCH_SEQUENCE_ID}?${new URLSearchParams({ q: search.trim() })}`}>
          <span className="make-sequence-icon"><Icon name="templates" size={20} /></span>
          <span>
            <strong>Make a sequence for “{search.trim()}”</strong>
            <small>From YogaGeek's templates, a whole section at a time</small>
          </span>
          <Icon name="chevronRight" size={18} />
        </Link>
      )}

      {!posesLoaded ? (
        <PageLoading />
      ) : byName.length === 0 && found.length === 0 ? (
        <EmptyState
          icon="search"
          title="No poses found"
          actions={(search || category || difficulty) && <button className="btn btn-secondary" onClick={() => setParams({}, { replace: true })}>Clear search</button>}
        >
          Try another spelling, or fewer filters.
        </EmptyState>
      ) : (
        <>
          {!foundFirst && byName.length > 0 && (
            <>
              {(search || category || difficulty) && (
                <p className="results-count">{poseCount(byName.length)}{found.length > 0 && " by name"}</p>
              )}
              {grid(byName, true)}
            </>
          )}
          {found.length > 0 && (
            <section className={`related-results ${foundFirst ? "first" : ""}`}>
              <div className="related-head">
                <h2>{foundFirst ? "Poses for your search" : "More for your search"}</h2>
                <div className="meaning">
                  {meaning.map((m) => <span key={m} className="chip chip-accent">{m}</span>)}
                  <span className="muted">{poseCount(found.length)}</span>
                </div>
              </div>
              {grid(found, foundFirst || !byName.some(isMasked))}
            </section>
          )}
          {foundFirst && byName.length > 0 && (
            <section className="related-results">
              <div className="related-head">
                <h2>By name</h2>
                <div className="meaning"><span className="muted">{poseCount(byName.length)}</span></div>
              </div>
              {grid(byName, !found.some(isMasked))}
            </section>
          )}
        </>
      )}
      {asking && <GuestAsk pose={asking} total={poses.length} onClose={() => setAsking(null)} />}
    </div>
  );
}

const poseCount = (count: number) => `${count} ${count === 1 ? "pose" : "poses"}`;

/** Sits between the poses a guest has opened and the masked rest */
function GuestUnlock({ total }: { total: number }) {
  const links = useAccountLinks();
  return (
    <div className="guest-unlock">
      <div className="premium-locked-icon"><Icon name="lock" size={26} /></div>
      <div>
        <h2>You've explored {GUEST_POSE_LIMIT} poses. Unlock all {total} for free</h2>
        <p>Create a free account to open every pose and join the community discussions.</p>
      </div>
      <div className="guest-unlock-actions">
        <Link className="btn btn-primary btn-lg" to={links.signUp}>Create a free account</Link>
        <Link className="btn btn-ghost" to={links.signIn}>I have an account</Link>
      </div>
    </div>
  );
}

function MaskedPoseCard({ pose, onOpen }: { pose: Pose; onOpen: () => void }) {
  return (
    <button type="button" className="pose-card masked" onClick={onOpen} aria-label={`${pose.nameEnglish}: create a free account to open`}>
      <div className="masked-content" aria-hidden="true">
        <PoseImage pose={pose} alt="" />
        <div className="pose-card-body">
          <h3>{pose.nameEnglish}</h3>
          {pose.nameSanskrit && <p className="sanskrit">{pose.nameSanskrit}</p>}
          <DifficultyBadge difficulty={pose.difficulty} />
        </div>
      </div>
      <span className="masked-lock"><Icon name="lock" size={18} /></span>
    </button>
  );
}

/** Asked when a guest clicks a masked pose */
function GuestAsk({ pose, total, onClose }: { pose: Pose; total: number; onClose: () => void }) {
  const links = useAccountLinks(`/poses/${encodeURIComponent(pose.id)}`);
  return (
    <Modal
      title="Keep exploring with a free account"
      onClose={onClose}
      footer={
        <>
          <Link className="btn btn-secondary" to={links.signIn}>Sign in</Link>
          <Link className="btn btn-primary" to={links.signUp}>Create a free account</Link>
        </>
      }
    >
      <p>You've opened {GUEST_POSE_LIMIT} poses without an account. Create a free account to open {pose.nameEnglish} and all {total} poses, with pronunciation, teaching cues, alignment, muscle groups and variations.</p>
    </Modal>
  );
}
