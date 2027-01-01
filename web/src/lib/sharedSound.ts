// iPhone's Safari only lets a page play sound it started from a tap, and the 3D demo starts once it has loaded, seconds
// after "Watch the flow" was tapped. So the first tap on the page starts a few players and the sound clock, silently,
// and the demo plays through those (components/flow/live/sound.ts)

/** A moment of silence, to start a player with */
const SILENCE = "data:audio/wav;base64,UklGRogAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YWQAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";

export interface SharedSound {
  context: AudioContext;
  /** The few players that take turns saying the demo's lines, as a page can only have so many */
  voices: HTMLAudioElement[];
  music: HTMLAudioElement;
  /** The music going into the sound clock, which a player can only be connected to once */
  musicSource: MediaElementAudioSourceNode;
}

let shared: SharedSound | null = null;

export function sharedSound(): SharedSound {
  if (!shared) {
    const context = new AudioContext();
    const music = new Audio();
    shared = { context, voices: Array.from({ length: 3 }, () => new Audio()), music, musicSource: context.createMediaElementSource(music) };
  }
  return shared;
}

/** Starts the players on the first tap or click, so the demo can play them later without one */
export function unlockSoundOnFirstTap() {
  const events = ["touchend", "click"] as const;
  let unlocking = false;
  const unlock = () => {
    if (unlocking) return;
    unlocking = true;
    const { context, voices, music } = sharedSound();
    void context.resume();
    const players = [...voices, music];
    for (const player of players) player.src = SILENCE;
    Promise.all(players.map((player) => player.play().then(() => player.pause())))
      .then(() => events.forEach((type) => document.removeEventListener(type, unlock, true)))
      // Tried again on the next tap
      .catch(() => (unlocking = false));
  };
  events.forEach((type) => document.addEventListener(type, unlock, true));
}
