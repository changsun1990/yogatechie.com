// Apple Music during practice, through MusicKit on the Web. Someone connects their Apple Music account once
// (Apple remembers it in this browser) and subscribers hear full songs. Unlike Spotify's player, MusicKit lets
// the page set the volume, so Apple Music gets quieter while the practice voice speaks (except on iPhone and
// iPad, where browsers don't let pages change volume).
import { appleMusicDeveloperToken } from "../data/api";
import type { StreamingPlayer } from "./music";

const SCRIPT = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";

/** The parts of MusicKit used here */
interface MusicKitInstance {
  isAuthorized: boolean;
  isPlaying: boolean;
  volume: number;
  storefrontId?: string;
  authorize(): Promise<string>;
  unauthorize(): Promise<void>;
  setQueue(options: { playlist: string; startPlaying?: boolean }): Promise<unknown>;
  play(): Promise<void>;
  pause(): Promise<void> | void;
  stop(): Promise<void> | void;
  skipToNextItem(): Promise<void>;
  addEventListener(name: string, listener: (event?: unknown) => void): void;
  removeEventListener(name: string, listener: (event?: unknown) => void): void;
  api: { music(path: string, parameters?: Record<string, string | number>): Promise<{ data: unknown }> };
}

declare global {
  interface Window {
    MusicKit?: { configure(config: object): Promise<MusicKitInstance> };
  }
}

export interface AppleMusicPlaylist {
  id: string;
  title: string;
  detail: string;
}

let instance: Promise<MusicKitInstance> | null = null;

function loadScript() {
  if (window.MusicKit) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    document.addEventListener("musickitloaded", () => resolve(), { once: true });
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onerror = () => {
      script.remove();
      reject(new Error("Apple Music didn't load"));
    };
    document.head.appendChild(script);
  });
}

const CONNECTED_KEY = "appleMusicConnected";
const SIGN_OUT_KEY = "appleMusicSignOut";

function stored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not remembered this time
  }
}

/** Whether Apple Music is connected in this browser, so a lost sign-in can be told apart from never connecting */
export const wasConnected = () => stored(CONNECTED_KEY) === "1";
export const rememberConnected = (connected: boolean) => store(CONNECTED_KEY, connected ? "1" : null);

const describe = (error: unknown) => {
  const { errorCode, name, message, description } = (error ?? {}) as Record<string, unknown>;
  return error ? { errorCode, name, message, description } : null;
};

/**
 * Notes in the console why Apple Music signed someone out by itself: what MusicKit last complained about, and
 * whether its saved sign-in was still in this browser when the page loaded. The note is kept across reloads,
 * since a sign-out is often only noticed after one
 */
function watchSignIn(mk: MusicKitInstance) {
  if (wasConnected() && !mk.isAuthorized) {
    let savedSignIn = false;
    try {
      savedSignIn = Object.keys(localStorage).some((key) => key.endsWith(".media-user-token"));
    } catch {
      // Storage isn't readable
    }
    console.warn("[YogaGeek] Apple Music's sign-in was gone when the page loaded", { savedSignIn, earlierSignOut: JSON.parse(stored(SIGN_OUT_KEY) ?? "null") });
  }
  let lastError: unknown = null;
  mk.addEventListener("mediaPlaybackError", (error) => {
    lastError = error;
    console.warn("[YogaGeek] Apple Music playback error", describe(error));
  });
  mk.addEventListener("authorizationStatusDidChange", () => {
    if (mk.isAuthorized || !wasConnected()) return;
    const details = { at: new Date().toISOString(), playing: mk.isPlaying, lastError: describe(lastError) };
    store(SIGN_OUT_KEY, JSON.stringify(details));
    console.warn("[YogaGeek] Apple Music signed out by itself", details);
  });
}

/** Loads MusicKit and sets it up with a developer token from our server, once per visit */
export function musicKit(): Promise<MusicKitInstance> {
  instance ??= (async () => {
    const [token] = await Promise.all([appleMusicDeveloperToken(), loadScript()]);
    const mk = await window.MusicKit!.configure({ developerToken: token, app: { name: "YogaGeek", build: "1.0" } });
    watchSignIn(mk);
    return mk;
  })().catch((error) => {
    instance = null;
    throw error;
  });
  return instance;
}

type PlaylistResource = { id: string; attributes?: { name?: string; curatorName?: string } };

const toPlaylist = (detail: string) => (p: PlaylistResource): AppleMusicPlaylist => ({
  id: p.id,
  title: p.attributes?.name ?? "Playlist",
  detail: p.attributes?.curatorName ?? detail,
});

/** Apple's servers now and then turn a request away for a moment, so each list gets a second try */
const twice = <T>(request: () => Promise<T>) => request().catch(() => request());

/** Apple Music's yoga playlists, for the user's country */
export async function yogaPlaylists(mk: MusicKitInstance): Promise<AppleMusicPlaylist[]> {
  const { data } = await twice(() => mk.api.music(`/v1/catalog/${mk.storefrontId || "us"}/search`, { term: "yoga", types: "playlists", limit: 8 }));
  const found = (data as { results?: { playlists?: { data?: PlaylistResource[] } } })?.results?.playlists?.data ?? [];
  return found.map(toPlaylist("Apple Music"));
}

/** Playlists in the user's own Apple Music library */
export async function libraryPlaylists(mk: MusicKitInstance): Promise<AppleMusicPlaylist[]> {
  const { data } = await twice(() => mk.api.music("/v1/me/library/playlists", { limit: 25 }));
  return ((data as { data?: PlaylistResource[] })?.data ?? []).map(toPlaylist("Your library"));
}

/** Words for the Apple Music tab when Apple doesn't send someone's own playlists */
export function libraryProblem(error: unknown): string {
  const { errorCode, description } = (error ?? {}) as { errorCode?: string; description?: string };
  if (errorCode === "ACCESS_DENIED" || description === "403") {
    return "Apple Music didn't allow access to your playlists. Disconnect below and connect again. If that doesn't help, check that this Apple ID has Apple Music with Sync Library on.";
  }
  if (errorCode === "UNAUTHORIZED_ERROR" || errorCode === "AUTHORIZATION_ERROR" || errorCode === "TOKEN_EXPIRED" || description === "401") {
    return "Apple Music didn't accept your sign-in. Disconnect below and connect again. If that doesn't help, remove apple.com's saved data in your browser's settings, then connect again.";
  }
  return `Your playlists didn't load (Apple Music said: ${errorCode ?? description ?? "unknown error"}).`;
}

/** Runs one of MusicKit's calls whose failure doesn't matter, like pausing while switching music */
function quietly(call: () => unknown) {
  try {
    Promise.resolve(call()).catch(() => {});
  } catch {
    // Nothing to undo
  }
}

/** Sets MusicKit's volume, which only takes 0 to 1 and can't be set until a song has loaded */
function setMusicKitVolume(mk: MusicKitInstance, volume: number) {
  try {
    mk.volume = Math.min(1, Math.max(0, volume));
    return true;
  } catch {
    return false;
  }
}

/** Gets a playlist ready in Apple Music's player; the music player starts it */
export async function appleMusicPlayer(playlistId: string, onPlaying: (playing: boolean) => void): Promise<StreamingPlayer> {
  const mk = await musicKit();
  let wanted: number | null = null;
  const onChange = () => {
    // A volume set before the song loaded may not have taken, so it's set again once music plays
    if (mk.isPlaying && wanted !== null) setMusicKitVolume(mk, wanted);
    onPlaying(mk.isPlaying);
  };
  await twice(() => mk.setQueue({ playlist: playlistId, startPlaying: false }));
  mk.addEventListener("playbackStateDidChange", onChange);
  let fade = 0;
  let destroyed = false;
  return {
    play: () => mk.play(),
    pause: () => quietly(() => mk.pause()),
    next: () => quietly(() => mk.skipToNextItem()),
    // Glides to the new volume over a quarter second, so dipping under the voice isn't abrupt
    setVolume: (target) => {
      cancelAnimationFrame(fade);
      wanted = target;
      const from = Number.isFinite(mk.volume) ? mk.volume : target;
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 250);
        if (setMusicKitVolume(mk, from + (target - from) * t) && t < 1) fade = requestAnimationFrame(step);
      };
      fade = requestAnimationFrame(step);
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(fade);
      mk.removeEventListener("playbackStateDidChange", onChange);
      quietly(() => mk.stop());
    },
  };
}
