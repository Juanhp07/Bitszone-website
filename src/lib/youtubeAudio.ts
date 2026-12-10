// Lets the app's <audio> element drive YouTube's own player: while a YouTube track is loaded, its
// media properties are overridden, so play, pause, seek, volume, progress and "ended" keep working.
// YouTube does not allow hiding its player, so the video stays visible in a small window.

let player: any = null;
let creating: Promise<any> | null = null;
let box: HTMLDivElement | null = null;
let active: HTMLAudioElement | null = null;
let videoId = '';
let loadedId = '';
let volume = 1;
let ticker = 0;
let waiting: { ok: () => void; fail: (e: Error) => void } | null = null;

const emit = (type: string) => active?.dispatchEvent(new Event(type));

let ytApiPromise: Promise<any> | null = null;

function createOffscreenHost(): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:200px;height:200px;opacity:0;pointer-events:none;overflow:hidden;z-index:-1';
  el.appendChild(document.createElement('div'));
  document.body.appendChild(el);
  return el;
}

function ensureYtApi(): Promise<any> {
  if ((window as any).YT?.Player) return Promise.resolve((window as any).YT);
  return ytApiPromise ??= new Promise((ok, fail) => {
    const prev = (window as any).onYouTubeIframeAPIReady;
    (window as any).onYouTubeIframeAPIReady = () => {
      prev?.();
      ok((window as any).YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => { ytApiPromise = null; script.remove(); fail(new Error('Sin conexión con YouTube')); };
    document.head.appendChild(script);
  });
}

function createPlayer(): Promise<any> {
  return creating ??= ensureYtApi().then((YT) => new Promise((ok) => {
    box = createOffscreenHost();
    const p = new YT.Player(box.firstChild, {
      width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0 },
      events: {
        onReady: () => { player = p; ok(p); },
        onStateChange: ({ data }: { data: number }) => {
          if (!active) return;
          if (data === 1) { waiting?.ok(); waiting = null; emit('playing'); }
          else if (data === 3) emit('waiting');
          else if (data === 0) emit('ended');
        },
        onError: () => { waiting?.fail(new Error('YouTube no permite reproducir este video aquí')); waiting = null; window.dispatchEvent(new CustomEvent('show-toast', { detail: 'YouTube no permite reproducir este video fuera de su sitio' })); },
      },
    });
  })).catch((err) => { creating = null; box?.remove(); box = null; throw err; });
}

/** Silently probes whether a YouTube video allows embedded playback before adding it to the library. */
export async function canPlayYoutube(id: string): Promise<boolean> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`);
    if (res.status === 401 || res.status === 403 || res.status === 404) return false;
  } catch { /* fallback to YT.Player probe */ }

  try {
    const YT = await ensureYtApi();
    return await new Promise<boolean>((resolve) => {
      const host = createOffscreenHost();
      let settled = false;
      let probe: any = null;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { probe?.destroy?.(); } catch {}
        host.remove();
        resolve(ok);
      };
      const timer = window.setTimeout(() => done(true), 6000);
      probe = new YT.Player(host.firstChild, {
        width: '100%',
        height: '100%',
        videoId: id,
        playerVars: { autoplay: 1, mute: 1, playsinline: 1, rel: 0 },
        events: {
          onReady: (e: any) => { try { e.target.mute(); e.target.playVideo(); } catch {} },
          onStateChange: ({ data }: { data: number }) => {
            if (data === 1 || data === 3) done(true);
          },
          onError: () => done(false),
        },
      });
    });
  } catch {
    return true;
  }
}

async function play() {
  const p = await createPlayer();
  if (!active) return;
  p.setVolume(volume * 100);
  return new Promise<void>((ok, fail) => {
    waiting = { ok, fail };
    if (loadedId !== videoId) { loadedId = videoId; p.loadVideoById(videoId); }
    else if (p.getPlayerState() === 1) { waiting = null; ok(); }
    else p.playVideo();
    // autoplay can be blocked: give up so the play button can be pressed again
    setTimeout(() => { if (waiting?.ok === ok) { waiting = null; fail(new Error('autoplay')); } }, 8000);
  });
}

const PROPS = ['src', 'currentTime', 'duration', 'paused', 'volume', 'play', 'pause'];

export function attachYoutube(audio: HTMLAudioElement, id: string) {
  detachYoutube(audio);
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  volume = audio.volume;
  videoId = id;
  loadedId = '';
  active = audio;
  const current = () => (player && loadedId === videoId ? player : null);

  Object.defineProperties(audio, {
    src: { configurable: true, get: () => `youtube:${videoId}`, set: () => {} },
    currentTime: { configurable: true, get: () => current()?.getCurrentTime() || 0, set: (t: number) => current()?.seekTo(t, true) },
    duration: { configurable: true, get: () => current()?.getDuration() || NaN },
    paused: { configurable: true, get: () => ![1, 3].includes(current()?.getPlayerState()) },
    volume: { configurable: true, get: () => volume, set: (v: number) => { volume = v; player?.setVolume(v * 100); } },
    play: { configurable: true, value: play },
    pause: { configurable: true, value: () => { current()?.pauseVideo(); } },
  });
  ticker = window.setInterval(() => { if (!audio.paused) emit('timeupdate'); }, 250);
}

export function detachYoutube(audio: HTMLAudioElement) {
  if (!active) return;
  clearInterval(ticker);
  waiting = null;
  player?.stopVideo();
  active = null;
  for (const prop of PROPS) delete (audio as any)[prop];
}
