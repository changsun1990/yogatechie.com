// Reads pose names and cues aloud with the same natural voice as the iPhone app (recordings made by the
// synthesizeSpeech Cloud Function), falling back to the browser's own voice when a recording isn't ready
import { recordingURLs } from "../data/api";

/** The most phrases the function accepts in one call */
const BATCH_SIZE = 20;

/** How a name or cue is said aloud: "Warrior II" as "Warrior two" rather than the letters */
export function spoken(text: string): string {
  const numbers: Record<string, string> = { I: "one", II: "two", III: "three", IV: "four" };
  return text.replace(/\b([A-Z][\w'’]*) (IV|III|II|I)\b(?![\w'’])/g, (_, word: string, numeral: string) => `${word} ${numbers[numeral]}`);
}

export class PhraseSpeaker {
  private urls = new Map<string, string | null>();
  private pending = new Map<string, Promise<void>>();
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

  /** Says each phrase in turn, stopping whatever was being said */
  async speak(phrases: string[]) {
    this.stop();
    const generation = ++this.generation;
    this.prefetch(phrases);
    this.onSpeaking?.(true);
    for (const phrase of phrases) {
      if (generation !== this.generation) return;
      const url = await this.recording(phrase);
      if (generation !== this.generation) return;
      await (url ? this.play(url) : this.sayWithBrowserVoice(phrase)).catch(() => this.sayWithBrowserVoice(phrase));
    }
    if (generation === this.generation) this.onSpeaking?.(false);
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

  private play(url: string) {
    return new Promise<void>((resolve, reject) => {
      const audio = new Audio(url);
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
