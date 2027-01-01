import { recordingURLs } from "../../../data/api";
import { sharedSound } from "../../../lib/sharedSound";

// The practice voice over soft music, both following one clock. The voice's recordings come from the same
// function as in Practice, for visitors too; their host lets a page play them but not read them, so they play as they
// are. The players are the page's shared ones, which its first tap started, as iPhone's Safari needs
// (lib/sharedSound.ts)

/** A line's length when its recording can't be had: about this long for each letter */
const SECONDS_PER_LETTER = 0.065;

/** The music's loudness between lines, for the voice's recordings as they come */
const MUSIC_LEVEL = 0.42;

export interface Line {
  text: string;
  at: number;
}

export class Sound {
  private shared = sharedSound();
  private context = this.shared.context;
  /** Each line's recording: where it is, and its length in seconds */
  private lines = new Map<string, { url: string; seconds: number }>();
  /** The few players that take turns saying the lines */
  private voices = this.shared.voices;
  private music = this.shared.music;
  private musicGain: GainNode;
  /** Lines still to start, and those talking */
  private waiting: number[] = [];
  /** The clock's time at 0 seconds into the flow */
  private zero = 0;
  private at = 0;
  running = false;
  private closed = false;
  /** Counts plays and stops, so one that had to wait for the sound to start can tell it's out of date */
  private turn = 0;

  constructor(musicURL: string, private musicStart: number) {
    this.music.src = musicURL;
    this.music.preload = "auto";
    this.musicGain = this.context.createGain();
    this.musicGain.gain.value = 0;
    this.shared.musicSource.connect(this.musicGain).connect(this.context.destination);
  }

  /** Gets each line's recording ready. Any that can't be had are left silent */
  async fetch(texts: string[]) {
    const needed = [...new Set(texts)];
    // The most lines the function takes in one call
    const batches = Array.from({ length: Math.ceil(needed.length / 20) }, (_, i) => needed.slice(i * 20, i * 20 + 20));
    const urls = (await Promise.all(batches.map((batch) => recordingURLs(batch).catch((error) => {
      console.warn("[LiveFlow] Fetching recordings failed", error);
      return batch.map(() => null) as (string | null)[];
    })))).flat();
    // A few at a time: only their lengths are needed now, and the browser keeps what it has fetched
    const waiting = needed.flatMap((text, i) => (urls[i] ? [{ text, url: urls[i] }] : []));
    const measure = async () => {
      const audio = new Audio();
      audio.preload = "metadata";
      for (let next = waiting.shift(); next && !this.closed; next = waiting.shift()) {
        const { text, url } = next;
        const seconds = await new Promise<number>((resolve) => {
          const slow = setTimeout(() => resolve(text.length * SECONDS_PER_LETTER), 4000);
          const done = (length: number) => {
            clearTimeout(slow);
            resolve(length);
          };
          audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : text.length * SECONDS_PER_LETTER);
          audio.onerror = () => done(-1);
          audio.src = url;
        });
        if (seconds >= 0) this.lines.set(text, { url, seconds });
      }
      release(audio);
    };
    await Promise.all(Array.from({ length: 6 }, measure));
  }

  seconds(text: string) {
    return this.lines.get(text)?.seconds ?? text.length * SECONDS_PER_LETTER;
  }

  get time() {
    return this.running ? this.context.currentTime - this.zero : this.at;
  }

  async play(from: number, lines: Line[], total: number) {
    this.stop();
    const turn = this.turn;
    this.at = from;
    await this.context.resume();
    if (turn !== this.turn) return;
    const now = this.context.currentTime + 0.03;
    this.zero = now - from;
    this.running = true;
    const said = lines.filter(({ text, at }) => this.lines.has(text) && at + this.seconds(text) > from);
    said.forEach(({ text, at }, i) => {
      const { url } = this.lines.get(text)!;
      const audio = this.voices[i % this.voices.length];
      const wait = Math.max(0, at - from) * 1000;
      // A player gets its next line ready as soon as it's done with the one before
      const before = said[i - this.voices.length];
      const free = before ? (before.at + this.seconds(before.text) + 0.1 - from) * 1000 : 0;
      const ready = () => (audio.src = url);
      if (before) this.waiting.push(window.setTimeout(ready, Math.min(free, wait)));
      else ready();
      this.waiting.push(window.setTimeout(() => {
        if (from > at) audio.currentTime = from - at;
        audio.play().catch((error) => console.warn("[LiveFlow] A line didn't play", error));
      }, wait));
    });
    // Quieter while she talks, in at the start and out at the end
    const gain = this.musicGain.gain;
    const level = (t: number) => {
      const talking = lines.some((line) => t > line.at - 0.25 && t < line.at + this.seconds(line.text) + 0.3);
      return MUSIC_LEVEL * (talking ? 0.5 : 1) * Math.min(1, Math.max(0, t) / 1.5) * Math.min(1, Math.max(0, total - t) / 3) ** 1.5;
    };
    gain.cancelScheduledValues(0);
    gain.setValueAtTime(0, now);
    for (let t = from + 0.2; t <= total; t += 0.2) gain.linearRampToValueAtTime(level(t), this.zero + t);
    this.music.currentTime = this.musicStart + from;
    this.music.play().catch((error) => console.warn("[LiveFlow] The music didn't play", error));
  }

  stop() {
    this.turn++;
    if (this.running) this.at = this.time;
    this.running = false;
    for (const timer of this.waiting) clearTimeout(timer);
    this.waiting = [];
    for (const audio of this.voices) audio.pause();
    this.music.pause();
  }

  /** Moves the clock while it's stopped */
  seek(to: number) {
    this.at = to;
  }

  close() {
    this.closed = true;
    this.stop();
    this.voices.forEach(release);
    this.music.removeAttribute("src");
    // The players and the clock stay, for the next time
    this.shared.musicSource.disconnect(this.musicGain);
    this.musicGain.disconnect();
  }
}

/** Lets go of a player's recording */
function release(audio: HTMLAudioElement) {
  audio.onloadedmetadata = audio.onerror = null;
  audio.removeAttribute("src");
  audio.load();
}
