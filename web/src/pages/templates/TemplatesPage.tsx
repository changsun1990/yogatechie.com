import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../data/auth";
import { useData } from "../../data/store";
import { PageHeader } from "../../components/Layout";
import { useAccountLinks } from "../../components/guest";
import { Icon, type IconName } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import { EmptyState, PageLoading } from "../../components/ui";
import { ViewToggle, useCardView } from "../../components/ViewToggle";
import { templatePoseIds, type Pose, type SequenceTemplate } from "../../lib/models";

/** The goal whose templates anyone can see; the others open with a free account */
export const FREE_GOAL = "Morning Stretch";

/** Each goal's icon and color, matching the app's; a goal added later gets sparkles in sage */
export function goalStyle(goal: string): { icon: IconName; color: string } {
  switch (goal) {
    case "Morning Stretch": return { icon: "sunrise", color: "#e39e45" };
    case "Warm-Up": return { icon: "flame", color: "#db7854" };
    case "Peak Pose Prep": return { icon: "mountain", color: "#8f6bad" };
    case "Full Body Flow": return { icon: "explore", color: "#7ba688" };
    case "Core Strength": return { icon: "bolt", color: "#d96361" };
    case "Hips & Hamstrings": return { icon: "stretch", color: "#c97099" };
    case "Back & Posture": return { icon: "spine", color: "#459499" };
    case "Balance & Focus": return { icon: "target", color: "#5987c7" };
    case "Wind Down": return { icon: "moon", color: "#6b6eb8" };
    case "Shoulders & Chest": return { icon: "heart", color: "#59a382" };
    default: return { icon: "sparkles", color: "#7ba688" };
  }
}

/** The goal's color for the CSS inside, as --goal */
export const goalColor = (goal: string) => ({ "--goal": goalStyle(goal).color }) as CSSProperties;

/**
 * YogaGeek's ready-made sequences, a shelf for each goal, as in the app's Templates tab: everyone with an account sees
 * them all, and visitors the free goal's, with the others to sign up for
 */
export function TemplatesPage() {
  const { templates, templatesLoaded, posesById } = useData();
  const { isAdmin, user } = useAuth();
  const [minutes, setMinutes] = useState<number | null>(null);
  // Each goal as a shelf, or as a list to find one without scrolling sideways
  const [view, setView] = useCardView("templatesView");
  const goals = [...new Set(templates.map((t) => t.goal))];
  const shownGoals = user ? goals : goals.filter((goal) => goal === FREE_GOAL);
  // Each length the templates shown come in, shortest first
  const lengths = [...new Set(templates.filter((t) => shownGoals.includes(t.goal)).map((t) => t.minutes))].sort((a, b) => a - b);

  return (
    <div className="page">
      <PageHeader
        title="Templates"
        subtitle="Short sequences for every goal. Practice one as it is, or make it your own."
        actions={
          <>
            <ViewToggle view={view} onChange={setView} />
            {isAdmin && <Link className="btn btn-primary" to="/templates/new"><Icon name="plus" size={16} />New template</Link>}
          </>
        }
      />
      <div className="length-chips" role="group" aria-label="Length">
        {[null, ...lengths].map((length) => (
          <button key={length ?? "any"} className={`chip chip-button ${minutes === length ? "selected" : ""}`} aria-pressed={minutes === length} onClick={() => setMinutes(length)}>
            {length ? `${length} min` : "Any length"}
          </button>
        ))}
      </div>

      {!templatesLoaded ? (
        <PageLoading />
      ) : !templates.length ? (
        <EmptyState icon="templates" title="Templates didn't load">Check your connection and reload the page.</EmptyState>
      ) : (
        shownGoals.map((goal) => {
          const shown = templates.filter((t) => t.goal === goal && (minutes === null || t.minutes === minutes));
          if (!shown.length) return null;
          const style = goalStyle(goal);
          return (
            <section key={goal} className="goal-shelf" style={goalColor(goal)}>
              <header>
                <span className="goal-icon"><Icon name={style.icon} size={17} /></span>
                <h2>{goal}</h2>
                <span className="muted">{shown.length}</span>
              </header>
              {view === "list" ? (
                <div className="card-list">
                  {shown.map((template) => <TemplateRow key={template.id} template={template} posesById={posesById} />)}
                </div>
              ) : (
                <div className="shelf-row">
                  {shown.map((template) => <TemplateCard key={template.id} template={template} posesById={posesById} />)}
                </div>
              )}
            </section>
          );
        })
      )}
      {templatesLoaded && !user && goals.length > shownGoals.length && <MoreTemplates goals={goals.filter((goal) => goal !== FREE_GOAL)} />}
    </div>
  );
}

/** Under the free goal's templates for visitors: the other goals, which a free account opens */
function MoreTemplates({ goals }: { goals: string[] }) {
  const links = useAccountLinks();
  return (
    <section className="more-templates">
      <div className="more-templates-goals" aria-hidden="true">
        {goals.map((goal) => (
          <span key={goal} style={goalColor(goal)}><span className="goal-icon"><Icon name={goalStyle(goal).icon} size={15} /></span>{goal}</span>
        ))}
      </div>
      <h2>Every goal, free with an account</h2>
      <p>Create a free account to see all the templates and watch their demos. Practicing them and making them your own are part of Premium, and your first month is free.</p>
      <div className="hero-actions center">
        <Link className="btn btn-primary" to={links.signUp}>Create a free account</Link>
        <Link className="btn btn-secondary" to={links.signIn}>Sign in</Link>
      </div>
    </section>
  );
}

function TemplateCard({ template, posesById }: { template: SequenceTemplate; posesById: Map<string, Pose> }) {
  return (
    <Link to={`/templates/${template.id}`} className="shelf-card" style={goalColor(template.goal)}>
      <TemplateCollage template={template} posesById={posesById} />
      {!template.published && <NotPublished />}
      <div className="shelf-card-body">
        <strong>{template.name}</strong>
        <span className="muted">{templatePoseIds(template).length} poses · {template.level}</span>
      </div>
    </Link>
  );
}

/** A template as a row, for the list view, with a small version of its fanned photos */
function TemplateRow({ template, posesById }: { template: SequenceTemplate; posesById: Map<string, Pose> }) {
  return (
    <Link to={`/templates/${template.id}`} className="card-list-row" style={goalColor(template.goal)}>
      <PoseCollage poseIds={templatePoseIds(template)} posesById={posesById} icon={goalStyle(template.goal).icon} className="mini" />
      <span className="card-list-text">
        <strong>{template.name}</strong>
        <span className="muted">{template.minutes} min · {templatePoseIds(template).length} poses · {template.level}</span>
      </span>
      {!template.published && <NotPublished />}
      <Icon name="chevronRight" size={18} className="muted" />
    </Link>
  );
}

/** On a template only admins see yet, until one publishes it */
export function NotPublished() {
  return <span className="not-published"><Icon name="lock" size={12} />Not published</span>;
}

/** Three of the template's poses fanned out over a wash of the goal's color, the one furthest along in the middle */
export function TemplateCollage({ template, posesById, large = false }: { template: SequenceTemplate; posesById: Map<string, Pose>; large?: boolean }) {
  return <PoseCollage poseIds={templatePoseIds(template)} posesById={posesById} icon={goalStyle(template.goal).icon} badge={`${template.minutes} min`} large={large} />;
}

/**
 * Three of a sequence's poses fanned out over a wash of its color (--goal), with its icon in the corner: a template's
 * goal, or the group one of the user's own sequences is in
 */
export function PoseCollage({ poseIds, posesById, icon, badge, large = false, className = "" }: {
  poseIds: string[];
  posesById: Map<string, Pose>;
  icon: IconName;
  /** How long it takes, in the corner */
  badge?: string;
  large?: boolean;
  className?: string;
}) {
  const featured = featuredPoses(poseIds, posesById);
  return (
    <div className={`template-collage ${large ? "large" : ""} ${className}`} aria-hidden="true">
      <span className="collage-mark"><Icon name={icon} size={large ? 150 : 104} /></span>
      {/* Left, right, then the middle on top */}
      {[0, 2, 1].map((slot) => featured[slot] && (
        <span key={slot} className={`collage-photo slot-${slot}`}><PoseImage pose={featured[slot]} alt="" /></span>
      ))}
      {badge && <span className="minutes-badge"><Icon name="clock" size={13} />{badge}</span>}
    </div>
  );
}

/** Different poses from early, late and the middle of the sequence, in the order left, middle, right, as in the app */
function featuredPoses(ids: string[], posesById: Map<string, Pose>): Pose[] {
  const picked: string[] = [];
  for (const share of [0.25, 0.8, 0.5]) {
    const start = Math.round((ids.length - 1) * share);
    // The nearest pose not picked yet, looking further along first
    const order = [...ids.slice(start), ...ids.slice(0, start).reverse()];
    const id = order.find((candidate) => !picked.includes(candidate) && posesById.has(candidate));
    if (id) picked.push(id);
  }
  return picked.map((id) => posesById.get(id)!);
}
