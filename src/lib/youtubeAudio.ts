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

function createPlayer(): Promise<any> {
  return creating ??= new Promise((ok, fail) => {
    box = document.createElement('div');
    box.style.cssText = 'position:fixed;right:12px;bottom:calc(112px + env(safe-area-inset-bottom));width:min(356px,calc(100vw - 24px));height:200px;z-index:9000;border-radius:14px;overflow:hidden;box-shadow:0 12px 32px rgba(0,0,0,.5);background:#000';
    box.appendChild(document.createElement('div'));
    document.body.appendChild(box);

    const start = () => {
      const p = new (window as any).YT.Player(box!.firstChild, {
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
    };
    if ((window as any).YT?.Player) return start();
    (window as any).onYouTubeIframeAPIReady = start;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => { creating = null; box?.remove(); script.remove(); fail(new Error('Sin conexión con YouTube')); };
    document.head.appendChild(script);
  });
}

async function play() {
  const p = await createPlayer();
  if (!active) return;
  box!.style.display = 'block';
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
  if (box) box.style.display = 'none';
  active = null;
  for (const prop of PROPS) delete (audio as any)[prop];
}
