import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Plus, Play, Trash2, Music, ExternalLink, Check, ChevronDown } from 'lucide-react';
import { listSongs, importSong, removeSong, localSongUrl, albumTracklist, toTrack, toAlbum, norm, type LocalSong } from '../../lib/localLibrary';
import { LinkImport } from './LinkImport';
import { TrackMenu } from './TrackMenu';
import type { Track, Album } from './types';

const SOURCES = [
  ['Bandcamp', 'https://bandcamp.com', 'Compras directo al artista'],
  ['Amazon Music', 'https://www.amazon.com/MP3-Music-Download/b?node=163856011', 'Compra de MP3'],
  ['Jamendo', 'https://www.jamendo.com', 'Música independiente gratis'],
  ['Free Music Archive', 'https://freemusicarchive.org', 'Música con licencias libres'],
];

type Group = { album: Album; songs: LocalSong[] };

export const MyMusicView = ({ onPlayTrack }: { onPlayTrack: (track: Track, album: Album, opts?: { mode: 'context' }) => void }) => {
  const [groups, setGroups] = useState<Group[]>([]);
  const [progress, setProgress] = useState('');
  const [dragging, setDragging] = useState(false);
  const [open, setOpen] = useState<{ id: Album['id']; list: { title: string; number: number }[] | null } | null>(null);
  const [menu, setMenu] = useState<{ track: Track; album: Album; x: number; y: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const toast = (msg: string) => window.dispatchEvent(new CustomEvent('show-toast', { detail: msg }));

  const refresh = async () => {
    const songs = await listSongs();
    const byAlbum = new Map<string, { songs: LocalSong[]; tracks: Track[] }>();
    for (const song of songs.sort((a, b) => a.album.localeCompare(b.album) || a.trackNumber - b.trackNumber)) {
      const track = toTrack(song, (await localSongUrl(song.id))!);
      const group = byAlbum.get(String(track.albumId)) ?? { songs: [], tracks: [] };
      group.songs.push(song);
      group.tracks.push(track);
      byAlbum.set(String(track.albumId), group);
    }
    setGroups([...byAlbum.values()].map(g => ({ songs: g.songs, album: toAlbum(g.songs, g.tracks) })));
  };

  useEffect(() => { refresh().catch(() => toast('Este navegador no permite guardar música (¿modo privado?)')); }, []);

  const add = async (files: FileList | File[] | null) => {
    const audio = Array.from(files ?? []).filter(f => f.type.startsWith('audio/') || /\.(mp3|m4a|flac|ogg|wav)$/i.test(f.name));
    if (!audio.length || busy.current) return;
    busy.current = true;
    let added = 0, failed = 0;
    try {
      navigator.storage?.persist?.(); // ask the browser not to evict the library when disk is low
      const known = new Set((await listSongs()).map(s => s.fileKey));
      for (const [i, file] of audio.entries()) {
        if (known.has(`${file.name}:${file.size}`)) continue;
        setProgress(`Reconociendo ${i + 1} de ${audio.length}…`);
        if (await importSong(file, -(Date.now() * 100 + (i % 100)))) added++;
        else failed++;
        await refresh();
      }
      toast(failed ? `${added} agregadas, ${failed} no se pudieron leer` : added ? `${added} canciones agregadas` : 'Esas canciones ya estaban');
    } catch {
      toast('No se pudo guardar: puede que no quede espacio en el navegador');
    } finally {
      busy.current = false;
      setProgress('');
      if (input.current) input.current.value = '';
    }
  };

  const toggleAlbum = async ({ album, songs }: Group) => {
    if (open?.id === album.id) return setOpen(null);
    setOpen({ id: album.id, list: null });
    const collectionId = songs.find(s => s.collectionId)?.collectionId;
    const list = collectionId ? await albumTracklist(collectionId) : [];
    setOpen(current => (current?.id === album.id ? { id: album.id, list } : current));
  };

  return (
    <div
      className={`px-4 md:px-8 pb-32 min-h-full rounded-2xl ${dragging ? 'outline-dashed outline-2 outline-purple-400' : ''}`}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={e => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-white">Agregar mi música</h1>
          <p className="text-sm text-white/55 mt-1">Tus archivos se quedan en este navegador; no se suben a ningún servidor.</p>
        </div>
        <button
          onClick={() => input.current?.click()}
          disabled={!!progress}
          className="flex items-center gap-2 h-11 px-5 rounded-full bg-white text-black font-semibold cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> {progress || 'Agregar canciones'}
        </button>
        <input ref={input} type="file" accept="audio/*" multiple hidden onChange={e => add(e.target.files)} />
      </div>

      <LinkImport onFile={file => add([file])} onPlayTrack={onPlayTrack} />

      {!groups.length && !progress && (
        <div className="rounded-2xl bg-white/5 p-8 text-center text-white/60">
          <Music className="w-8 h-8 mx-auto mb-3" aria-hidden="true" />
          Arrastra aquí tus MP3 o usa «Agregar canciones». Bitszone busca el álbum, la portada y la letra.
        </div>
      )}

      {groups.map(group => {
        const { album, songs } = group;
        const have = new Set(songs.map(s => norm(s.title)));
        return (
          <section key={album.id} className="mb-8">
            <div className="flex items-center gap-4 mb-2">
              {album.coverUrl
                ? <img src={album.coverUrl} alt="" className="w-20 h-20 rounded-xl object-cover" />
                : <div className="w-20 h-20 rounded-xl bg-white/10 flex items-center justify-center"><Music className="w-7 h-7 text-white/40" aria-hidden="true" /></div>}
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-white truncate">{album.title}</h2>
                <p className="text-sm text-white/55 truncate">{album.artist}{album.year && ` · ${album.year}`}</p>
                {songs.some(s => s.collectionId) && (
                  <button onClick={() => toggleAlbum(group)} aria-expanded={open?.id === album.id} className="flex items-center gap-1 text-sm text-purple-300 hover:text-purple-200 cursor-pointer py-1">
                    Ver álbum completo <ChevronDown className={`w-4 h-4 ${open?.id === album.id ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {album.tracks!.map(track => (
              <div key={track.id} className="flex items-center gap-2 rounded-xl hover:bg-white/5">
                <button onClick={() => onPlayTrack(track, album, { mode: 'context' })} className="flex-1 min-w-0 flex items-center gap-3 h-12 px-3 text-left cursor-pointer">
                  <Play className="w-4 h-4 shrink-0 text-white/60" aria-hidden="true" />
                  <span className="truncate text-white">{track.title}</span>
                </button>
                <button
                  onClick={e => setMenu({ track, album, x: e.clientX, y: e.clientY })}
                  aria-label={`Más opciones para ${track.title}`}
                  className="w-11 h-11 shrink-0 flex items-center justify-center text-white/40 hover:text-white cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  onClick={() => removeSong(track.id).then(refresh)}
                  aria-label={`Quitar ${track.title} de Mi música`}
                  title="Quitar (no borra el archivo de tu equipo)"
                  className="w-11 h-11 shrink-0 flex items-center justify-center text-white/40 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}

            {open?.id === album.id && (
              <div className="mt-2 rounded-xl bg-white/5 p-4 text-sm">
                {!open.list ? <p className="text-white/55">Buscando…</p> : !open.list.length ? <p className="text-white/55">No pude obtener la lista de pistas. Revisa tu conexión.</p> : (
                  <>
                    <p className="text-white/70 mb-2">Tienes {open.list.filter(t => have.has(norm(t.title))).length} de {open.list.length} pistas.</p>
                    <ul>
                      {open.list.map((t, i) => (
                        <li key={i} className="flex items-center justify-between gap-3 py-1">
                          <span className={`truncate ${have.has(norm(t.title)) ? 'text-white' : 'text-white/45'}`}>{t.number}. {t.title}</span>
                          {have.has(norm(t.title))
                            ? <Check className="w-4 h-4 shrink-0 text-purple-300" aria-label="La tienes" />
                            : <a href={`https://bandcamp.com/search?q=${encodeURIComponent(`${album.artist} ${t.title}`)}`} target="_blank" rel="noopener noreferrer" className="shrink-0 text-purple-300 hover:underline">Buscar</a>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </section>
        );
      })}

      {menu && <TrackMenu track={menu.track} album={menu.album} anchor={menu} onClose={() => setMenu(null)} hideGoToAlbum />}

      <section className="mt-10">
        <h2 className="text-base font-bold text-white mb-3">Dónde conseguir música legalmente</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          {SOURCES.map(([name, url, note]) => (
            <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 rounded-xl bg-white/5 hover:bg-white/10 px-4 py-3">
              <span><span className="block text-white font-semibold">{name}</span><span className="block text-xs text-white/50">{note}</span></span>
              <ExternalLink className="w-4 h-4 shrink-0 text-white/40" aria-hidden="true" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
};
