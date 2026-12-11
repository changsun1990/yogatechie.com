// Background music for practice: calm tracks that come with the website, songs the user picks from their own
// computer, or Spotify or Apple Music played by their own players inside the page. Music dips while the practice
// voice speaks, except Spotify, whose player doesn't let the page change its volume.

export interface Track {
  id: string;
  /** The piece's exact title, as its license asks to credit it */
  title: string;
  detail: string;
  minutes: number;
}

/** By Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0; credited on credits.html */
export const TRACKS: Track[] = [
  { id: "that-zen-moment", title: "That Zen Moment", detail: "Strings and a tongue drum", minutes: 10 },
  { id: "healing", title: "Healing", detail: "Flute and soft guitar", minutes: 9 },
  { id: "ripples", title: "Ripples", detail: "Solo koto, flowing like water", minutes: 3 },
  { id: "kalimba-relaxation-music", title: "Kalimba Relaxation Music", detail: "Kalimba over warm synths", minutes: 7 },
  { id: "eastminster", title: "Eastminster", detail: "Rain and a string drone", minutes: 7 },
  { id: "meditation-impromptu-02", title: "Meditation Impromptu 02", detail: "Slow solo piano", minutes: 4 },
  { id: "enchanted-journey", title: "Enchanted Journey", detail: "Solo harp", minutes: 4 },
  { id: "river-flute", title: "River Flute", detail: "Flute by a flowing river, for long holds", minutes: 20 },
];

const trackURL = (track: Track) => `${import.meta.env.BASE_URL}music/${track.id}.m4a`;

/** A streaming service's own player, playing inside the page */
export interface StreamingPlayer {
  play(): Promise<void> | void;
  pause(): void;
  next?(): void;
  /** Only Apple Music lets the page set its volume */
  setVolume?(volume: number): void;
  destroy(): void;
}

export type Source =
  | { kind: "track"; id: string }
  | { kind: "files"; names: string[]; index: number }
  | { kind: "spotify"; uri: string; title: string }
  | { kind: "appleMusic"; id: string; title: string };

const SETTINGS_KEY = "practiceMusic";
const DUCKED = 0.3;

function loadSettings(): { track?: string; volume: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
    return { track: TRACKS.some((t) => t.id === saved.track) ? saved.track : undefined, volume: typeof saved.volume === "number" ? saved.volume : 0.6 };
  } catch {
    return { volume: 0.6 };
  }
}

function saveSettings(settings: { track?: string; volume: number }) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not remembered this time
  }
}

export class MusicPlayer {
  private context: AudioContext | null = null;
  /** song → volume → duck (dips under the voice) → fade (pause/stop) → speakers */
  private volumeGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private fadeGain: GainNode | null = null;
  private files: File[] = [];
  private audio: HTMLAudioElement | null = null;
  private audioNode: MediaElementAudioSourceNode | null = null;
  private fileURL: string | null = null;
  private streaming: StreamingPlayer | null = null;
  private ducked = false;
  /** Each new choice gets a number, so a streaming player that finishes loading late can tell it's no longer wanted */
  private generation = 0;
  private listeners = new Set<() => void>();

  source: Source | null = null;
  playing = false;
  volume: number;
  /** A track chosen in an earlier practice, played again when practice starts */
  remembered?: string;
  /** Paused from the music menu, so it stays paused when practice plays again */
  held = false;
  /** Something the music menu should tell the user, like Apple Music needing a subscription */
  message: string | null = null;

  constructor() {
    const settings = loadSettings();
    this.volume = settings.volume;
    this.remembered = settings.track;
  }

  /** Lets the page re-render when the music changes */
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** What the page shows, as one value that changes whenever any of it does */
  snapshot() {
    return `${this.playing}|${JSON.stringify(this.source)}|${this.volume}|${this.message}`;
  }

  private changed() {
    this.listeners.forEach((l) => l());
  }

  private setup() {
    if (this.context) {
      if (this.context.state === "suspended") this.context.resume();
      return this.context;
    }
    const context = new AudioContext();
    this.volumeGain = context.createGain();
    this.duckGain = context.createGain();
    this.fadeGain = context.createGain();
    this.volumeGain.gain.value = this.volume;
    this.volumeGain.connect(this.duckGain).connect(this.fadeGain).connect(context.destination);
    this.context = context;
    return context;
  }

  /** Stops whatever is playing and gets ready for a new choice */
  private switchTo(source: Source) {
    this.clear();
    this.files = [];
    this.held = false;
    this.message = null;
    this.generation++;
    this.source = source;
  }

  /** Plays one of the website's tracks, then carries on through the rest */
  playTrack(id: string) {
    const track = TRACKS.find((t) => t.id === id);
    if (!track) return;
    this.setup();
    this.switchTo({ kind: "track", id });
    this.remembered = id;
    saveSettings({ track: id, volume: this.volume });
    this.playSong(trackURL(track));
  }

  playFiles(files: File[]) {
    if (!files.length) return;
    this.setup();
    this.switchTo({ kind: "files", names: files.map((f) => f.name.replace(/\.[^.]+$/, "")), index: 0 });
    this.files = files;
    this.forget();
    this.playFile(0);
  }

  private playFile(index: number) {
    if (this.source?.kind !== "files") return;
    this.clear();
    this.fileURL = URL.createObjectURL(this.files[index]);
    this.source = { ...this.source, index };
    this.playSong(this.fileURL);
  }

  private playSong(url: string) {
    if (!this.context) return;
    const audio = new Audio(url);
    this.audioNode = this.context.createMediaElementSource(audio);
    this.audioNode.connect(this.volumeGain!);
    audio.onended = () => this.nextSong();
    audio.onerror = () => console.warn("[YogaGeek] Couldn't play music", url);
    this.audio = audio;
    this.fadeTo(1, 0.6);
    audio.play().catch(() => {});
    this.playing = true;
    this.changed();
  }

  /** Chooses Spotify; the practice page then shows Spotify's player, which hands itself over with attachSpotify */
  useSpotify(uri: string, title: string) {
    this.switchTo({ kind: "spotify", uri, title });
    this.forget();
    this.playing = true;
    this.changed();
  }

  /** The Spotify player is ready; it starts if music should be playing */
  attachSpotify(player: StreamingPlayer) {
    if (this.source?.kind !== "spotify") return player.destroy();
    this.streaming = player;
    if (this.playing) player.play();
  }

  /** Plays an Apple Music playlist; load is what fetches the playlist and starts Apple Music's player */
  async useAppleMusic(id: string, title: string, load: () => Promise<StreamingPlayer>) {
    this.switchTo({ kind: "appleMusic", id, title });
    this.forget();
    this.playing = true;
    this.changed();
    const generation = this.generation;
    try {
      const player = await load();
      if (generation !== this.generation) return player.destroy();
      this.streaming = player;
      player.setVolume?.(this.targetVolume());
      if (this.playing) await player.play();
      else player.pause();
    } catch (error) {
      if (generation !== this.generation) return;
      this.playing = false;
      this.message = appleMusicProblem(error);
      this.changed();
    }
  }

  /** The streaming player started or stopped by itself, or from its own buttons */
  streamingChanged(playing: boolean) {
    if (playing === this.playing) return;
    this.playing = playing;
    if (playing) this.message = null;
    this.changed();
  }

  nextSong() {
    const source = this.source;
    if (source?.kind === "files") {
      this.playFile((source.index + 1) % this.files.length);
    } else if (source?.kind === "track") {
      const index = TRACKS.findIndex((t) => t.id === source.id);
      this.playTrack(TRACKS[(index + 1) % TRACKS.length].id);
    } else {
      this.streaming?.next?.();
    }
  }

  /** The music menu's pause and play button */
  toggle() {
    this.held = this.playing;
    if (this.playing) this.pause();
    else this.resume();
  }

  /** Practice played again: music comes back too, unless it was paused from the music menu */
  resumeWithPractice() {
    if (!this.held) this.resume();
  }

  /** Follows practice: music fades out when practice pauses and comes back when it plays */
  pause() {
    if (!this.source || !this.playing) return;
    this.playing = false;
    if (this.streaming) {
      this.streaming.pause();
    } else {
      this.fadeTo(0, 0.8);
      const audio = this.audio;
      if (audio) setTimeout(() => !this.playing && audio.pause(), 850);
    }
    this.changed();
  }

  resume() {
    if (!this.source || this.playing) return;
    this.playing = true;
    this.message = null;
    if (this.source.kind === "spotify" || this.source.kind === "appleMusic") {
      // A player still loading starts by itself once it's ready
      Promise.resolve(this.streaming?.play()).catch((error) => {
        this.playing = false;
        this.message = appleMusicProblem(error);
        this.changed();
      });
    } else {
      this.setup();
      this.audio?.play().catch(() => {});
      this.fadeTo(1, 1);
    }
    this.changed();
  }

  stop() {
    this.clear();
    this.generation++;
    this.source = null;
    this.playing = false;
    this.held = false;
    this.message = null;
    this.forget();
    this.changed();
  }

  setVolume(volume: number) {
    this.volume = volume;
    if (this.context) this.volumeGain?.gain.setTargetAtTime(volume, this.context.currentTime, 0.05);
    this.streaming?.setVolume?.(this.targetVolume());
    saveSettings({ track: this.remembered, volume });
    this.changed();
  }

  /** Quieter while the practice voice is speaking, so words stay clear */
  duck(speaking: boolean) {
    this.ducked = speaking;
    this.streaming?.setVolume?.(this.targetVolume());
    if (!this.context || !this.duckGain) return;
    this.duckGain.gain.setTargetAtTime(speaking ? DUCKED : 1, this.context.currentTime, speaking ? 0.08 : 0.6);
  }

  /** Ends everything for good, when practice closes */
  dispose() {
    this.clear();
    this.generation++;
    this.context?.close();
    this.context = null;
  }

  private targetVolume() {
    return this.volume * (this.ducked ? DUCKED : 1);
  }

  /** Only the website's tracks start again next time; other music has to be chosen again */
  private forget() {
    this.remembered = undefined;
    saveSettings({ volume: this.volume });
  }

  private clear() {
    if (this.audio) {
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
    }
    this.audio = null;
    this.audioNode?.disconnect();
    this.audioNode = null;
    if (this.fileURL) URL.revokeObjectURL(this.fileURL);
    this.fileURL = null;
    this.streaming?.destroy();
    this.streaming = null;
  }

  private fadeTo(level: number, seconds: number) {
    if (!this.context || !this.fadeGain) return;
    const gain = this.fadeGain.gain;
    gain.cancelScheduledValues(this.context.currentTime);
    gain.setValueAtTime(gain.value, this.context.currentTime);
    gain.linearRampToValueAtTime(level, this.context.currentTime + seconds);
  }
}

/** Words for the music menu when Apple Music can't play */
function appleMusicProblem(error: unknown): string {
  const code = (error as { errorCode?: string; name?: string })?.errorCode ?? (error as { name?: string })?.name;
  if (code === "SUBSCRIPTION_ERROR" || code === "STREAM_UPSELL") return "Full songs need an Apple Music subscription.";
  if (code === "CONTENT_RESTRICTED") return "That playlist isn't available on your account.";
  if (code === "AUTHORIZATION_ERROR") return "Apple Music signed you out. Connect again in the Apple Music tab.";
  if (code === "USER_INTERACTION_REQUIRED" || code === "NotAllowedError") return "Press ▶ to start the music.";
  return `Apple Music couldn't play that${code ? ` (Apple Music said: ${code})` : ""}. Try again or choose another playlist.`;
}
