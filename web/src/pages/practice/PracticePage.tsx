import { useEffect, useMemo, useRef } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { addPracticeMinutes } from "../../data/api";
import { useUser } from "../../data/auth";
import { useData } from "../../data/store";
import { Icon, type IconName } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import { PremiumLocked, usePremium } from "../../components/premium";
import { CueText, EmptyState, PageLoading } from "../../components/ui";
import { track } from "../../lib/analytics";
import { formatClock, formatDuration } from "../../lib/format";
import { displayName, displaySanskrit, type Sequence } from "../../lib/models";
import { SIDE_NAMES, entryCues } from "../../lib/sides";
import { sequenceFromLibraryTemplate } from "../../lib/sequenceOps";
import { SEARCH_SEQUENCE_ID } from "../../lib/searchSequence";
import { useSearchSequence } from "../templates/useSearchSequence";
import { Dropdown } from "./Dropdown";
import { MusicMenu, SpotifyDock } from "./MusicMenu";
import { useImmersive } from "./useImmersive";
import { usePractice, type FlatPose, type PracticeTiming, type PracticeVoice } from "./usePractice";

/** Practice one of the user's sequences, a community sequence, or one of YogaGeek's templates */
export function PracticePage({ shared = false, template = false }: { shared?: boolean; template?: boolean }) {
  const { sequenceId = "" } = useParams();
  const [params] = useSearchParams();
  const { sequences, sharedSequences, sequencesLoaded, templates, templatesLoaded, posesLoaded, posesById } = useData();
  const { isPremium, billingLoaded, canOpenShared } = usePremium();
  // A sequence made from templates for a search, or one of the templates
  const searched = template && sequenceId === SEARCH_SEQUENCE_ID;
  const forSearch = useSearchSequence(searched);
  // Made once, so the session keeps the same sequence
  const libraryTemplate = searched ? forSearch.template : template ? templates.find((t) => t.id === sequenceId) : undefined;
  const templateSequence = useMemo(() => libraryTemplate && sequenceFromLibraryTemplate(libraryTemplate), [libraryTemplate]);

  if (!billingLoaded || !posesLoaded || !forSearch.ready || (template ? !templatesLoaded : !shared && !sequencesLoaded)) return <PageLoading />;
  if (!(shared ? canOpenShared(sequenceId) : isPremium)) return <div className="page"><PremiumLocked title="Practice with guided timers" message="Practice your sequences and the community's with YogaGeek Premium." /></div>;

  const sequence = template ? templateSequence : shared ? sharedSequences.find((s) => s.id === sequenceId)?.sequence : sequences.find((s) => s.id === sequenceId);
  const back = template ? `/templates/${sequenceId}${searched ? forSearch.address(forSearch.asked) : ""}` : shared ? `/community/sequences/${sequenceId}` : `/sequences/${sequenceId}`;
  if (!sequence || !sequence.sections.some((s) => s.poses.length)) {
    return (
      <div className="page">
        <EmptyState icon="play" title={sequence ? "Nothing to practice yet" : "Sequence not found"} actions={<Link className="btn btn-secondary" to={template ? "/templates" : shared ? "/community" : "/sequences"}>Go back</Link>}>
          {sequence ? "Add some poses to this sequence first." : "It may have been deleted."}
        </EmptyState>
      </div>
    );
  }

  const section = params.get("section");
  return <PracticeSession sequence={sequence} posesById={posesById} shared={shared} startSection={section !== null ? Number(section) : undefined} exitTo={back} />;
}

const VOICES: { value: PracticeVoice; label: string; detail: string; icon: IconName }[] = [
  { value: "silent", label: "Silent", detail: "No voice — just timers and chimes", icon: "volumeOff" },
  { value: "poseNames", label: "Pose names", detail: "Says each pose's name as you reach it", icon: "volumeLow" },
  { value: "namesAndCues", label: "Names & cues", detail: "Says the name, then as many cues as the pose has time for", icon: "volume" },
];

const TIMINGS: { value: PracticeTiming; label: string; detail: string; icon: IconName }[] = [
  { value: "smart", label: "Smart timing", detail: "Shares each section's time between its poses and moves on for you", icon: "sparkles" },
  { value: "section", label: "Section timer", detail: "One timer for the section; you move between poses", icon: "clock" },
];

function PracticeSession({ sequence, posesById, shared, startSection, exitTo }: { sequence: Sequence; posesById: ReturnType<typeof useData>["posesById"]; shared: boolean; startSection?: number; exitTo: string }) {
  const user = useUser();
  const navigate = useNavigate();
  const p = usePractice(sequence, posesById, startSection);
  const { immersive, idle, enter, leave } = useImmersive(p.playing);
  const recorded = useRef(0);
  const started = useRef(false);

  /** Adds the minutes practiced since the last time they were recorded to the profile */
  const recordMinutes = () => {
    const minutes = Math.floor(p.elapsed / 60) - recorded.current;
    if (minutes > 0) {
      recorded.current += minutes;
      addPracticeMinutes(user.uid, minutes).catch(() => {});
    }
  };

  // Once, when practice first plays
  useEffect(() => {
    if (!p.playing || started.current) return;
    started.current = true;
    track("start_practice", { shared, voice: p.voice });
  }, [p.playing]);

  // Only when practice completes
  useEffect(() => {
    if (!p.complete) return;
    leave();
    recordMinutes();
    track("complete_practice", { shared, minutes: Math.round(p.elapsed / 60) });
  }, [p.complete]);

  const exit = () => {
    p.pause();
    recordMinutes();
    navigate(exitTo);
  };

  // The next photo is ready when its pose comes
  const nextPhoto = p.upcoming?.pose?.imageURL;
  useEffect(() => {
    if (nextPhoto) new Image().src = nextPhoto;
  }, [nextPhoto]);

  // Space plays and pauses, arrows move between poses, F fills the screen, Escape leaves that and then practice
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      // Space presses a focused button, and Escape closes an open menu first
      if (target?.closest?.("input, textarea, select") || (event.key === " " && target?.closest?.("button"))) return;
      if (event.key === "Escape" && document.querySelector(".practice .dropdown-panel")) return;
      if (event.key === " ") { event.preventDefault(); if (p.playing) p.pause(); else p.play(); }
      else if (event.key === "ArrowRight") p.next();
      else if (event.key === "ArrowLeft") p.previous();
      else if (event.key.toLowerCase() === "f" && !event.metaKey && !event.ctrlKey && !event.altKey) { if (immersive) leave(); else enter(); }
      else if (event.key === "Escape") { if (immersive) leave(); else exit(); }
    };
    // Before the menus hear it, while an open one can still be seen
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const current = p.current!;
  const cues = entryCues(current.entry, current.pose, current.side);
  const sectionCount = sequence.sections.filter((s) => s.poses.length).length;
  const sectionNumber = sequence.sections.slice(0, current.sectionIndex + 1).filter((s) => s.poses.length).length;
  const timing = TIMINGS.find((t) => t.value === p.timing)!;
  const voice = VOICES.find((v) => v.value === p.voice)!;

  if (p.complete) {
    return (
      <div className="practice practice-complete">
        <div className="complete-card">
          <div className="complete-icon"><Icon name="sparkles" size={34} /></div>
          <h1>Namaste</h1>
          <p>You finished <strong>{sequence.name || "your sequence"}</strong>{p.elapsed >= 60 && <> in {formatDuration(p.elapsed)}</>}.</p>
          <div className="complete-actions">
            <button className="btn btn-secondary btn-lg" onClick={p.restart}><Icon name="restart" />Practice again</button>
            <button className="btn btn-primary btn-lg" onClick={() => navigate(exitTo)}>Done</button>
          </div>
        </div>
      </div>
    );
  }

  const ring = p.mode === "perPose" ? { remaining: p.timeRemaining, total: p.poseTotal } : p.mode === "sectionLevel" ? { remaining: p.sectionRemaining, total: p.sectionTotal } : null;

  return (
    <div className={`practice ${immersive ? "immersive" : ""} ${immersive && idle ? "idle" : ""}`}>
      <header className="practice-top">
        <button className="icon-btn" onClick={exit} aria-label="End practice"><Icon name="x" /></button>
        <div className="practice-title">
          <strong>{sequence.name || "Practice"}</strong>
          <span>Section {sectionNumber} of {sectionCount} · {current.sectionName}</span>
        </div>
        <div className="practice-settings">
          {p.canChooseTiming && (
            <Dropdown icon={timing.icon} label={timing.label}>
              {(close) => (
                <>
                  <p className="dropdown-title">Timing</p>
                  {TIMINGS.map((t) => (
                    <button key={t.value} className={`dropdown-option ${t.value === p.timing ? "selected" : ""}`} onClick={() => { p.setTiming(t.value); close(); }}>
                      <Icon name={t.icon} size={18} /><span><strong>{t.label}</strong><small>{t.detail}</small></span>{t.value === p.timing && <Icon name="check" size={16} />}
                    </button>
                  ))}
                </>
              )}
            </Dropdown>
          )}
          <Dropdown icon={voice.icon} label={`Voice: ${voice.label}`}>
            {(close) => (
              <>
                <p className="dropdown-title">Voice</p>
                {VOICES.map((v) => (
                  <button key={v.value} className={`dropdown-option ${v.value === p.voice ? "selected" : ""}`} onClick={() => { p.setVoice(v.value); close(); }}>
                    <Icon name={v.icon} size={18} /><span><strong>{v.label}</strong><small>{v.detail}</small></span>{v.value === p.voice && <Icon name="check" size={16} />}
                  </button>
                ))}
              </>
            )}
          </Dropdown>
          <MusicMenu music={p.music} />
        </div>
      </header>

      <div className="practice-progress" aria-hidden="true">
        <div style={{ width: `${((p.index + 1) / p.flat.length) * 100}%` }} />
      </div>

      <SpotifyDock music={p.music} />

      <main className="practice-body">
        <div className="practice-image">
          {/* The photo again, blurred, behind the edges the whole photo leaves */}
          {immersive && current.pose?.imageURL && <img className="practice-backdrop" src={current.pose.imageURL} alt="" aria-hidden="true" />}
          <PoseImage key={current.entry.poseId} pose={current.pose} mirrored={current.entry.mirrored} />
        </div>

        <div className="practice-info">
          <div className="practice-meta">
            <span className="practice-count">Pose {p.index + 1} of {p.flat.length}</span>
            {current.rounds > 1 && <span className="practice-badge"><Icon name="repeat" size={14} />Round {current.round} of {current.rounds}</span>}
            {current.reps > 1 && <span className="practice-badge">{current.rep} of {current.reps} times</span>}
            {current.side && <span className={`practice-badge side ${current.side}`}><i />{SIDE_NAMES[current.side]} side</span>}
          </div>
          <h1>{displayName(current.entry, current.pose)}</h1>
          {displaySanskrit(current.entry, current.pose) && <p className="sanskrit">{displaySanskrit(current.entry, current.pose)}</p>}

          {current.entry.breath && <p className="practice-breath"><Icon name="wind" size={18} />{current.entry.breath}</p>}

          {cues.length > 0 && (
            <ul className="practice-cues">
              {cues.map((cue, i) => <li key={i}><CueText cue={cue} /></li>)}
            </ul>
          )}
          {current.entry.notes && <p className="practice-notes"><Icon name="note" size={16} />{current.entry.notes}</p>}

          {(p.mode === "sectionLevel" || p.sharing) && (
            <ol className="section-pose-list">
              {p.sectionPoses.map((item) => (
                <li key={item.index}>
                  <button className={item.entry.id === current.entry.id && item.side === current.side ? "current" : ""} onClick={() => p.jumpTo(item.index)}>
                    {displayName(item.entry, item.pose)}{item.side && `, ${item.side}`}{item.reps > 1 && ` ×${item.reps}`}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </main>

      <footer className="practice-controls">
        <div className="practice-timer">
          {ring ? <TimerRing remaining={ring.remaining} total={ring.total} label={p.mode === "sectionLevel" ? "Section" : "Pose"} /> : (
            <div className="flow-note"><Icon name="wind" size={20} /><span>Free flow — move on when you're ready</span></div>
          )}
        </div>

        <div className="control-buttons">
          <button className="icon-btn large" onClick={p.previousSection} aria-label="Previous section" title="Previous section"><Icon name="skipBack" /></button>
          <button className="icon-btn large" onClick={p.previous} disabled={!p.hasPrevious} aria-label="Previous pose"><Icon name="chevronLeft" size={26} /></button>
          <button className="play-btn" onClick={p.playing ? p.pause : p.play} aria-label={p.playing ? "Pause" : "Play"}>
            <Icon name={p.playing ? "pause" : "play"} size={30} filled />
          </button>
          <button className="icon-btn large" onClick={p.next} aria-label={p.hasNext ? "Next pose" : "Finish"}><Icon name="chevronRight" size={26} /></button>
          <button className="icon-btn large" onClick={p.nextSection} aria-label="Next section" title="Next section"><Icon name="skipForward" /></button>
          {/* In the corner of the playing buttons, as video players have it, so it doesn't look like a way to enlarge the photo */}
          <button className="icon-btn large immersive-btn" onClick={immersive ? leave : enter} title={immersive ? "Exit full screen (F)" : "Full screen (F)"} aria-label={immersive ? "Exit full screen" : "Full screen"}>
            <Icon name={immersive ? "minimize" : "maximize"} size={22} />
          </button>
        </div>

        <div className="practice-foot">
          <span>{p.upcoming ? <>Up next: <strong>{displayName(p.upcoming.entry, p.upcoming.pose)}</strong>{upcomingNote(p.upcoming, current)}</> : "Last pose"}</span>
          <span className="muted">{formatClock(p.elapsed)}{p.sessionTotal > 0 && ` / ${formatClock(p.sessionTotal)}`}</span>
        </div>
      </footer>
    </div>
  );
}

/** What's different about the next step: another time of the same pose, its side, or a new round */
function upcomingNote(next: FlatPose, current: FlatPose) {
  if (next.rep > 1) return ` · ${next.rep} of ${next.reps}`;
  if (next.side) return ` · ${next.side} side`;
  if (next.rounds > 1 && (next.round !== current.round || next.sectionIndex !== current.sectionIndex)) return ` · round ${next.round} of ${next.rounds}`;
  return "";
}

function TimerRing({ remaining, total, label }: { remaining: number; total: number; label: string }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progress = total > 0 ? (total - remaining) / total : 0;
  return (
    <div className="timer-ring" role="timer" aria-label={`${label} time left ${formatClock(remaining)}`}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} className="track" />
        <circle cx="50" cy="50" r={radius} className="fill" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress)} />
      </svg>
      <div className="timer-text">
        <strong>{formatClock(remaining)}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}
