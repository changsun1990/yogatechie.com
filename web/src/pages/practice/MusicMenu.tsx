import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { Icon } from "../../components/Icon";
import { Segmented, Spinner } from "../../components/ui";
import { appleMusicPlayer, libraryPlaylists, libraryProblem, musicKit, rememberConnected, wasConnected, yogaPlaylists, type AppleMusicPlaylist } from "../../lib/appleMusic";
import { TRACKS, type MusicPlayer, type StreamingPlayer } from "../../lib/music";
import { isFullSong, SPOTIFY_PLAYLISTS, spotifyPlayer, spotifyURI } from "../../lib/spotify";
import { Dropdown } from "./Dropdown";

type Tab = "music" | "spotify" | "apple";

/** Re-renders whenever the music changes */
const useMusic = (music: MusicPlayer) => useSyncExternalStore((onChange) => music.subscribe(onChange), () => music.snapshot());

export function MusicMenu({ music }: { music: MusicPlayer }) {
  useMusic(music);
  const files = useRef<HTMLInputElement>(null);
  const source = music.source;
  const [tab, setTab] = useState<Tab>(source?.kind === "spotify" ? "spotify" : source?.kind === "appleMusic" ? "apple" : "music");
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState(false);
  const apple = useAppleMusic(tab === "apple", music);

  const current = source?.kind === "track" ? TRACKS.find((t) => t.id === source.id)?.title
    : source?.kind === "files" ? source.names[source.index]
    : source?.title;
  const canSkip = source?.kind === "track" || source?.kind === "appleMusic" || (source?.kind === "files" && source.names.length > 1);

  const playLink = () => {
    const uri = spotifyURI(link);
    setLinkError(!uri);
    if (!uri) return;
    music.useSpotify(uri, SPOTIFY_PLAYLISTS.find((p) => p.uri === uri)?.title ?? "Your Spotify link");
    setLink("");
  };

  const playApple = (playlist: AppleMusicPlaylist) =>
    music.useAppleMusic(playlist.id, playlist.title, () => appleMusicPlayer(playlist.id, (playing) => music.streamingChanged(playing)));

  const option = (key: string, selected: boolean, title: string, detail: string, onClick: () => void) => (
    <button key={key} className={`dropdown-option ${selected ? "selected" : ""}`} onClick={onClick}>
      <span><strong>{title}</strong><small>{detail}</small></span>{selected && <Icon name="check" size={16} />}
    </button>
  );

  return (
    <Dropdown icon="music" label={current ? `Music: ${current}` : "Music: Off"} panelClass="music-panel">
      {() => (
        <>
          <div className="dropdown-tabs">
            <Segmented value={tab} options={[{ value: "music", label: "Music" }, { value: "spotify", label: "Spotify" }, { value: "apple", label: "Apple Music" }]} onChange={setTab} />
          </div>
          <div className="dropdown-scroll">
            {tab === "music" && (
              <>
                {option("off", !source, "Off", "Practice in silence", () => music.stop())}
                <input ref={files} type="file" accept="audio/*" multiple hidden onChange={(e) => music.playFiles([...(e.target.files ?? [])])} />
                <button className={`dropdown-option ${source?.kind === "files" ? "selected" : ""}`} onClick={() => files.current?.click()}>
                  <Icon name="folder" size={18} />
                  <span><strong>{source?.kind === "files" ? "Choose other songs…" : "Choose songs from this computer…"}</strong><small>{source?.kind === "files" ? `Playing ${source.index + 1} of ${source.names.length}: ${source.names[source.index]}` : "MP3 or M4A files"}</small></span>
                </button>
                <p className="dropdown-title">Yoga music</p>
                {TRACKS.map((t) => option(t.id, source?.kind === "track" && source.id === t.id, t.title, `${t.detail} · ${t.minutes} min`, () => music.playTrack(t.id)))}
                <p className="dropdown-note">Plays through the list and starts over.</p>
              </>
            )}

            {tab === "spotify" && (
              <>
                {SPOTIFY_PLAYLISTS.map((p) => option(p.uri, source?.kind === "spotify" && source.uri === p.uri, p.title, p.detail, () => music.useSpotify(p.uri, p.title)))}
                {source?.kind === "spotify" && !SPOTIFY_PLAYLISTS.some((p) => p.uri === source.uri) && option(source.uri, true, source.title, "From the link you pasted", () => {})}
                <p className="dropdown-title">Or paste a Spotify link</p>
                <form className="link-row" onSubmit={(e) => { e.preventDefault(); playLink(); }}>
                  <input value={link} onChange={(e) => { setLink(e.target.value); setLinkError(false); }} placeholder="Playlist, album or song link" aria-label="Spotify link" />
                  <button className="btn btn-secondary music-next" type="submit" disabled={!link.trim()}>Play</button>
                </form>
                {linkError && <p className="dropdown-note music-message">That isn't a Spotify playlist, album or song link.</p>}
                <p className="dropdown-note">Spotify plays in a small player above your pose. Sign in to Spotify in this browser to hear full songs. Spotify doesn't let other sites change its volume, so it won't get quieter while the voice speaks.</p>
              </>
            )}

            {tab === "apple" && <AppleMusicTab apple={apple} music={music} play={playApple} option={option} />}
          </div>

          {music.message && <p className="dropdown-note music-message">{music.message}</p>}
          <div className="music-controls">
            {source && (
              <button className="icon-btn music-toggle" onClick={() => music.toggle()} aria-label={music.playing ? "Pause music" : "Play music"} title={music.playing ? "Pause music" : "Play music"}>
                <Icon name={music.playing ? "pause" : "play"} size={18} />
              </button>
            )}
            {source?.kind === "spotify" ? (
              <span className="volume-note">Use your device's volume for Spotify</span>
            ) : (
              <label className="volume-row"><Icon name="volumeLow" size={16} /><input type="range" min={0} max={1} step={0.05} value={music.volume} onChange={(e) => music.setVolume(Number(e.target.value))} aria-label="Music volume" /></label>
            )}
            {canSkip && <button className="btn btn-secondary music-next" onClick={() => music.nextSong()}>Next song</button>}
          </div>
          {source?.kind !== "spotify" && <p className="dropdown-note">Music gets quieter while the voice speaks, and pauses with practice.</p>}
          {(tab === "music" || source?.kind === "track") && (
            <p className="dropdown-note music-credit">Music by Kevin MacLeod (incompetech.com) · CC BY 4.0 · <a href="/credits.html" target="_blank" rel="noopener">Credits</a></p>
          )}
        </>
      )}
    </Dropdown>
  );
}

type AppleState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "signingIn" }
  /** failed: connecting didn't work; expired: Apple Music signed them out by itself */
  | { status: "signedOut"; failed?: boolean; expired?: boolean }
  /** A list is null when Apple didn't send it; mineProblem says why the user's own didn't come */
  | { status: "ready"; yoga: AppleMusicPlaylist[] | null; mine: AppleMusicPlaylist[] | null; mineProblem?: string }
  | { status: "unavailable" };

/** Connecting Apple Music and finding playlists; MusicKit loads the first time the Apple Music tab opens */
function useAppleMusic(active: boolean, music: MusicPlayer) {
  const [state, setState] = useState<AppleState>({ status: "idle" });

  const showPlaylists = useCallback(async (mk: Awaited<ReturnType<typeof musicKit>>) => {
    const [yoga, mine] = await Promise.allSettled([yogaPlaylists(mk), libraryPlaylists(mk)]);
    const list = (result: PromiseSettledResult<AppleMusicPlaylist[]>, name: string) => {
      if (result.status === "fulfilled") return result.value;
      console.warn(`[YogaGeek] Apple Music ${name} didn't load`, result.reason);
      return null;
    };
    setState({
      status: "ready",
      yoga: list(yoga, "yoga playlists"),
      mine: list(mine, "library playlists"),
      mineProblem: mine.status === "rejected" ? libraryProblem(mine.reason) : undefined,
    });
  }, []);

  useEffect(() => {
    if (!active || state.status !== "idle") return;
    setState({ status: "loading" });
    musicKit()
      .then((mk) => (mk.isAuthorized ? showPlaylists(mk) : setState({ status: "signedOut", expired: wasConnected() })))
      .catch((error) => {
        console.warn("[YogaGeek] Apple Music unavailable", error);
        setState({ status: "unavailable" });
      });
  }, [active, state.status, showPlaylists]);

  // MusicKit signs someone out by itself when Apple turns their sign-in away, and then can only play previews
  // of Apple's playlists and none of their own, so the tab asks them to connect again
  useEffect(() => {
    if (state.status !== "ready") return;
    let mk: Awaited<ReturnType<typeof musicKit>> | null = null;
    let cancelled = false;
    const onChange = () => {
      if (mk && !mk.isAuthorized) setState({ status: "signedOut", expired: true });
    };
    musicKit().then((instance) => {
      if (cancelled) return;
      mk = instance;
      mk.addEventListener("authorizationStatusDidChange", onChange);
      onChange();
    }).catch(() => {});
    return () => {
      cancelled = true;
      mk?.removeEventListener("authorizationStatusDidChange", onChange);
    };
  }, [state.status]);

  const connect = async () => {
    setState({ status: "signingIn" });
    try {
      const mk = await musicKit();
      await mk.authorize();
      rememberConnected(true);
      await showPlaylists(mk);
    } catch {
      setState({ status: "signedOut", failed: true });
    }
  };

  const disconnect = async () => {
    if (music.source?.kind === "appleMusic") music.stop();
    rememberConnected(false);
    await (await musicKit()).unauthorize().catch(() => {});
    setState({ status: "signedOut" });
  };

  const reload = async () => {
    setState({ status: "loading" });
    try {
      await showPlaylists(await musicKit());
    } catch {
      setState({ status: "unavailable" });
    }
  };

  return { state, connect, disconnect, reload, retry: () => setState({ status: "idle" }) };
}

function AppleMusicTab({ apple, music, play, option }: {
  apple: ReturnType<typeof useAppleMusic>;
  music: MusicPlayer;
  play: (playlist: AppleMusicPlaylist) => void;
  option: (key: string, selected: boolean, title: string, detail: string, onClick: () => void) => ReactNode;
}) {
  const { state } = apple;
  const source = music.source;
  const row = (p: AppleMusicPlaylist) => option(p.id, source?.kind === "appleMusic" && source.id === p.id, p.title, p.detail, () => play(p));

  if (state.status === "idle" || state.status === "loading") {
    return <p className="dropdown-note music-loading"><Spinner small />Loading Apple Music…</p>;
  }
  if (state.status === "unavailable") {
    return (
      <>
        <p className="dropdown-note">Apple Music isn't available right now.</p>
        <button className="dropdown-option" onClick={apple.retry}><span><strong>Try again</strong></span></button>
      </>
    );
  }
  if (state.status === "signedOut" || state.status === "signingIn") {
    return (
      <>
        <button className="dropdown-option" onClick={apple.connect} disabled={state.status === "signingIn"}>
          {state.status === "signingIn" ? <Spinner small /> : <Icon name="music" size={18} />}
          <span><strong>Connect Apple Music</strong><small>Sign in with your Apple ID. Subscribers hear full songs.</small></span>
        </button>
        {state.status === "signedOut" && state.failed && <p className="dropdown-note music-message">Apple Music wasn't connected. Try again, and allow the sign-in window if your browser blocks it.</p>}
        {state.status === "signedOut" && state.expired && <p className="dropdown-note music-message">Apple Music signed you out. Connect again to play your own playlists and full songs; Apple usually remembers you, so it's one click.</p>}
        <p className="dropdown-note">Apple Music plays right here, and gets quieter while the voice speaks (not on iPhone or iPad, where browsers don't allow it).</p>
      </>
    );
  }
  const { yoga, mine } = state;
  const missing = !yoga && !mine ? "Apple Music didn't send your playlists."
    : !mine ? state.mineProblem
    : !yoga ? "Apple Music's yoga playlists didn't load."
    : null;
  return (
    <>
      {missing && (
        <>
          <p className="dropdown-note music-message">{missing}</p>
          <button className="dropdown-option" onClick={apple.reload}><span><strong>Try again</strong></span></button>
        </>
      )}
      {mine && <p className="dropdown-title">Your playlists</p>}
      {mine?.map(row)}
      {mine?.length === 0 && <p className="dropdown-note">None yet. Playlists in your Apple Music library show here when Sync Library is on in Apple Music's settings.</p>}
      {!!yoga?.length && <p className="dropdown-title">Yoga playlists</p>}
      {yoga?.map(row)}
      <button className="dropdown-option disconnect" onClick={apple.disconnect}><span><small>Disconnect Apple Music</small></span></button>
    </>
  );
}

const SPOTIFY_SIGN_IN = `https://accounts.spotify.com/login?continue=${encodeURIComponent("https://open.spotify.com/")}`;
const SPOTIFY_SIGN_OUT = "https://accounts.spotify.com/logout";

/** Spotify's player, shown above the pose while Spotify is the practice music */
export function SpotifyDock({ music }: { music: MusicPlayer }) {
  useMusic(music);
  // Signing in or out of Spotify reloads its player, which only notices the account when it loads
  const [accountChanges, setAccountChanges] = useState(0);
  const source = music.source;
  if (source?.kind !== "spotify") return null;
  return <SpotifyEmbed key={`${source.uri}|${accountChanges}`} music={music} uri={source.uri} onAccountChanged={() => setAccountChanges((n) => n + 1)} />;
}

function SpotifyEmbed({ music, uri, onAccountChanged }: { music: MusicPlayer; uri: string; onAccountChanged: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  // Whether songs play in full, which tells whether someone is signed in to Spotify; unknown until a song plays
  const [fullSongs, setFullSongs] = useState<boolean | null>(null);
  const accountTimer = useRef(0);
  useEffect(() => () => clearInterval(accountTimer.current), []);

  /** Opens Spotify's sign-in or sign-out in a small window, and reloads the player once that window closes */
  const openAccountWindow = (url: string) => (event: MouseEvent) => {
    const popup = window.open("", "spotify-account", "width=480,height=720");
    // Without a window (blocked), the link opens Spotify's page in a new tab instead
    if (!popup) return;
    event.preventDefault();
    popup.opener = null;
    popup.location.href = url;
    clearInterval(accountTimer.current);
    accountTimer.current = window.setInterval(() => {
      if (!popup.closed) return;
      clearInterval(accountTimer.current);
      onAccountChanged();
    }, 700);
  };

  useEffect(() => {
    const container = host.current!;
    const element = document.createElement("div");
    container.appendChild(element);
    let cancelled = false;
    let player: StreamingPlayer | null = null;
    spotifyPlayer(element, uri, ({ playing, duration }) => {
      if (cancelled) return;
      music.streamingChanged(playing);
      if (duration > 0) setFullSongs(isFullSong(duration));
    })
      .then((ready) => {
        if (cancelled) return ready.destroy();
        player = ready;
        music.attachSpotify(ready);
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn("[YogaGeek] Spotify player failed", error);
        setFailed(true);
      });
    return () => {
      cancelled = true;
      player?.destroy();
      container.replaceChildren();
    };
  }, [music, uri]);

  return (
    <div className="streaming-dock">
      <div className="spotify-row">
        <button className="spotify-play" onClick={() => music.toggle()} aria-label={music.playing ? "Pause Spotify" : "Play Spotify"} title={music.playing ? "Pause" : "Play"}>
          <Icon name={music.playing ? "pause" : "play"} size={22} />
        </button>
        <div ref={host} className="spotify-host" />
      </div>
      <p className="streaming-hint">
        {failed ? "Spotify's player didn't load. Check your connection, then choose the playlist again."
          : fullSongs ? <>Signed in to Spotify · <a href={SPOTIFY_SIGN_OUT} target="_blank" rel="noopener noreferrer" onClick={openAccountWindow(SPOTIFY_SIGN_OUT)}>Sign out</a></>
          : fullSongs === false ? <>Only hearing short previews? <a href={SPOTIFY_SIGN_IN} target="_blank" rel="noopener noreferrer" onClick={openAccountWindow(SPOTIFY_SIGN_IN)}>Sign in to Spotify</a></>
          : null}
      </p>
    </div>
  );
}
