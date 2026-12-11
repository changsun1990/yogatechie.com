import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../data/auth";
import { useReactions } from "../data/reactions";
import { useData } from "../data/store";
import { PostRow, SequenceCard, SharedSequenceCard } from "../components/cards";
import { Icon } from "../components/Icon";
import { PoseCard } from "../components/PoseImage";
import { PremiumBadge, usePremium } from "../components/premium";
import { NewSequenceDialog } from "./sequences/NewSequenceDialog";
import type { Pose } from "../lib/models";

export function HomePage() {
  const { displayName } = useAuth();
  const { sequences, sharedSequences, posts, posesById, profile } = useData();
  const { isPremium, trialAvailable, requirePremium } = usePremium();
  const reactions = useReactions();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  const firstName = (displayName || profile?.displayName || "").split(" ")[0] || "Yogi";
  const recent = sequences.filter((s) => !s.isTemplate).slice(0, 8);

  /** Poses from the user's sequences, most recently used first */
  const yourPoses = useMemo(() => {
    const seen = new Map<string, Pose>();
    for (const sequence of sequences) {
      for (const entry of sequence.sections.flatMap((s) => s.poses)) {
        const pose = posesById.get(entry.poseId);
        if (pose && !seen.has(pose.id)) seen.set(pose.id, pose);
      }
    }
    return [...seen.values()].slice(0, 12);
  }, [sequences, posesById]);

  return (
    <div className="page home-page">
      <section className="hero-banner">
        <div className="hero-copy">
          <span className="chip chip-accent"><Icon name="sparkles" size={14} />Welcome back, {firstName}</span>
          <h1>Design your perfect <em>yoga flow</em></h1>
          <p>Create, manage, and practice beautiful yoga sequences, then share them with the community.</p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" onClick={() => requirePremium(() => setCreating(true), "/sequences")}>
              <Icon name="plus" />Create Sequence
            </button>
            <Link className="btn btn-ghost btn-lg" to="/explore">Explore poses</Link>
          </div>
        </div>
        <div className="hero-decor" aria-hidden="true" />
      </section>

      {!isPremium && (
        <Link to="/premium" className="trial-banner">
          <div className="trial-banner-icon"><Icon name="sparkles" /></div>
          <div>
            <strong>{trialAvailable ? "Your first month of Premium is free" : "Unlock YogaGeek Premium"}</strong>
            <span>Build your own sequences, practice them with guided timers, and open sequences from the community.</span>
          </div>
          <span className="btn btn-primary">{trialAvailable ? "Start free month" : "See Premium"}</span>
        </Link>
      )}

      {recent.length > 0 && (
        <section className="home-section">
          <div className="section-title-row">
            <h2>Recent Sequences</h2>
            <Link to="/sequences" className="link">View all</Link>
          </div>
          <div className="card-scroller">
            {recent.map((sequence) => (
              <SequenceCard key={sequence.id} sequence={sequence} onOpen={() => requirePremium(() => navigate(`/sequences/${sequence.id}`), `/sequences/${sequence.id}`)} />
            ))}
          </div>
        </section>
      )}

      {yourPoses.length > 0 && (
        <section className="home-section">
          <div className="section-title-row">
            <h2>Your Poses</h2>
            <Link to="/explore" className="link">Explore all</Link>
          </div>
          <div className="card-scroller poses">
            {yourPoses.map((pose) => <PoseCard key={pose.id} pose={pose} />)}
          </div>
        </section>
      )}

      {sharedSequences.length > 0 && (
        <section className="home-section">
          <div className="section-title-row">
            <h2>Community Sequences {!isPremium && <PremiumBadge />}</h2>
            <Link to="/community" className="link">View all</Link>
          </div>
          <div className="card-scroller">
            {sharedSequences.slice(0, 8).map((shared) => (
              <SharedSequenceCard
                key={shared.id}
                shared={shared}
                locked={!isPremium}
                onOpen={() => requirePremium(() => navigate(`/community/sequences/${shared.id}`), `/community/sequences/${shared.id}`)}
                liked={reactions.liked(shared.id)}
                saved={reactions.saved(shared.id)}
                onLike={() => requirePremium(() => reactions.toggleLike(shared.id))}
                onSave={() => requirePremium(() => reactions.toggleSave(shared.id))}
              />
            ))}
          </div>
        </section>
      )}

      {posts.length > 0 && (
        <section className="home-section">
          <div className="section-title-row">
            <h2>Discussions</h2>
            <Link to="/community?tab=discussions" className="link">View all</Link>
          </div>
          <div className="post-list">
            {posts.slice(0, 4).map((post) => <PostRow key={post.id} post={post} />)}
          </div>
        </section>
      )}

      {creating && <NewSequenceDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
