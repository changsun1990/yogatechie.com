// Spotify during practice, through Spotify's embeddable player and its iFrame API. The page can play and pause
// the player, but Spotify gives it no way to change the volume. People signed in to Spotify in this browser hear
// full songs; everyone else hears previews.
import type { StreamingPlayer } from "./music";

const SCRIPT = "https://open.spotify.com/embed/iframe-api/v1";

export interface SpotifyPlaylist {
  uri: string;
  title: string;
  detail: string;
}

/** Spotify's own playlists that suit practice; checked against Spotify's oEmbed endpoint */
export const SPOTIFY_PLAYLISTS: SpotifyPlaylist[] = [
  { uri: "spotify:playlist:37i9dQZF1DX9uKNf5jGX6m", title: "Yoga & Meditation", detail: "Spotify's playlist for yoga" },
  { uri: "spotify:playlist:37i9dQZF1DWZqd5JICZI0u", title: "Peaceful Meditation", detail: "Calm ambient pieces" },
  { uri: "spotify:playlist:37i9dQZF1DX4sWSpwq3LiO", title: "Peaceful Piano", detail: "Soft solo piano" },
  { uri: "spotify:playlist:37i9dQZF1DX3Ogo9pFvBkY", title: "Ambient Relaxation", detail: "Slow, spacious sounds" },
];

/** "https://open.spotify.com/playlist/ID?si=…", an album or track link, or a spotify: URI → "spotify:playlist:ID" */
export function spotifyURI(link: string): string | null {
  const text = link.trim();
  const uri = text.match(/^spotify:(playlist|album|track|artist):([A-Za-z0-9]{10,})$/);
  if (uri) return `spotify:${uri[1]}:${uri[2]}`;
  try {
    const url = new URL(text);
    if (url.hostname !== "open.spotify.com") return null;
    const match = url.pathname.match(/^\/(?:intl-[\w-]+\/)?(playlist|album|track|artist)\/([A-Za-z0-9]{10,})/);
    return match ? `spotify:${match[1]}:${match[2]}` : null;
  } catch {
    return null;
  }
}

interface EmbedController {
  resume(): void;
  pause(): void;
  destroy(): void;
  addListener(event: "ready", listener: () => void): void;
  addListener(event: "playback_update", listener: (event: { data: { isPaused: boolean; duration: number } }) => void): void;
}

interface IFrameAPI {
  createController(element: HTMLElement, options: { uri: string; width?: string; height?: number }, callback: (controller: EmbedController) => void): void;
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: IFrameAPI) => void;
  }
}

let api: Promise<IFrameAPI> | null = null;

function loadAPI() {
  api ??= new Promise<IFrameAPI>((resolve, reject) => {
    window.onSpotifyIframeApiReady = resolve;
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onerror = () => {
      api = null;
      script.remove();
      reject(new Error("Spotify's player didn't load"));
    };
    document.body.appendChild(script);
  });
  return api;
}

/** What Spotify's player reports while it plays: duration is the current song's length in milliseconds */
export interface SpotifyUpdate {
  playing: boolean;
  duration: number;
}

/** Previews (for listeners not signed in to Spotify) run about 20 to 30 seconds; full songs run longer */
export const isFullSong = (duration: number) => duration > 31_000;

/**
 * Turns element into Spotify's player for uri, resolving once it's ready to play. Spotify replaces the element
 * with its iframe, so it should be one React doesn't manage
 */
export async function spotifyPlayer(element: HTMLElement, uri: string, onUpdate: (update: SpotifyUpdate) => void): Promise<StreamingPlayer> {
  const IFrameAPI = await loadAPI();
  // The page may have moved on while Spotify's script loaded
  if (!element.isConnected) throw new Error("No longer needed");
  return new Promise((resolve) => {
    IFrameAPI.createController(element, { uri, width: "100%", height: 80 }, (controller) => {
      let destroyed = false;
      controller.addListener("playback_update", (event) => onUpdate({ playing: !event.data.isPaused, duration: event.data.duration }));
      // Calls after destroy() are ignored: the player may be reloading while practice pauses or plays
      controller.addListener("ready", () => resolve({
        play: () => { if (!destroyed) controller.resume(); },
        pause: () => { if (!destroyed) controller.pause(); },
        destroy: () => {
          if (destroyed) return;
          destroyed = true;
          controller.destroy();
        },
      }));
    });
  });
}
