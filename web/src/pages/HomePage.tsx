import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../data/auth";
import { useReactions } from "../data/reactions";
import { useData } from "../data/store";
import { PostRow, SequenceCard, SharedSequenceCard } from "../components/cards";
import { Icon } from "../components/Icon";
import { PoseCard, PoseImage } from "../components/PoseImage";
import { PremiumBadge, usePremium } from "../components/premium";
import { NewSequenceDialog } from "./sequences/NewSequenceDialog";
import { goalColor, goalStyle } from "./templates/TemplatesPage";
import { templatePoseIds, type Pose } from "../lib/models";

export function HomePage() {
  const { displayName } = useAuth();
  const { sequences, sharedSequences, posts, posesById, profile } = useData();
  const { isPremium, trialAvailable, requirePremium, canOpenShared, openShared } = usePremium();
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
      <HomeHero firstName={firstName} onCreate={() => requirePremium(() => setCreating(true), "/sequences")} />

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
                locked={!canOpenShared(shared.id)}
                onOpen={() => openShared(shared.id)}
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

/** Striking poses most people know, in the order the hero prefers them for a goal */
const SHOWCASE = [
  "dancers-pose", "crow-pose", "half-moon-pose-(ardha-chandrasana)", "tree-pose", "triangle-pose", "warrior-ii",
  "extended-side-angle", "warrior-iii", "full-wheel-pose-(chakrasana)", "camel-pose", "reverse-warrior", "high-lunge",
  "eagle-pose", "side-plank-pose", "low-lunge", "chair-pose",
];

const SLIDE_SECONDS = 4;

/**
 * The hero, flowing between designing your own sequences and YogaGeek's templates (once some are out). It moves on
 * every few seconds, waiting while the mouse is over it or something in it has focus, and with a swipe
 */
function HomeHero({ firstName, onCreate }: { firstName: string; onCreate: () => void }) {
  const { templates, posesById } = useData();
  const [slide, setSlide] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const touchX = useRef<number | null>(null);
  const published = useMemo(() => templates.filter((t) => t.published), [templates]);
  // A different pose for each of the first goals: the first showcase pose its templates use, or else their most used one
  const showcase = useMemo(() => {
    const byGoal = new Map<string, string[]>();
    for (const t of published) byGoal.set(t.goal, [...(byGoal.get(t.goal) ?? []), ...templatePoseIds(t)]);
    const picked = new Set<string>();
    return [...byGoal].slice(0, 4).map(([goal, ids]) => {
      const usable = (id: string) => !picked.has(id) && /^https?:\/\//.test(posesById.get(id)?.imageURL ?? "");
      const uses = (id: string) => ids.filter((other) => other === id).length;
      const id = SHOWCASE.find((s) => ids.includes(s) && usable(s)) ?? [...new Set(ids.filter(usable))].sort((a, b) => uses(b) - uses(a))[0];
      if (id) picked.add(id);
      return { goal, pose: id ? posesById.get(id) : undefined };
    });
  }, [published, posesById]);

  const count = published.length > 0 ? 2 : 1;
  const current = Math.min(slide, count - 1);
  const go = (next: number) => setSlide((next + count) % count);
  useEffect(() => {
    if (count < 2 || hovered || focused) return;
    const timer = setTimeout(() => setSlide((current + 1) % count), SLIDE_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [current, count, hovered, focused]);
  const minutes = published.map((t) => t.minutes);
  const slideProps = (index: number, label: string) => ({
    className: `hero-slide hero-slide-${index} ${index === current ? "active" : index < current ? "before" : "after"}`,
    role: "group",
    "aria-roledescription": "slide",
    "aria-label": `${index + 1} of ${count}: ${label}`,
    "aria-hidden": index !== current,
    inert: index !== current,
  });

  return (
    <section
      className="home-hero"
      aria-roledescription="carousel"
      aria-label="What's on YogaGeek"
      onPointerEnter={(e) => setHovered(e.pointerType === "mouse")}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => setFocused(e.currentTarget.contains(e.relatedTarget))}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        // A swipe sideways moves to the next or previous slide
        const moved = e.changedTouches[0].clientX - (touchX.current ?? e.changedTouches[0].clientX);
        if (count > 1 && Math.abs(moved) > 50) go(current + (moved < 0 ? 1 : -1));
        touchX.current = null;
      }}
    >
      <div {...slideProps(0, "Design your perfect yoga flow")}>
        <div className="hero-copy">
          <span className="chip chip-accent"><Icon name="sparkles" size={14} />Welcome back, {firstName}</span>
          <h1>Design your perfect <em>yoga flow</em></h1>
          <p>Build a yoga routine or class that's all yours: pick the poses, set the timing, and practice along with guided demo and your favorite music.</p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" onClick={onCreate}><Icon name="plus" />Create Sequence</button>
            <Link className="btn btn-ghost btn-lg" to="/explore">Explore poses</Link>
          </div>
        </div>
        <div className="hero-decor" aria-hidden="true" />
      </div>

      {count > 1 && (
        <div {...slideProps(1, "Templates")}>
          <div className="hero-copy">
            <span className="chip hero-new"><Icon name="sparkles" size={14} />New</span>
            <h1>Templates are <em>here</em></h1>
            <p>Ready-made sequences from {Math.min(...minutes)} to {Math.max(...minutes)} minutes. Practice one as it is, or make it your own.</p>
            <div className="hero-actions">
              <Link className="btn btn-primary btn-lg" to="/templates">Browse templates<Icon name="chevronRight" size={18} /></Link>
            </div>
          </div>
          {/* A pose from each goal along a sequence's path */}
          <Link to="/templates" className="hero-flow" tabIndex={-1} aria-hidden="true">
            <svg className="hero-flow-path" viewBox="0 0 460 260" preserveAspectRatio="none">
              <path d="M -10 240 C 20 210, 25 178, 51 174 S 130 78, 170 80 S 250 168, 285 164 S 370 62, 409 66 S 455 40, 480 20" />
            </svg>
            {showcase.map(({ goal, pose }, i) => (
              <span key={goal} className="hero-flow-card" style={{ ...goalColor(goal), "--i": i } as CSSProperties}>
                <span className="hero-flow-photo">
                  <PoseImage pose={pose} alt="" />
                  <span className="hero-flow-goal"><Icon name={goalStyle(goal).icon} size={13} /></span>
                </span>
              </span>
            ))}
          </Link>
        </div>
      )}
    </section>
  );
}
