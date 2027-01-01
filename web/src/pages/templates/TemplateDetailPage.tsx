import { Suspense, lazy, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../data/auth";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import { SideBadge } from "../../components/SideBadge";
import { GuestFeature } from "../../components/guest";
import { usePremium } from "../../components/premium";
import { EmptyState, PageLoading } from "../../components/ui";
import { track } from "../../lib/analytics";
import { formatDuration } from "../../lib/format";
import { displayName, displaySanskrit, isTimedSection, templatePoseIds, worksBothSides } from "../../lib/models";
import { sequenceFromLibraryTemplate } from "../../lib/sequenceOps";
import { SEARCH_SEQUENCE_ID } from "../../lib/searchSequence";
import { canWatch } from "../../components/flow/watchable";
import { FREE_GOAL, NotPublished, TemplateCollage, goalColor, goalStyle } from "./TemplatesPage";
import { useSearchSequence } from "./useSearchSequence";

// three.js loads only when someone watches
const WatchFlow = lazy(() => import("../../components/flow/WatchFlow"));

/**
 * A template's poses, section by section, with practicing it and saving a copy to change, as in the app; or the
 * sequence made from templates for a search in Explore (/templates/for-search?q=easy%20core) or with a pose
 * (?pose=warrior-ii), with its lengths
 */
export function TemplateDetailPage() {
  const { templateId = "" } = useParams();
  const searched = templateId === SEARCH_SEQUENCE_ID;
  const forSearch = useSearchSequence(searched);
  const { templates, templatesLoaded, posesById } = useData();
  const { isAdmin, user } = useAuth();
  const { requirePremium } = usePremium();
  const navigate = useNavigate();
  const [watching, setWatching] = useState(false);

  if (!templatesLoaded || !forSearch.ready) return <PageLoading />;
  // Back to the pose it was made with, or the search
  const { pose } = forSearch;
  const back = pose ? `/poses/${encodeURIComponent(pose.id)}` : `/explore?q=${encodeURIComponent(forSearch.query)}`;
  const template = searched ? forSearch.template : templates.find((t) => t.id === templateId);
  if (!template && searched) {
    return (
      <div className="page">
        <EmptyState icon="templates" title={`No sequence ${pose ? "with this pose" : "for this search"} yet`} actions={<Link className="btn btn-secondary" to={back}>Back to {pose ? pose.nameEnglish : "Explore"}</Link>}>
          None of YogaGeek's templates has {pose ? "this pose" : "these poses"} yet.
        </EmptyState>
      </div>
    );
  }
  if (!template) {
    return (
      <div className="page">
        <EmptyState icon="templates" title="Template not found" actions={<Link className="btn btn-secondary" to="/templates">All templates</Link>}>
          It may have been renamed or removed.
        </EmptyState>
      </div>
    );
  }

  // Visitors see the free goal's templates; the others open with a free account
  if (!user && !searched && template.goal !== FREE_GOAL) return <GuestFeature feature="templates" />;

  const style = goalStyle(template.goal);
  const address = searched ? forSearch.address(forSearch.asked) : "";
  const here = `/templates/${template.id}${address}`;
  const practice = () => requirePremium(() => {
    track("practice_template", { template: template.id });
    navigate(`/practice/template/${template.id}${address}`);
  }, here);
  const use = () => requirePremium(() => {
    track("use_template", { template: template.id });
    navigate("/sequences/new", { state: { draft: sequenceFromLibraryTemplate(template) } });
  }, here);
  // Once the 3D teacher knows every pose
  const watchable = canWatch(template.sections);
  let number = 0;
  const timed = template.sections.filter(isTimedSection).length;

  return (
    <div className="page template-detail" style={goalColor(template.goal)}>
      <div className="template-topbar">
        {searched
          ? <Link className="back-link" to={back}><Icon name="chevronLeft" size={18} />{pose ? pose.nameEnglish : "Explore"}</Link>
          : <Link className="back-link" to="/templates"><Icon name="chevronLeft" size={18} />Templates</Link>}
        {isAdmin && !searched && <Link className="btn btn-secondary btn-sm" to={`${here}/edit`}><Icon name="pencil" size={15} />Edit template</Link>}
      </div>
      <div className="template-hero">
        <TemplateCollage template={template} posesById={posesById} large />
        {watchable && (
          <button className="btn btn-secondary flow-watch" onClick={() => setWatching(true)}>
            <Icon name="play" size={16} filled />Watch the flow
          </button>
        )}
      </div>
      {watching && (
        <Suspense fallback={null}>
          <WatchFlow source={template} posesById={posesById} onClose={() => setWatching(false)} />
        </Suspense>
      )}

      <div className="template-intro">
        <span className="template-goal"><Icon name={style.icon} size={16} />{template.goal}</span>
        {!template.published && !searched && <NotPublished />}
        <h1>{template.name}</h1>
        <p className="muted">{template.description}</p>
      </div>

      <div className="template-stats">
        <div><Icon name="clock" size={18} /><strong>{template.minutes} min</strong><span>About</span></div>
        <div><Icon name="explore" size={18} /><strong>{templatePoseIds(template).length}</strong><span>Poses</span></div>
        <div><Icon name="layers" size={18} /><strong>{template.level}</strong><span>Level</span></div>
      </div>

      {searched && forSearch.lengths.length > 1 && (
        <div className="search-lengths" role="group" aria-label="Length">
          <span className="muted">Length</span>
          {forSearch.lengths.map((length) => (
            <Link
              key={length.minutes}
              className={`chip chip-button ${length.minutes === template.minutes ? "selected" : ""}`}
              to={forSearch.address(length.asked)}
              replace
              aria-current={length.minutes === template.minutes ? "true" : undefined}
            >
              {length.minutes} min
            </Link>
          ))}
        </div>
      )}

      {template.sections.map((section, index) => (
        <section key={index} className="template-part">
          <header>
            <h2>{section.name}</h2>
            {section.repetitions && (
              <span className="template-rounds">
                <Icon name="repeat" size={15} />{section.repetitions} rounds{section.switchSides && ", switching sides"}
              </span>
            )}
            {section.seconds > 0 && <span className="muted">about {formatSeconds(section.seconds)}</span>}
          </header>
          <ol className="template-poses" start={number + 1}>
            {section.poses.map((entry) => {
              number += 1;
              const pose = posesById.get(entry.poseId);
              const sanskrit = displaySanskrit(entry, pose);
              const body = (
                <>
                  <span className="pose-number">{number}</span>
                  <PoseImage pose={pose} alt="" mirrored={entry.mirrored} />
                  <span className="template-pose-names">
                    <strong>
                      {pose || entry.customName ? displayName(entry, pose) : "Pose unavailable"}
                      {entry.repetitions && <span className="reps-badge">×{entry.repetitions}{worksBothSides(entry) && " each side"}</span>}
                      <SideBadge entry={entry} pose={pose} switchSides={!!section.switchSides && !!section.repetitions} />
                    </strong>
                    {sanskrit && <span className="sanskrit">{sanskrit}</span>}
                    {entry.duration !== undefined && <span className="muted template-pose-time"><Icon name="clock" size={13} />{formatDuration(entry.duration)}</span>}
                  </span>
                  {pose && <Icon name="chevronRight" size={18} />}
                </>
              );
              return (
                <li key={entry.id}>
                  {pose ? <Link to={`/poses/${encodeURIComponent(entry.poseId)}`}>{body}</Link> : <div>{body}</div>}
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {timed < template.sections.length && (
        <p className="fine-print">
          {timed
            ? `Sections without hold times get a share of the ${template.minutes} minutes, so move through their poses at your own pace.`
            : `No hold times are set: each section gets a share of the ${template.minutes} minutes, so move through its poses at your own pace.`}
        </p>
      )}

      <div className="template-actions">
        <button className="btn btn-secondary btn-lg" onClick={practice}><Icon name="play" size={18} filled />Practice</button>
        <button className="btn btn-primary btn-lg" onClick={use}><Icon name="pencil" size={18} />{searched ? "Use sequence" : "Use template"}</button>
      </div>
    </div>
  );
}

/** "2 min" or "2 min 30 sec", like the app */
export function formatSeconds(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (!minutes) return `${rest} sec`;
  return rest ? `${minutes} min ${rest} sec` : `${minutes} min`;
}
