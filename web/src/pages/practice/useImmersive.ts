// The immersive view: the pose's photo fills the screen, and the buttons fade away while practice plays until the
// mouse moves, a key is pressed or the screen is tapped
import { useCallback, useEffect, useState } from "react";

/** How long the buttons stay after the last movement, in milliseconds */
const FADE_AFTER = 3000;

export function useImmersive(playing: boolean) {
  const [immersive, setImmersive] = useState(false);
  const [idle, setIdle] = useState(false);

  const enter = useCallback(() => {
    setImmersive(true);
    // Some browsers, like Safari on iPhone, can't; the photo then fills the window instead
    document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  const leave = useCallback(() => {
    setImmersive(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);

  // Escape leaves the browser's full screen by itself, and so does closing practice
  useEffect(() => {
    if (!immersive) return;
    const onChange = () => !document.fullscreenElement && setImmersive(false);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [immersive]);
  useEffect(() => () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);

  useEffect(() => {
    setIdle(false);
    if (!immersive || !playing) return;
    let timer = 0;
    const active = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), FADE_AFTER);
    };
    // A finger brings the buttons back once it's lifted, so the same tap can't press one it couldn't see
    const onMove = (event: PointerEvent) => event.pointerType === "mouse" && (event.movementX || event.movementY) && active();
    active();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("click", active);
    window.addEventListener("keydown", active);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("click", active);
      window.removeEventListener("keydown", active);
    };
  }, [immersive, playing]);

  return { immersive, idle, enter, leave };
}
