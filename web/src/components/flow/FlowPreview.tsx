import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Icon } from "../Icon";
import { Modal, Segmented, Spinner } from "../ui";
import { cuePieces } from "../../lib/cueMarkdown";
import { displayName, displaySanskrit, timesThrough, type Pose, type PoseEntry, type SequenceTemplate } from "../../lib/models";
import { entryCues, isOneSided, roundSides, type Side } from "../../lib/sides";
import { BODY_POSES } from "./bodyPoses";
import { blend, bodyPose, emptyPose, flowPoses, type BodyPose } from "./posing";
import { FLOOR, buildStage, disposeScene } from "./studio";
import { Teacher } from "./teacher";

type Speed = "quick" | "real";

/** One time through a pose, in order, as Practice goes */
interface Step {
  poseId: string;
  /** On its other side, for a one-sided pose */
  mirrored: boolean;
  name: string;
  sanskrit: string;
  cue: string;
  /** Which side a one-sided pose works */
  side?: "right" | "left";
  /** The entry's place in the template, counted again each round */
  number: number;
  round: number;
  rounds: number;
  rep: number;
  reps: number;
  /** The hold in Practice */
  seconds: number;
}

/** A step on the clock: moving into its pose (through another one, going to a pose's other side), then holding it,
 * or, for a moving pose like Cat-Cow, going through its positions and back */
interface Beat {
  from: BodyPose;
  via?: BodyPose;
  to: BodyPose;
  flow: BodyPose[];
  /** Seconds for each position of a moving pose */
  breath: number;
  start: number;
  move: number;
  end: number;
}

const BREATH_SECONDS = 5;
/** Each position of a moving pose takes about a breath in or out */
const FLOW_SECONDS = { quick: 1.3, real: 2.5 };
/** The title shows this long before the first pose's name */
const TITLE_SECONDS = 2.5;

/** A 3D teacher going through a template's poses, with the moves between them, in YogaGeek's illustrated style */
export default function FlowPreview({ template, posesById, onClose }: {
  template: SequenceTemplate;
  posesById: Map<string, Pose>;
  onClose: () => void;
}) {
  const steps = useMemo(() => flowSteps(template, posesById), [template, posesById]);
  const [speed, setSpeed] = useState<Speed>("quick");
  const beats = useMemo(() => flowBeats(steps, speed), [steps, speed]);
  /** -1 while the title shows */
  const [stepIndex, setStepIndex] = useState(-1);
  const [playing, setPlaying] = useState(true);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  const stageRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const clock = useRef({ time: 0, playing: true, beats, index: -1 });

  useEffect(() => {
    clock.current.playing = playing;
  }, [playing]);

  // Keeps her on the same pose when the speed changes
  useEffect(() => {
    const state = clock.current;
    if (state.beats !== beats) {
      if (state.index >= 0) state.time = beats[state.index]?.start ?? 0;
      state.beats = beats;
    }
  }, [beats]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // See-through, over the cream backdrop and sun drawn behind it
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.domElement.className = "flow-canvas";
    renderer.domElement.setAttribute("aria-label", `A 3D teacher going through ${template.name}`);
    stage.append(renderer.domElement);

    const scene = new THREE.Scene();
    buildStage(scene);
    let teacher: Teacher | undefined;
    let cancelled = false;
    Teacher.load(`${import.meta.env.BASE_URL}flow/teacher.glb`)
      .then((loaded) => {
        scene.add(loaded.object);
        if (cancelled) {
          disposeScene(scene);
          return;
        }
        teacher = loaded;
        setStatus("ready");
      })
      .catch((error) => {
        console.error("[FlowPreview]", error);
        if (!cancelled) setStatus("failed");
      });

    // A three-quarter view from her front right, so the mat runs away to the right as in the illustrations
    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.82, 0);
    camera.position.setFromSphericalCoords(5.6, 0.43 * Math.PI, -0.2 * Math.PI).add(controls.target);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.minDistance = 3;
    controls.maxDistance = 8;
    controls.minPolarAngle = 0.2 * Math.PI;
    controls.maxPolarAngle = 0.5 * Math.PI;
    controls.update();
    controls.saveState();
    const frontView = () => controls.reset();
    renderer.domElement.addEventListener("dblclick", frontView);

    const resize = () => {
      const { width, height } = stage.getBoundingClientRect();
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Wide, she stands right of the words; tall, below them
      if (width / height > 1.2) camera.setViewOffset(width, height, -0.15 * width, 0, width, height);
      else camera.setViewOffset(width, height, 0, -0.16 * height, width, height);
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    resize();

    const pose = emptyPose();
    const breath = new THREE.Quaternion();
    const xAxis = new THREE.Vector3(1, 0, 0);
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const state = clock.current;
      const total = state.beats.at(-1)?.end ?? 0;
      // The clock waits for her to arrive
      if (state.playing && teacher) {
        state.time += Math.min((now - last) / 1000, 0.1);
        if (state.time >= total) {
          state.time = total;
          setPlaying(false);
        }
      }
      last = now;

      const at = beatAt(state.beats, state.time);
      const index = state.time < TITLE_SECONDS ? -1 : at;
      if (index !== state.index) {
        state.index = index;
        setStepIndex(index);
      }
      const beat = state.beats[at];
      if (beat) poseAt(beat, state.time - beat.start, pose);
      // A slow breath, lifting the chest a little
      const inhale = (1 - Math.cos((2 * Math.PI * now) / 1000 / BREATH_SECONDS)) / 2;
      pose.turns.chest.multiply(breath.setFromAxisAngle(xAxis, (-1.6 * inhale * Math.PI) / 180));
      teacher?.show(pose, FLOOR);

      if (barRef.current) barRef.current.style.width = `${total ? (state.time / total) * 100 : 0}%`;
      controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      renderer.domElement.removeEventListener("dblclick", frontView);
      observer.disconnect();
      controls.dispose();
      disposeScene(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [template.name]);

  const total = beats.at(-1)?.end ?? 0;
  const step = steps[stepIndex];
  const entries = template.sections.reduce((sum, section) => sum + section.poses.length, 0);
  const rounds = Math.max(1, ...template.sections.map((section) => section.repetitions ?? 1));
  const [firstWord, ...restWords] = template.name.split(" ");
  const finished = !playing && clock.current.time >= total;
  const restart = () => {
    clock.current.time = 0;
    setPlaying(true);
  };
  const seek = (event: React.MouseEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    clock.current.time = THREE.MathUtils.clamp((event.clientX - left) / width, 0, 1) * total;
  };

  return (
    <Modal title={template.name} onClose={onClose} wide>
      <div className="flow-preview">
        <div className="flow-stage" ref={stageRef}>
          <div className="flow-backdrop" aria-hidden="true"><span className="flow-sun" /><span className="flow-floor" /></div>
          {step ? (
            <div className="flow-caption" key={stepIndex}>
              <div className="flow-caption-top">
                <span>{step.number} of {entries}</span>
                {step.side && <span className={`flow-side ${step.side}`}>{step.side === "right" ? "Right side" : "Left side"}</span>}
                {step.rounds > 1 && <span>Round {step.round} of {step.rounds}</span>}
              </div>
              <h3 className={step.name.length > 24 ? "long" : undefined}>
                {step.name}
                {step.reps > 1 && <span className="flow-reps">{step.rep} of {step.reps}</span>}
              </h3>
              {step.sanskrit && <p className="flow-sanskrit">{step.sanskrit}</p>}
              {step.cue && <p className="flow-cue">{step.cue}</p>}
            </div>
          ) : (
            <div className="flow-caption flow-title" key="title">
              <h3>{firstWord} <em>{restWords.join(" ").toLowerCase()}</em></h3>
              <p className="flow-cue">
                {entries} {entries === 1 ? "pose" : "poses"}{rounds > 1 ? `, ${rounds} rounds` : ""} · {template.minutes} min
              </p>
            </div>
          )}
          <div className="flow-legend" aria-hidden="true">
            <span><i className="right" />Right</span>
            <span><i className="left" />Left</span>
          </div>
          {status === "loading" && <div className="flow-status"><Spinner small />Getting ready…</div>}
          {status === "failed" && <div className="flow-status">The teacher didn't load. Check your connection and try again.</div>}
          <span className="flow-hint">Drag to look around · double-click to reset</span>
        </div>
        <div className="flow-progress" onClick={seek} role="presentation"><span ref={barRef} /></div>
        <div className="flow-controls">
          <button className="icon-btn" onClick={restart} aria-label="Start over"><Icon name="restart" /></button>
          <button
            className="btn btn-primary flow-play"
            onClick={() => (finished ? restart() : setPlaying(!playing))}
            aria-label={playing ? "Pause" : "Play"}
          >
            <Icon name={playing ? "pause" : "play"} size={18} filled />
          </button>
          <span className="muted flow-count">{Math.max(stepIndex, 0) + 1} of {steps.length}</span>
          <Segmented<Speed>
            value={speed}
            options={[{ value: "quick", label: "Quick look" }, { value: "real", label: "Real time" }]}
            onChange={setSpeed}
          />
        </div>
      </div>
    </Modal>
  );
}

function flowSteps(template: SequenceTemplate, posesById: Map<string, Pose>): Step[] {
  const steps: Step[] = [];
  let number = 0;
  for (const section of template.sections) {
    const rounds = section.repetitions ?? 1;
    const count = section.poses.reduce((sum, entry) => sum + timesThrough(entry), 0);
    const share = section.sectionDuration ? section.sectionDuration / count : section.seconds / (rounds * count || 1);
    const first = number;
    for (let round = 1; round <= rounds; round++) {
      number = first;
      for (const entry of section.poses) {
        number += 1;
        const pose = posesById.get(entry.poseId);
        const reps = entry.repetitions ?? 1;
        // A pose that's the same on both sides keeps to its own: flipping only turns its photo
        const own = BODY_POSES[entry.poseId]?.side;
        for (const side of roundSides(entry, round, !!section.switchSides && rounds > 1, isOneSided(entry.poseId, pose)) ?? [undefined]) {
          for (let rep = 1; rep <= reps; rep++) {
            steps.push({
              poseId: entry.poseId,
              mirrored: !!side && side !== own,
              name: displayName(entry, pose),
              sanskrit: displaySanskrit(entry, pose),
              cue: firstCue(entry, pose, side),
              side,
              number,
              round,
              rounds,
              rep,
              reps,
              seconds: entry.duration ?? share,
            });
          }
        }
      }
    }
  }
  return steps;
}

/** The entry's own first cue, or the pose's, for the side, as plain text */
function firstCue(entry: PoseEntry, pose?: Pose, side?: Side) {
  const cue = entryCues(entry, pose, side)[0] ?? "";
  return cuePieces(cue).map((piece) => piece.text).join("").trim();
}

function flowBeats(steps: Step[], speed: Speed): Beat[] {
  const beats: Beat[] = [];
  // The first pose waits under the title
  let time = TITLE_SECONDS;
  steps.forEach((step, index) => {
    const to = bodyPose(step.poseId, step.mirrored);
    const flow = flowPoses(step.poseId, step.mirrored);
    const before = steps[index - 1];
    const between = BODY_POSES[step.poseId]?.between;
    const move = index === 0 ? 0 : speed === "quick" ? 1.8 : 2.5;
    let hold = speed === "quick" ? 1.8 : Math.max(step.seconds - move, 1);
    // A moving pose goes through its positions whole times: once for a quick look
    if (flow.length) {
      const cycle = (flow.length + 1) * FLOW_SECONDS[speed];
      hold = speed === "quick" ? cycle : Math.max(1, Math.round(hold / cycle)) * cycle;
    }
    beats.push({
      from: beats[index - 1]?.to ?? to,
      via: before?.poseId === step.poseId && before.mirrored !== step.mirrored && between ? bodyPose(between) : undefined,
      to,
      flow,
      breath: FLOW_SECONDS[speed],
      start: time,
      move,
      end: time + move + hold,
    });
    time += move + hold;
  });
  return beats;
}

function beatAt(beats: Beat[], time: number) {
  const index = beats.findIndex((beat) => time < beat.end);
  return index === -1 ? beats.length - 1 : index;
}

/** Where she is a given time into a beat */
function poseAt(beat: Beat, time: number, out: BodyPose) {
  if (beat.flow.length && time >= beat.move) {
    const positions = [beat.to, ...beat.flow, beat.to];
    const along = (time - beat.move) / beat.breath;
    const at = Math.floor(along) % (positions.length - 1);
    blend(positions[at], positions[at + 1], ease(along - Math.floor(along)), out);
    return out;
  }
  const progress = beat.move ? THREE.MathUtils.clamp(time / beat.move, 0, 1) : 1;
  if (!beat.via) blend(beat.from, beat.to, ease(progress), out);
  else if (progress < 0.5) blend(beat.from, beat.via, ease(progress * 2), out);
  else blend(beat.via, beat.to, ease(progress * 2 - 1), out);
  return out;
}

const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
