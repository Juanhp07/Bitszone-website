// The user's own songs, stored only in this browser (IndexedDB). Nothing is uploaded;
// the title and artist are sent to the iTunes Search API to find the album and cover.
import { readId3, fromFileName } from './id3';
import type { Track, Album } from '../components/player/types';

export interface LocalSong {
  id: number; // negative, so it never collides with catalog ids
  title: string; artist: string; album: string; year: string; genre: string;
  cover: string; trackNumber: number; duration: number;
  collectionId?: number;
  fileKey: string;
  blob: Blob;
}

const store = async <T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await new Promise<IDBDatabase>((ok, fail) => {
    const open = indexedDB.open('bz-local-music', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('songs', { keyPath: 'id' }); };
    open.onsuccess = () => ok(open.result);
    open.onerror = () => fail(open.error);
  });
  return new Promise<T>((ok, fail) => {
    const tx = db.transaction('songs', mode);
    const req = run(tx.objectStore('songs'));
    tx.oncomplete = () => { db.close(); ok(req.result); };
    tx.onerror = tx.onabort = () => { db.close(); fail(tx.error); };
  });
};

export const listSongs = () => store<LocalSong[]>('readonly', s => s.getAll());
export const removeSong = (id: number) => store('readwrite', s => s.delete(id));

const urls = new Map<number, string>();
/** Blob URL for a stored song. Rebuilt per session, so saved favorites/playlists keep working. */
export async function localSongUrl(id: number): Promise<string | null> {
  if (!urls.has(id)) {
    const song = await store<LocalSong | undefined>('readonly', s => s.get(id));
    if (!song) return null;
    urls.set(id, URL.createObjectURL(song.blob));
  }
  return urls.get(id)!;
}

export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function itunes(path: string): Promise<any[]> {
  try {
    const res = await fetch(`https://itunes.apple.com/${path}`, { signal: AbortSignal.timeout(8000) });
    return res.ok ? (await res.json()).results ?? [] : [];
  } catch { return []; } // offline or rate limited: keep the file's own data
}

export const albumTracklist = async (collectionId: number): Promise<{ title: string; number: number }[]> =>
  (await itunes(`lookup?id=${collectionId}&entity=song&limit=200`))
    .filter(r => r.wrapperType === 'track')
    .map(r => ({ title: r.trackName, number: r.trackNumber }));

/** iTunes entry for a song. Only a real title (and artist) match counts: a wrong cover is worse than none. */
export async function findSong(title: string, artist: string, album?: string): Promise<any> {
  const results = await itunes(`search?media=music&entity=song&limit=10&term=${encodeURIComponent(`${artist} ${title}`.trim())}`);
  const matches = results.filter(r => norm(r.trackName) === norm(title) && (!artist || norm(r.artistName).includes(norm(artist)) || norm(artist).includes(norm(r.artistName))));
  return album ? matches.find(r => norm(r.collectionName) === norm(album)) : matches[0];
}
const durationOf = (blob: Blob) => new Promise<number>(done => {
  const url = URL.createObjectURL(blob);
  const audio = new Audio();
  const end = (ms: number) => { URL.revokeObjectURL(url); done(ms); };
  audio.onloadedmetadata = () => end(Number.isFinite(audio.duration) ? audio.duration * 1000 : 0);
  audio.onerror = () => end(-1); // the browser cannot play this file
  audio.src = url;
});

const dataUrl = (blob: Blob) => new Promise<string>(done => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result as string);
  reader.readAsDataURL(blob);
});

/** Returns false when the file is not playable audio. */
export async function importSong(file: File, id: number): Promise<boolean> {
  const duration = await durationOf(file);
  if (duration < 0) return false;

  const tags = await readId3(file).catch(() => ({} as Awaited<ReturnType<typeof readId3>>));
  const named = fromFileName(file.name);
  const title = tags.title || named.title;
  const artist = tags.artist || named.artist || '';

  const hit = await findSong(title, artist, tags.album);
  const cover = hit?.artworkUrl100?.replace('100x100', '600x600')
    || (tags.picture ? await dataUrl(new Blob([tags.picture.data as BlobPart], { type: tags.picture.mime })) : '');

  await store('readwrite', s => s.put({
    id,
    title,
    artist: artist || hit?.artistName || 'Artista desconocido',
    album: tags.album || hit?.collectionName || 'Sin álbum',
    year: tags.year || hit?.releaseDate?.slice(0, 4) || '',
    genre: hit?.primaryGenreName || '',
    cover,
    trackNumber: hit?.trackNumber || 0,
    duration,
    collectionId: hit?.collectionId,
    fileKey: `${file.name}:${file.size}`,
    blob: file,
  } satisfies LocalSong));
  return true;
}

/** One album per name + artist, whether the song came from a file or a link. */
export const albumKey = (album: string, artist: string) => `local-${norm(album)}-${norm(artist)}`;

export const toTrack = (s: LocalSong, previewUrl: string): Track => ({
  id: s.id, title: s.title, artist: s.artist, duration: s.duration, previewUrl,
  trackNumber: s.trackNumber, albumId: albumKey(s.album, s.artist),
  albumTitle: s.album, albumCover: s.cover, albumYear: s.year, sizeMb: s.blob.size / 1048576,
});

export const toAlbum = (songs: LocalSong[], tracks: Track[]): Album => ({
  id: tracks[0].albumId!, title: songs[0].album, artist: songs[0].artist, coverUrl: songs[0].cover,
  year: songs[0].year, genre: songs[0].genre, trackCount: tracks.length, tracks,
});
