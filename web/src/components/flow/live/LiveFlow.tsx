import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Icon } from "../../Icon";
import { Spinner } from "../../ui";
import type { Pose } from "../../../lib/models";
import { TRACKS } from "../../../lib/music";
import { Figure } from "./figure";
import { planFlow, type FlowSource, type Library, type Part } from "./flow";
import { BALLS, Stage, balls } from "./look";
import { Moves } from "./moves";
import { Props } from "./props";
import { Sound, type Line } from "./sound";
import type { Answer, Ask } from "./worker";

const GAP = 0.3;
const AFTER = 0.55;
/** A little quiet after each cue */
const BETWEEN = 0.35;
const BASE = import.meta.env.BASE_URL;

/** Seconds of near silence before some tracks begin */
const MUSIC_STARTS: Record<string, number> = { healing: 7.6, "kalimba-relaxation-music": 1.6 };
const TEMPLATE_MUSIC: Record<string, string> = {
  "sunrise-standing-stretch": "healing", "rise-and-shine": "kalimba-relaxation-music", "gentle-morning-flow": "enchanted-journey",
  "wake-up-flow": "that-zen-moment", "morning-ritual": "river-flute",
};
/** Each sequence keeps its own music */
function musicFor(id: string) {
  let sum = 0;
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  return TRACKS.find((track) => track.id === TEMPLATE_MUSIC[id]) ?? TRACKS[sum % TRACKS.length];
}

let library: Promise<Library> | undefined;
const loadLibrary = () => (library ??= fetch(`${BASE}flow/live/poses.json`).then((response) => {
  if (!response.ok) throw new Error(`poses.json: ${response.status}`);
  return response.json() as Promise<Library>;
}).catch((error) => {
  library = undefined;
  throw error;
}));

interface Timed extends Part {
  start: number;
  /** Seconds she moves for before the hold */
  move: number;
  end: number;
}

/** The 3D teacher going through any sequence whose poses she knows, drawn as it plays */
export default function LiveFlow({ source, posesById }: { source: FlowSource; posesById: Map<string, Pose> }) {
  // As it stood when opened
  const [flowSource] = useState(source);
  const music = musicFor(flowSource.id);
  const stageRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const player = useRef<{ sound: Sound; parts: Timed[]; lines: Line[]; total: number } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [playing, setPlaying] = useState(false);
  const [parts, setParts] = useState<Timed[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const host = stageRef.current;
    if (!host) return;
    // See-through, over the backdrop and sun drawn behind it
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.className = "flow-canvas";
    renderer.domElement.setAttribute("aria-label", `A teacher going through ${flowSource.name}`);
    host.append(renderer.domElement);

    const scene = new THREE.Scene();
    const stage = new Stage(scene);
    // The videos' view
    const camera = new THREE.PerspectiveCamera(20.9, 1, 0.5, 40);
    camera.layers.enable(1);
    const props = new Props();
    scene.add(props.object);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1, 0);
    camera.position.set(-3.3, 1.98, 5.715);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.minDistance = 3.5;
    controls.maxDistance = 11;
    controls.minPolarAngle = 0.2 * Math.PI;
    controls.maxPolarAngle = 0.5 * Math.PI;
    controls.update();
    controls.saveState();
    const frontView = () => controls.reset();
    renderer.domElement.addEventListener("dblclick", frontView);
    const resize = () => {
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Wide, she stands right of the words; tall, below them
      const wide = camera.aspect > 1.2;
      camera.fov = wide ? 20.9 : Math.max(24, 24 / Math.min(1, camera.aspect * 1.15));
      if (wide) camera.setViewOffset(width, height, -0.13 * width, 0, width, height);
      else camera.setViewOffset(width, height, 0, -0.1 * height, width, height);
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const sound = new Sound(`${BASE}music/${music.id}.m4a`, MUSIC_STARTS[music.id] ?? 0);
    let figure: Figure | undefined;
    let moves: Moves | undefined;
    let cancelled = false;
    let frame = 0;
    let shown = -1;
    let drawn = -1;
    const place = new THREE.Vector3();

    const draw = () => {
      frame = requestAnimationFrame(draw);
      const flow = player.current;
      if (!flow || !figure || !moves) return;
      if (sound.running && sound.time >= flow.total) {
        sound.stop();
        sound.seek(flow.total);
        setPlaying(false);
      }
      const time = Math.min(Math.max(sound.time, 0), flow.total);
      const at = Math.max(0, flow.parts.findLastIndex((part) => time >= part.start));
      if (at !== shown) {
        shown = at;
        setIndex(at);
      }
      const turned = controls.update();
      if (time !== drawn) {
        drawn = time;
        const part = flow.parts[at];
        const into = time - part.start;
        // Props go in the first part of a move away from them, and come up in the last part of a move to them
        const before = flow.parts[at - 1]?.props;
        const going = into / Math.max(part.move, 0.01);
        if (sameProps(before, part.props)) props.show(part.props, 1);
        else if (going < 0.3) props.show(before, ease(1 - going / 0.3));
        else props.show(part.props, ease((going - 0.45) / 0.35));
        if (into < part.move) moves.move(at, into / part.move);
        else {
          // One slow breath in each pose, starting and ending still
          const along = (1 - Math.cos(2 * Math.PI * Math.min(1, (into - part.move) / (part.end - part.start - part.move)))) / 2;
          moves.hold(at, (1 - Math.cos((2 * Math.PI * along) / 3)) / 1.5);
        }
        figure.show(moves.turns, moves.shift);
        placeBalls(figure, place);
        if (barRef.current) barRef.current.style.width = `${(time / flow.total) * 100}%`;
      } else if (!turned && !resized) return;
      resized = false;
      stage.render(renderer, camera);
    };
    let resized = true;
    const redraw = new ResizeObserver(() => (resized = true));
    redraw.observe(host);

    const workers: Worker[] = [];
    /** Her moves, worked out by a few workers while the voice loads */
    const workOut = (loaded: Figure, plan: Part[]) => new Promise<Moves>((resolve, reject) => {
      const recorded = new Moves(loaded.names.length);
      const paths = plan.map(({ path }) => path);
      const count = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2, paths.length));
      let left = paths.length;
      for (let i = 0; i < count; i++) {
        const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
        workers.push(worker);
        worker.onerror = (event) => reject(new Error(event.message));
        worker.onmessage = ({ data }: MessageEvent<Answer>) => {
          recorded.add(data);
          left -= 1;
          if (left) return;
          for (const each of workers) each.terminate();
          resolve(recorded);
        };
        worker.postMessage({ names: loaded.names, parents: loaded.parents, heads: loaded.heads, tails: loaded.tails, paths, worker: i, workers: count } satisfies Ask);
      }
    });
    const start = async () => {
      const [loaded, known] = await Promise.all([Figure.load(`${BASE}flow/live/figure.bin`), loadLibrary()]);
      if (cancelled) return;
      const plan = planFlow(flowSource, posesById, known);
      if (!plan.length) throw new Error("No poses to show");
      const [recorded] = await Promise.all([workOut(loaded, plan), sound.fetch(plan.flatMap((part) => [...part.say, ...(part.tips ?? [])]))]);
      if (cancelled) return;
      figure = loaded;
      moves = recorded;
      // Her shape is measured with z up
      figure.object.rotation.x = -Math.PI / 2;
      scene.add(figure.object);
      const timed = timeline(plan, recorded, sound);
      player.current = { sound, ...timed };
      setParts(timed.parts);
      setStatus("ready");
      setPlaying(true);
    };
    start()
      .catch((error) => {
        console.error("[LiveFlow]", error);
        if (!cancelled) setStatus("failed");
      });
    frame = requestAnimationFrame(draw);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      for (const worker of workers) worker.terminate();
      player.current = null;
      sound.close();
      observer.disconnect();
      redraw.disconnect();
      renderer.domElement.removeEventListener("dblclick", frontView);
      controls.dispose();
      stage.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [flowSource, posesById, music]);

  useEffect(() => {
    const flow = player.current;
    if (!flow) return;
    if (playing) void flow.sound.play(flow.sound.time >= flow.total ? 0 : flow.sound.time, flow.lines, flow.total);
    else flow.sound.stop();
  }, [playing]);

  const jump = (to: number) => {
    const flow = player.current;
    if (!flow) return;
    if (playing) void flow.sound.play(to, flow.lines, flow.total);
    else flow.sound.seek(to);
  };
  const seek = (event: React.MouseEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    jump(Math.min(1, Math.max(0, (event.clientX - left) / width)) * (player.current?.total ?? 0));
  };

  const part = parts[index];
  const total = parts[0]?.cue;
  const [firstWord, ...restWords] = (part && !part.number ? part.name : flowSource.name).split(" ");
  return (
    <div className="flow-preview">
      <div className="flow-stage" ref={stageRef}>
        <div className="flow-backdrop" aria-hidden="true"><span className="flow-sun" /><span className="flow-floor" /></div>
        {part?.number ? (
          <div className="flow-caption" key={index}>
            <div className="flow-caption-top">
              <span>{part.number} of {total?.split(" ")[0]}</span>
              {part.side && <span className={`flow-side ${part.side}`}>{part.side === "right" ? "Right side" : "Left side"}</span>}
              {part.rounds !== undefined && part.rounds > 1 && <span>Round {part.round} of {part.rounds}</span>}
            </div>
            <h3 className={part.name.length > 24 ? "long" : undefined}>{part.name}</h3>
            {part.sanskrit && <p className="flow-sanskrit">{part.sanskrit}</p>}
            {part.cue && <p className="flow-cue">{part.cue}</p>}
          </div>
        ) : (
          <div className="flow-caption flow-title" key={index}>
            <h3>{firstWord} <em>{restWords.join(" ").toLowerCase()}</em></h3>
            {part?.cue && <p className="flow-cue">{part.cue}</p>}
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
        <button className="icon-btn" onClick={() => { jump(0); setPlaying(true); }} aria-label="Start over"><Icon name="restart" /></button>
        <button className="btn btn-primary flow-play" disabled={status !== "ready"} onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"}>
          <Icon name={playing ? "pause" : "play"} size={18} filled />
        </button>
        <span className="muted flow-count">Music: “{music.title}” by Kevin MacLeod (incompetech.com), CC BY 4.0, shortened</span>
      </div>
    </div>
  );
}

const ease = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1);
const sameProps = (a: Part["props"], b: Part["props"]) => JSON.stringify(a) === JSON.stringify(b);

/** When each part starts, and when each line is said: she holds a pose until the voice is done */
function timeline(plan: Part[], moves: Moves, sound: Sound) {
  const parts: Timed[] = [];
  const lines: Line[] = [];
  let start = 0;
  plan.forEach((part, i) => {
    const move = moves.seconds(i);
    let at = i === 0 ? 0.5 : 0.1;
    const line = (text: string) => {
      lines.push({ text, at: start + at });
      at += sound.seconds(text) + GAP;
    };
    part.say.forEach(line);
    // The cue comes as she settles into the pose
    if (part.tips?.length) at = Math.max(at, move * 0.8);
    for (const tip of part.tips ?? []) {
      line(tip);
      at += BETWEEN;
    }
    const spoken = part.say.length ? at - GAP + AFTER + (i === plan.length - 1 ? 1.2 : 0) : 0;
    const end = start + Math.max(move + part.hold, spoken);
    parts.push({ ...part, start, move, end });
    start = end;
  });
  return { parts, lines, total: start };
}

/** From one joint to another, how many balls stand in for her there, and how wide they are at each end */
const LIMBS: [string, string, number, number, number][] = [
  ["root", "spine01", 6, 0.13, 0.13],
  ["neck01", "head", 2, 0.06, 0.09],
  ...["L", "R"].flatMap((side): [string, string, number, number, number][] => [
    [`upperleg01.${side}`, `lowerleg01.${side}`, 4, 0.085, 0.06],
    [`lowerleg01.${side}`, `foot.${side}`, 5, 0.055, 0.042],
    [`upperarm01.${side}`, `lowerarm01.${side}`, 3, 0.045, 0.036],
    [`lowerarm01.${side}`, `wrist.${side}`, 3, 0.034, 0.026],
  ]),
];

function placeBalls(figure: Figure, place: THREE.Vector3) {
  let next = 0;
  for (const [from, to, count, wide, narrow] of LIMBS) {
    const a = figure.names.indexOf(from) * 3, b = figure.names.indexOf(to) * 3;
    for (let i = 0; i < count && next < BALLS; i++) {
      const t = (i + 0.5) / count;
      place.set(0, 0, 0);
      for (let k = 0; k < 3; k++) place.setComponent(k, figure.joints[a + k] + (figure.joints[b + k] - figure.joints[a + k]) * t);
      // Her z is the scene's y
      balls[next++].set(place.x, place.z, -place.y, wide + (narrow - wide) * t);
    }
  }
}
