// Practice playback, following the iPhone app's PracticeViewModel: each section runs on its own pose timers,
// on one timer for the whole section, or in free flow without a timer, depending on which durations are set.
// A section repeated for several rounds, a pose repeated several times, and each side of a one-sided pose done on
// both are steps of their own
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { plainCue } from "../../lib/cueMarkdown";
import { displayName, repetitionsOf, type Pose, type PoseEntry, type Sequence } from "../../lib/models";
import { MusicPlayer } from "../../lib/music";
import { SIDE_NAMES, entryCues, isOneSided, roundSides, type Side } from "../../lib/sides";
import { PhraseSpeaker, chime, spoken } from "../../lib/speech";

export type TimingMode = "perPose" | "sectionLevel" | "flow";
export type PracticeVoice = "silent" | "poseNames" | "namesAndCues";

/** Poses in a timed section that have no duration of their own still move on, after this many seconds */
const DEFAULT_POSE_DURATION = 30;
const VOICE_KEY = "practiceVoice";

export interface FlatPose {
  sectionIndex: number;
  sectionId: string;
  sectionName: string;
  entry: PoseEntry;
  pose?: Pose;
  /** Which round of the section this is, from 1, of how many */
  round: number;
  rounds: number;
  /** Which time in a row for the pose, from 1, of how many */
  rep: number;
  reps: number;
  /** For a one-sided pose, the side this step works */
  side?: Side;
}

function loadVoice(): PracticeVoice {
  try {
    const saved = localStorage.getItem(VOICE_KEY);
    if (saved === "silent" || saved === "poseNames" || saved === "namesAndCues") return saved;
  } catch {
    // Storage can be unavailable (private windows); the default is fine
  }
  return "poseNames";
}

export function usePractice(sequence: Sequence, posesById: Map<string, Pose>, startSection?: number) {
  const flat = useMemo<FlatPose[]>(
    () => sequence.sections.flatMap((section, sectionIndex) => {
      const rounds = repetitionsOf(section);
      return Array.from({ length: rounds }, (_, round) => section.poses.flatMap((entry) => {
        const reps = repetitionsOf(entry);
        const pose = posesById.get(entry.poseId);
        return (roundSides(entry, round + 1, !!section.switchSides && rounds > 1, isOneSided(entry.poseId, pose)) ?? [undefined]).flatMap((side) =>
          Array.from({ length: reps }, (_, rep) => ({
            sectionIndex, sectionId: section.id, sectionName: section.name, entry, pose,
            round: round + 1, rounds, rep: rep + 1, reps, side,
          })));
      })).flat();
    }),
    [sequence, posesById],
  );

  /**
   * Each section's timer, for one round. With only a target length for the whole sequence, it's shared evenly
   * between the sections that have poses
   */
  const sectionDurations = useMemo(() => {
    const durations = new Map<string, number>();
    const noneSet = sequence.sections.every((s) => s.sectionDuration === undefined && s.poses.every((p) => p.duration === undefined));
    const withPoses = sequence.sections.filter((s) => s.poses.length);
    if (sequence.targetDuration > 0 && noneSet && withPoses.length) {
      withPoses.forEach((s) => durations.set(s.id, Math.floor(sequence.targetDuration / withPoses.length / repetitionsOf(s))));
    }
    sequence.sections.forEach((s) => s.sectionDuration !== undefined && durations.set(s.id, s.sectionDuration));
    return durations;
  }, [sequence]);

  const modeFor = useCallback((sectionIndex: number): TimingMode => {
    const section = sequence.sections[sectionIndex];
    if (!section) return "flow";
    if (section.poses.some((p) => p.duration !== undefined)) return "perPose";
    if (sectionDurations.has(section.id)) return "sectionLevel";
    return "flow";
  }, [sequence, sectionDurations]);

  const firstIndex = useMemo(() => {
    if (startSection === undefined) return 0;
    const index = flat.findIndex((f) => f.sectionIndex === startSection);
    return index >= 0 ? index : 0;
  }, [flat, startSection]);

  const poseSeconds = useCallback((index: number) => {
    const item = flat[index];
    if (!item) return 0;
    return item.entry.duration ?? (modeFor(item.sectionIndex) === "perPose" ? DEFAULT_POSE_DURATION : 0);
  }, [flat, modeFor]);

  const [index, setIndex] = useState(firstIndex);
  const [timeRemaining, setTimeRemaining] = useState(() => poseSeconds(firstIndex));
  const [sectionRemaining, setSectionRemaining] = useState(() => sectionDurations.get(flat[firstIndex]?.sectionId ?? "") ?? 0);
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [complete, setComplete] = useState(false);
  const [voice, setVoiceState] = useState<PracticeVoice>(loadVoice);
  const [speaker] = useState(() => new PhraseSpeaker());
  const [music] = useState(() => new MusicPlayer());

  const current = flat[index];
  const mode = current ? modeFor(current.sectionIndex) : "flow";

  // MARK: Speech

  const phrasesFor = useCallback((i: number, withCues: boolean) => {
    const item = flat[i];
    if (!item) return [];
    // After the first time, a repeated pose is counted rather than named again
    if (item.rep > 1) return [String(item.rep)];
    const phrases: string[] = [];
    const before = flat[i - 1];
    if (item.rounds > 1 && (!before || before.sectionIndex !== item.sectionIndex || before.round !== item.round)) {
      phrases.push(`Round ${item.round} of ${item.rounds}`);
    }
    phrases.push(spoken(displayName(item.entry, item.pose)));
    if (item.side) phrases.push(`${SIDE_NAMES[item.side]} side`);
    if (item.reps > 1) phrases.push(`${item.reps} times`);
    if (withCues) {
      phrases.push(...entryCues(item.entry, item.pose, item.side).map(plainCue).filter(Boolean).map(spoken));
    }
    return phrases;
  }, [flat]);

  const announce = useCallback((i: number) => {
    if (voice === "silent") return;
    speaker.speak(phrasesFor(i, voice === "namesAndCues"));
  }, [voice, phrasesFor]);

  // Natural-voice recordings for everything practice will say, starting with where it begins
  useEffect(() => {
    if (voice === "silent") return;
    const order = [...flat.keys()].slice(index).concat([...flat.keys()].slice(0, index));
    speaker.prefetch(order.flatMap((i) => phrasesFor(i, voice === "namesAndCues")));
    // Only when the voice or sequence changes; prefetching again for every pose would be wasted work
  }, [voice, flat]);

  // Music dips while the voice speaks, and everything stops when practice closes
  useEffect(() => {
    speaker.onSpeaking = (speaking) => music.duck(speaking);
    return () => {
      speaker.stop();
      music.dispose();
    };
  }, [speaker, music]);

  // MARK: Moving between poses

  const goTo = useCallback((next: number, { announceIt = true, resetSection = false } = {}) => {
    const target = flat[next];
    if (!target) return;
    const previous = flat[index];
    // Each round of a section starts like a new section: its timer resets and the chime sounds
    const newRound = !previous || previous.sectionIndex !== target.sectionIndex || previous.round !== target.round;
    setIndex(next);
    setTimeRemaining(poseSeconds(next));
    if (newRound || resetSection) {
      setSectionRemaining(sectionDurations.get(target.sectionId) ?? 0);
      if (newRound && voice !== "silent") chime();
    }
    if (announceIt && playing) announce(next);
  }, [flat, index, poseSeconds, sectionDurations, voice, playing, announce]);

  const finish = useCallback(() => {
    setPlaying(false);
    setComplete(true);
    speaker.stop();
    music.pause();
    if (voice !== "silent") chime(true);
  }, [voice]);

  const next = useCallback(() => (index < flat.length - 1 ? goTo(index + 1) : finish()), [index, flat.length, goTo, finish]);
  const previous = useCallback(() => index > 0 && goTo(index - 1), [index, goTo]);

  const nextSection = useCallback(() => {
    const target = flat.findIndex((f) => current && f.sectionIndex > current.sectionIndex);
    if (target >= 0) goTo(target);
    else finish();
  }, [flat, current, goTo, finish]);

  /** The next round of this section, or the next section after its last round */
  const nextRound = useCallback(() => {
    const target = flat.findIndex((f, i) => i > index && current && (f.sectionIndex !== current.sectionIndex || f.round !== current.round));
    if (target >= 0) goTo(target);
    else finish();
  }, [flat, index, current, goTo, finish]);

  const previousSection = useCallback(() => {
    if (!current) return;
    const sectionStart = flat.findIndex((f) => f.sectionIndex === current.sectionIndex);
    // Partway through a section, back goes to its start first
    if (index > sectionStart) return goTo(sectionStart, { resetSection: true });
    const previousStart = flat.findIndex((f) => f.sectionIndex === current.sectionIndex - 1);
    if (previousStart >= 0) goTo(previousStart);
  }, [flat, current, index, goTo]);

  // MARK: Timer

  const tick = useRef<() => void>(() => {});
  tick.current = () => {
    setElapsed((e) => e + 1);
    if (mode === "perPose") {
      if (timeRemaining <= 1) {
        setTimeRemaining(0);
        setTimeout(next, 400);
      } else {
        setTimeRemaining(timeRemaining - 1);
      }
    } else if (mode === "sectionLevel") {
      if (sectionRemaining <= 1) {
        setSectionRemaining(0);
        setTimeout(nextRound, 400);
      } else {
        setSectionRemaining(sectionRemaining - 1);
      }
    }
  };

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => tick.current(), 1000);
    return () => clearInterval(timer);
  }, [playing]);

  const play = useCallback(() => {
    if (complete) return;
    setPlaying(true);
    announce(index);
    // Music comes back with practice, or starts with the track chosen last time
    if (music.source) music.resumeWithPractice();
    else if (music.remembered) music.playTrack(music.remembered);
  }, [complete, announce, index, music]);

  const pause = useCallback(() => {
    setPlaying(false);
    speaker.stop();
    music.pause();
  }, [speaker, music]);

  const restart = useCallback(() => {
    speaker.stop();
    setComplete(false);
    setElapsed(0);
    setIndex(firstIndex);
    setTimeRemaining(poseSeconds(firstIndex));
    setSectionRemaining(sectionDurations.get(flat[firstIndex]?.sectionId ?? "") ?? 0);
    setPlaying(false);
  }, [firstIndex, poseSeconds, sectionDurations, flat]);

  const setVoice = useCallback((value: PracticeVoice) => {
    setVoiceState(value);
    try {
      localStorage.setItem(VOICE_KEY, value);
    } catch {
      // Not remembered this time
    }
    if (value !== "namesAndCues") speaker.stop();
  }, []);

  /** Priority as in the app: the target length, else the poses' durations, else the sections' */
  const sessionTotal = useMemo(() => {
    if (sequence.targetDuration > 0) return sequence.targetDuration;
    const poses = flat.reduce((sum, f) => sum + (f.entry.duration ?? 0), 0);
    if (poses > 0) return poses;
    return sequence.sections.reduce((sum, s) => sum + (sectionDurations.get(s.id) ?? 0) * repetitionsOf(s), 0);
  }, [sequence, flat, sectionDurations]);

  // This round's poses, each once
  const sectionPoses = current
    ? flat.map((f, i) => ({ ...f, index: i })).filter((f) => f.sectionIndex === current.sectionIndex && f.round === current.round && f.rep === 1)
    : [];

  return {
    flat, index, current, mode, voice, playing, complete, elapsed, sessionTotal, sectionPoses, music,
    upcoming: flat[index + 1],
    timeRemaining, poseTotal: poseSeconds(index),
    sectionRemaining, sectionTotal: current ? sectionDurations.get(current.sectionId) ?? 0 : 0,
    hasPrevious: index > 0, hasNext: index < flat.length - 1,
    play, pause, next, previous, nextSection, previousSection, restart, setVoice,
    jumpTo: (i: number) => goTo(i),
  };
}
