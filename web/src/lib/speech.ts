// Reads pose names and cues aloud with the same natural voice as the iPhone app (recordings made by the
// synthesizeSpeech Cloud Function), falling back to the browser's own voice when a recording isn't ready
import { recordingURLs } from "../data/api";

/** The most phrases the function accepts in one call */
const BATCH_SIZE = 20;
/** A phrase's length until its recording has loaded: about this long for each letter */
const SECONDS_PER_LETTER = 0.07;
/** The longest silence between cues when a pose has time to spare, in seconds */
const LONGEST_GAP = 5;

/** How a name or cue is said aloud: "Warrior II" as "Warrior two" rather than the letters */
export function spoken(text: string): string {
  const numbers: Record<string, string> = { I: "one", II: "two", III: "three", IV: "four" };
  return text.replace(/\b([A-Z][\w'’]*) (IV|III|II|I)\b(?![\w'’])/g, (_, word: string, numeral: string) => `${word} ${numbers[numeral]}`);
}

export class PhraseSpeaker {
  private urls = new Map<string, string | null>();
  private pending = new Map<string, Promise<void>>();
  private lengths = new Map<string, number>();
  /** Two players taking turns, one getting ready while the other talks */
  private players: HTMLAudioElement[] = [];
  private turn = 0;
  private audio: HTMLAudioElement | null = null;
  /** Each call to speak() gets a number, so a newer one stops an older one partway */
  private generation = 0;
  /** Told when speaking starts and stops, so background music can get quieter meanwhile */
  onSpeaking?: (speaking: boolean) => void;

  /** Starts fetching recordings for phrases not fetched yet, in the order given */
  prefetch(phrases: string[]) {
    const needed = [...new Set(phrases)].filter((p) => p && !this.urls.has(p) && !this.pending.has(p));
    for (let start = 0; start < needed.length; start += BATCH_SIZE) {
      const batch = needed.slice(start, start + BATCH_SIZE);
      const request = recordingURLs(batch)
        .then((urls) => batch.forEach((phrase, i) => this.urls.set(phrase, urls[i] ?? null)))
        .catch((error) => {
          console.warn("[YogaGeek] Fetching recordings failed", error);
          batch.forEach((phrase) => this.urls.set(phrase, null));
        })
        .finally(() => batch.forEach((phrase) => this.pending.delete(phrase)));
      batch.forEach((phrase) => this.pending.set(phrase, request));
    }
  }

  /**
   * Says each phrase in turn, stopping whatever was being said, then the cues, in order. Given the seconds there are,
   * it only starts a cue that will finish in time, and with time to spare it leaves room to breathe between them.
   * `onCue` is told each cue's place in the list once it has been said in full
   */
  async speak(phrases: string[], { cues = [], seconds, onCue }: { cues?: string[]; seconds?: number; onCue?: (index: number) => void } = {}) {
    this.stop();
    const generation = ++this.generation;
    const stopped = () => generation !== this.generation;
    const deadline = seconds === undefined ? Infinity : performance.now() / 1000 + seconds - Math.min(1, seconds / 10);
    const left = () => deadline - performance.now() / 1000;
    const all = [...phrases, ...cues];
    this.prefetch(all);
    this.onSpeaking?.(true);

    let gap = 0;
    let anyCue = false;
    let next = all.length ? this.ready(all[0]) : undefined;
    for (let i = 0; i < all.length; i++) {
      const isCue = i >= phrases.length;
      const phrase = await next!;
      if (stopped()) return;
      if (isCue && phrase.seconds > left()) {
        // Later cues build on this one, so they aren't said without it, unless nothing would be said at all
        if (anyCue) break;
        next = all[i + 1] ? this.ready(all[i + 1]) : undefined;
        continue;
      }
      // Once, before the first cue: the time the cues won't need goes between them
      if (isCue && !anyCue && deadline < Infinity) {
        const needed = all.slice(i).reduce((sum, text) => sum + this.length(text), 0);
        gap = Math.min(LONGEST_GAP, Math.max(0, (left() - needed) / (all.length - i)));
      }
      this.onSpeaking?.(true);
      // The one after gets ready meanwhile
      next = all[i + 1] ? this.ready(all[i + 1]) : undefined;
      await (phrase.audio ? this.play(phrase.audio) : this.sayWithBrowserVoice(phrase.text)).catch(() => {
        if (!stopped()) return this.sayWithBrowserVoice(phrase.text);
      });
      if (stopped()) return;
      if (isCue) {
        anyCue = true;
        onCue?.(i - phrases.length);
        if (gap && next) {
          if (gap > 2) this.onSpeaking?.(false);
          await new Promise((resolve) => setTimeout(resolve, gap * 1000));
          if (stopped()) return;
        }
      }
    }
    this.onSpeaking?.(false);
  }

  stop() {
    this.generation++;
    this.onSpeaking?.(false);
    this.audio?.pause();
    this.audio = null;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }

  /** The phrase's recording, waiting a moment while it's being fetched; null means use the browser's voice */
  private async recording(phrase: string): Promise<string | null> {
    const pending = this.pending.get(phrase);
    if (pending) await Promise.race([pending, new Promise((resolve) => setTimeout(resolve, 2500))]);
    return this.urls.get(phrase) ?? null;
  }

  /** A phrase's length in seconds: measured once its recording has loaded, until then guessed from its letters */
  private length(phrase: string) {
    return this.lengths.get(phrase) ?? phrase.length * SECONDS_PER_LETTER;
  }

  /** The phrase loaded into the player that isn't talking, with its length; no player means the browser's voice */
  private async ready(text: string): Promise<{ text: string; audio?: HTMLAudioElement; seconds: number }> {
    const generation = this.generation;
    const url = await this.recording(text);
    if (!url || generation !== this.generation) return { text, seconds: this.length(text) };
    const audio = (this.players[this.turn++ % 2] ??= new Audio());
    const loaded = await new Promise<boolean>((resolve) => {
      const slow = setTimeout(() => resolve(true), 3000);
      const done = (ok: boolean) => { clearTimeout(slow); resolve(ok); };
      audio.onended = audio.onpause = null;
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration)) this.lengths.set(text, audio.duration);
        done(true);
      };
      audio.onerror = () => done(false);
      audio.preload = "auto";
      audio.src = url;
    });
    return { text, audio: loaded ? audio : undefined, seconds: this.length(text) };
  }

  private play(audio: HTMLAudioElement) {
    return new Promise<void>((resolve, reject) => {
      this.audio = audio;
      audio.onended = () => resolve();
      audio.onpause = () => resolve();
      audio.onerror = () => reject(new Error("audio failed"));
      audio.play().catch(reject);
    });
  }

  private sayWithBrowserVoice(phrase: string) {
    return new Promise<void>((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      const utterance = new SpeechSynthesisUtterance(phrase);
      utterance.rate = 0.95;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      speechSynthesis.speak(utterance);
    });
  }
}

let audioContext: AudioContext | null = null;

/** A soft two-note chime, for a new section or the end of practice */
export function chime(finished = false) {
  try {
    audioContext ??= new AudioContext();
    const context = audioContext;
    const notes = finished ? [523.25, 659.25, 783.99] : [659.25, 880];
    notes.forEach((frequency, i) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + i * 0.16;
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 1);
    });
  } catch {
    // Sound is a nicety; practice works without it
  }
}

/** Plays a pose's Sanskrit pronunciation recording, or reads the pronunciation with the browser's voice */
export function playPronunciation(url: string, fallbackText: string) {
  const sayIt = () => {
    if (!("speechSynthesis" in window) || !fallbackText) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(fallbackText));
  };
  if (!url) return sayIt();
  new Audio(url).play().catch(sayIt);
}
