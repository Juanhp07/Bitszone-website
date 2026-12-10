import React, { useEffect, useState } from 'react';
import { Link2, MoreHorizontal, Play, Trash2 } from 'lucide-react';
import { TrackMenu } from './TrackMenu';
import { youtubeId, parseVideoTitle } from '../../lib/musicLink';
import { findSong, albumKey } from '../../lib/localLibrary';
import { canPlayYoutube } from '../../lib/youtubeAudio';
import type { Track, Album } from './types';

type Video = { id: string; title: string; artist?: string; album?: string; cover?: string; year?: string; genre?: string; duration?: number };

const loadCorsImage = (url: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => (img.naturalWidth > 120 && img.naturalHeight > 90 ? resolve(img) : resolve(null));
    img.onerror = () => resolve(null);
    img.src = url;
  });

/** Crops uniform/black letterbox and pillarbox bars from a YouTube thumbnail and returns a crisp square data URL. */
function cropSquareArtwork(img: HTMLImageElement): string | null {
  try {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const probe = document.createElement('canvas');
    probe.width = w;
    probe.height = h;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    if (!pctx) return null;
    pctx.drawImage(img, 0, 0);
    const { data } = pctx.getImageData(0, 0, w, h);

    const isUniformOrBlackRow = (y: number, x0: number, x1: number) => {
      let min = 255, max = 0, sumR = 0, sumG = 0, sumB = 0, count = 0;
      const step = Math.max(1, Math.floor((x1 - x0) / 48));
      for (let x = x0; x < x1; x += step) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const luma = (r + g + b) / 3;
        if (luma < min) min = luma;
        if (luma > max) max = luma;
        sumR += r; sumG += g; sumB += b; count++;
      }
      if (!count) return false;
      if (max < 24) return true;
      if (max - min > 14) return false;
      const avgR = sumR / count, avgG = sumG / count, avgB = sumB / count;
      let maxDiff = 0;
      for (let x = x0; x < x1; x += step) {
        const i = (y * w + x) * 4;
        const diff = Math.abs(data[i] - avgR) + Math.abs(data[i + 1] - avgG) + Math.abs(data[i + 2] - avgB);
        if (diff > maxDiff) maxDiff = diff;
      }
      return maxDiff < 24;
    };

    const isUniformOrBlackCol = (x: number, y0: number, y1: number) => {
      let min = 255, max = 0, sumR = 0, sumG = 0, sumB = 0, count = 0;
      const step = Math.max(1, Math.floor((y1 - y0) / 48));
      for (let y = y0; y < y1; y += step) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const luma = (r + g + b) / 3;
        if (luma < min) min = luma;
        if (luma > max) max = luma;
        sumR += r; sumG += g; sumB += b; count++;
      }
      if (!count) return false;
      if (max < 24) return true;
      if (max - min > 14) return false;
      const avgR = sumR / count, avgG = sumG / count, avgB = sumB / count;
      let maxDiff = 0;
      for (let y = y0; y < y1; y += step) {
        const i = (y * w + x) * 4;
        const diff = Math.abs(data[i] - avgR) + Math.abs(data[i + 1] - avgG) + Math.abs(data[i + 2] - avgB);
        if (diff > maxDiff) maxDiff = diff;
      }
      return maxDiff < 24;
    };

    let top = 0;
    let bottom = h - 1;
    const maxYTrim = Math.floor(h * 0.25);
    while (top < maxYTrim && isUniformOrBlackRow(top, 0, w)) top++;
    while (bottom > h - 1 - maxYTrim && isUniformOrBlackRow(bottom, 0, w)) bottom--;

    let left = 0;
    let right = w - 1;
    const maxXTrim = Math.floor(w * 0.34);
    while (left < maxXTrim && isUniformOrBlackCol(left, top, bottom + 1)) left++;
    while (right > w - 1 - maxXTrim && isUniformOrBlackCol(right, top, bottom + 1)) right--;

    const cw = Math.max(1, right - left + 1);
    const ch = Math.max(1, bottom - top + 1);
    const side = Math.min(cw, ch);
    const sx = left + (cw - side) / 2;
    const sy = top + (ch - side) / 2;

    const outSize = Math.min(600, Math.round(side));
    const out = document.createElement('canvas');
    out.width = outSize;
    out.height = outSize;
    const octx = out.getContext('2d');
    if (!octx) return null;
    octx.drawImage(img, sx, sy, side, side, 0, 0, outSize, outSize);
    return out.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  }
}

async function fetchCleanYoutubeCover(id: string): Promise<string> {
  const candidates = [
    `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${id}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  ];
  for (const url of candidates) {
    const img = await loadCorsImage(url);
    if (!img) continue;
    const cropped = cropSquareArtwork(img);
    return cropped ?? url;
  }
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** Title and channel from YouTube, then album and cover from iTunes (or clean cropped YouTube artwork). */
async function describe(id: string): Promise<Video> {
  let raw = 'Video de YouTube', channel = '';
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`);
    if (res.ok) ({ title: raw, author_name: channel } = await res.json());
  } catch { /* keep the generic title */ }
  const { artist, title } = parseVideoTitle(raw, channel);
  const hit = await findSong(title, artist);
  const cover = hit?.artworkUrl100?.replace('100x100', '600x600') ?? await fetchCleanYoutubeCover(id);
  return {
    id,
    title: hit?.trackName ?? title,
    artist: hit?.artistName ?? (artist || 'YouTube'),
    album: hit?.collectionName ?? 'YouTube',
    cover,
    year: hit?.releaseDate?.slice(0, 4) ?? '',
    genre: hit?.primaryGenreName ?? '',
    duration: hit?.trackTimeMillis ?? 0,
  };
}

// negative like the user's files, and stable per video so favorites keep pointing at it
const numericId = (id: string) => -([...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1e12, 7) + 1);

function asTrack(v: Video): [Track, Album] {
  const album = v.album && v.album !== 'YouTube' ? v.album : 'From YouTube';
  const track: Track = {
    id: numericId(v.id), title: v.title, artist: v.artist!, duration: v.duration ?? 0, previewUrl: `youtube:${v.id}`,
    trackNumber: 1, albumId: album === 'From YouTube' ? `youtube-${v.id}` : albumKey(album, v.artist!), albumTitle: album, albumCover: v.cover, albumYear: v.year,
  };
  return [track, { id: track.albumId!, title: album, artist: v.artist!, coverUrl: v.cover!, year: v.year ?? '', genre: v.genre ?? '', trackCount: 1, tracks: [track] }];
}
const KEY = 'bz_youtube_links';
const load = (): Video[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };

/** Paste a link: a direct audio file is saved to the library; a YouTube link plays in the Bitszone player. */
export const LinkImport = ({
  onFile,
  onPlayTrack,
  onCountChange,
}: {
  onFile: (file: File) => Promise<void>;
  onPlayTrack: (track: Track, album: Album) => void;
  onCountChange?: (count: number) => void;
}) => {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [videos, setVideos] = useState<Video[]>(load);

  const [menu, setMenu] = useState<{ track: Track; album: Album; x: number; y: number } | null>(null);

  const save = (list: Video[]) => { setVideos(list); localStorage.setItem(KEY, JSON.stringify(list)); };

  useEffect(() => {
    onCountChange?.(videos.length);
  }, [videos.length, onCountChange]);

  // Upgrade previously saved raw i.ytimg.com covers to cropped square covers without black bars
  useEffect(() => {
    const stale = videos.filter(v => !v.cover || v.cover.includes('i.ytimg.com'));
    if (!stale.length) return;
    let cancelled = false;
    (async () => {
      const updates = new Map<string, string>();
      for (const v of stale) {
        const clean = await fetchCleanYoutubeCover(v.id);
        if (cancelled) return;
        if (clean && clean !== v.cover) updates.set(v.id, clean);
      }
      if (updates.size > 0 && !cancelled) {
        setVideos(prev => {
          const next = prev.map(v => updates.has(v.id) ? { ...v, cover: updates.get(v.id)! } : v);
          try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
          return next;
        });
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const play = async (video: Video) => {
    let full = video.artist ? video : await describe(video.id); // links saved by the first version have no details
    if (full.cover?.includes('i.ytimg.com')) {
      const clean = await fetchCleanYoutubeCover(full.id);
      if (clean !== full.cover) full = { ...full, cover: clean };
    }
    if (full !== video) save(videos.map(v => (v.id === full.id ? full : v)));
    onPlayTrack(...asTrack(full));
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    let url: URL;
    try { url = new URL(text.trim()); } catch { return setStatus('Eso no parece un link.'); }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return setStatus('Eso no parece un link.');

    setBusy(true);
    setStatus('Revisando el link…');
    try {
      const id = youtubeId(url);
      if (id) {
        setStatus('Verificando si el video se puede reproducir…');
        const playable = await canPlayYoutube(id);
        if (!playable) {
          return setStatus('YouTube no permite reproducir este video fuera de su sitio.');
        }
        const video = await describe(id);
        save([video, ...videos.filter(v => v.id !== id)]);
        play(video);
        setStatus('');
        setText('');
        return;
      }

      if (/(^|\.)spotify\.com$/.test(url.hostname)) return setStatus('Los links de Spotify todavía no se pueden agregar.');

      const res = await fetch(url);
      if (!res.ok) return setStatus('El sitio no entregó el archivo.');
      const blob = await res.blob();
      let name = url.pathname.split('/').pop() || 'cancion';
      try { name = decodeURIComponent(name); } catch { /* keep it encoded */ }
      if (!blob.type.startsWith('audio/') && !/\.(mp3|m4a|flac|ogg|wav)$/i.test(name)) {
        return setStatus('Ese link no es un archivo de audio. Usa el link directo al MP3.');
      }
      setStatus('');
      setText('');
      await onFile(new File([blob], name, { type: blob.type }));
    } catch {
      setStatus('Ese sitio no deja descargar desde el navegador. Baja el archivo y agrégalo con «Subir canciones».');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mb-8">
      <form onSubmit={submit} className="flex flex-col sm:flex-row gap-2.5">
        <label className="relative flex-1 min-w-0 flex items-center gap-2.5 h-10 px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.09] focus-within:bg-white/[0.12] focus-within:ring-1 focus-within:ring-white/25 backdrop-blur-xl transition-[background-color,box-shadow] duration-300 group">
          <Link2 className="w-4 h-4 shrink-0 text-white/45 group-focus-within:text-white transition-colors" aria-hidden="true" />
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            aria-label="Link de la música"
            placeholder="Pega un link de YouTube o de un MP3"
            className="w-full bg-transparent text-white placeholder:text-white/40 outline-none text-base md:text-sm"
          />
        </label>
        <button
          disabled={busy || !text.trim()}
          className="h-10 px-5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] backdrop-blur-xl text-white text-sm font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors shrink-0"
        >
          Agregar
        </button>
      </form>
      <p role="status" className="text-sm text-white/60 mt-2.5 px-2 empty:hidden">{status}</p>

      {videos.length > 0 && (
        <div className="mt-6">
          <div className="flex items-center justify-between px-3 pb-2 mb-1">
            <h2 className="text-white/40 text-[10px] font-bold tracking-widest uppercase">
              Links de YouTube <span className="font-normal text-white/35 normal-case tracking-normal">(requieren conexión)</span>
            </h2>
          </div>
          <div className="flex flex-col gap-1">
            {videos.map(video => (
              <div key={video.id} className="flex items-center gap-2 rounded-2xl hover:bg-white/[0.06] transition-colors px-2">
                <button onClick={() => play(video)} className="flex-1 min-w-0 flex items-center gap-3 h-14 px-2 text-left cursor-pointer group/yt">
                  <img src={video.cover ?? `https://i.ytimg.com/vi/${video.id}/default.jpg`} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0 shadow-[0_6px_16px_rgba(0,0,0,0.4)]" />
                  <span className="truncate text-sm md:text-base text-white font-medium">
                    {video.title}
                    {video.artist && <span className="text-white/45 font-normal"> · {video.artist}</span>}
                  </span>
                  <Play className="w-4 h-4 shrink-0 text-white/45 group-hover/yt:text-white transition-colors ml-auto" aria-hidden="true" />
                </button>
                <button
                  onClick={async e => {
                    const { clientX: x, clientY: y } = e;
                    const [track, album] = asTrack(video.artist ? video : await describe(video.id));
                    setMenu({ track, album, x, y });
                  }}
                  aria-label={`Más opciones para ${video.title}`}
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  onClick={() => save(videos.filter(v => v.id !== video.id))}
                  aria-label={`Quitar ${video.title}`}
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white/40 hover:text-rose-400 hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {menu && <TrackMenu track={menu.track} album={menu.album} anchor={menu} onClose={() => setMenu(null)} hideGoToAlbum />}
    </section>
  );
};
