import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Plus, Play, Trash2, Music, ExternalLink, Check, ChevronDown, Disc3, ShieldCheck } from 'lucide-react';
import { listSongs, importSong, removeSong, localSongUrl, albumTracklist, toTrack, toAlbum, norm, type LocalSong } from '../../lib/localLibrary';
import { LinkImport } from './LinkImport';
import { TrackMenu } from './TrackMenu';
import { SectionHero } from '../ui/SectionHero';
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

  const totalSongs = groups.reduce((acc, g) => acc + g.songs.length, 0);

  return (
    <div
      className={`min-h-full pb-32 relative transition-colors ${dragging ? 'outline-dashed outline-2 outline-purple-400/70 rounded-3xl' : ''}`}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={e => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
    >
      <SectionHero
        type="mymusic"
        icon={Music}
        kicker="Tu música local"
        title="Agregar mi música"
        stats={[
          { icon: <Music className="w-3.5 h-3.5 text-purple-300" />, text: `${totalSongs} ${totalSongs === 1 ? 'canción' : 'canciones'}` },
          { icon: <Disc3 className="w-3.5 h-3.5 text-purple-300" />, text: `${groups.length} ${groups.length === 1 ? 'álbum' : 'álbumes'}` },
          { icon: <ShieldCheck className="w-3.5 h-3.5 text-purple-300" />, text: 'Privado en tu navegador' },
        ]}
        actions={
          <>
            <button
              onClick={() => input.current?.click()}
              disabled={!!progress}
              className="flex items-center gap-2 h-11 px-5 rounded-full bg-white text-black font-semibold cursor-pointer disabled:opacity-60 hover:scale-[1.03] active:scale-[0.98] transition-transform shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> {progress || 'Agregar canciones'}
            </button>
            <input ref={input} type="file" accept="audio/*" multiple hidden onChange={e => add(e.target.files)} />
          </>
        }
      />

      <div className="px-4 md:px-8 pt-2">
        <LinkImport onFile={file => add([file])} onPlayTrack={onPlayTrack} />

        {!groups.length && !progress && (
          <div
            onClick={() => input.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
            className="flex flex-col items-center justify-center text-center gap-4 px-6 py-16 md:py-20 rounded-[28px] bg-white/[0.03] hover:bg-white/[0.05] backdrop-blur-xl transition-colors cursor-pointer"
          >
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center backdrop-blur-2xl"
              style={{ background: 'rgba(192, 132, 252, 0.16)' }}
            >
              <Music className="w-9 h-9 text-white/90" aria-hidden="true" />
            </div>
            <h3 className="text-xl md:text-2xl font-bold text-white tracking-tight">Tu música local aparecerá aquí</h3>
            <p className="text-white/55 text-sm md:text-base max-w-md leading-relaxed">
              Arrastra aquí tus archivos MP3 o usa «Agregar canciones». Bitszone reconoce el álbum, la portada y la letra automáticamente.
            </p>
          </div>
        )}

        {groups.map(group => {
          const { album, songs } = group;
          const have = new Set(songs.map(s => norm(s.title)));
          return (
            <section key={album.id} className="mb-10">
              <div className="flex items-center gap-4 mb-3 px-1 md:px-3">
                {album.coverUrl
                  ? <img src={album.coverUrl} alt="" className="w-16 h-16 rounded-xl object-cover shadow-[0_12px_30px_-8px_rgba(0,0,0,0.6)]" />
                  : <div className="w-16 h-16 rounded-xl bg-white/[0.06] flex items-center justify-center"><Music className="w-7 h-7 text-white/35" aria-hidden="true" /></div>}
                <div className="min-w-0">
                  <h2 className="text-base md:text-xl font-bold text-white tracking-tight truncate">{album.title}</h2>
                  <p className="text-[13px] md:text-sm text-white/50 truncate">{album.artist}{album.year && ` · ${album.year}`}</p>
                  {songs.some(s => s.collectionId) && (
                    <button onClick={() => toggleAlbum(group)} aria-expanded={open?.id === album.id} className="flex items-center gap-1 text-xs md:text-sm text-purple-300 hover:text-purple-200 cursor-pointer py-1">
                      Ver álbum completo <ChevronDown className={`w-4 h-4 transition-transform ${open?.id === album.id ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-0.5">
                {album.tracks!.map(track => (
                  <div key={track.id} className="flex items-center gap-2 rounded-2xl hover:bg-white/[0.06] transition-colors px-2">
                    <button onClick={() => onPlayTrack(track, album, { mode: 'context' })} className="flex-1 min-w-0 flex items-center gap-3 h-12 px-2 text-left cursor-pointer group/row">
                      <Play className="w-4 h-4 shrink-0 text-white/45 group-hover/row:text-white transition-colors" aria-hidden="true" />
                      <span className="truncate text-white font-medium">{track.title}</span>
                    </button>
                    <button
                      onClick={e => setMenu({ track, album, x: e.clientX, y: e.clientY })}
                      aria-label={`Más opciones para ${track.title}`}
                      className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      onClick={() => removeSong(track.id).then(refresh)}
                      aria-label={`Quitar ${track.title} de Mi música`}
                      title="Quitar (no borra el archivo de tu equipo)"
                      className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white/40 hover:text-rose-400 hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              {open?.id === album.id && (
                <div className="mt-3 rounded-2xl bg-white/[0.04] backdrop-blur-xl p-4 text-sm">
                  {!open.list ? <p className="text-white/55">Buscando…</p> : !open.list.length ? <p className="text-white/55">No pude obtener la lista de pistas. Revisa tu conexión.</p> : (
                    <>
                      <p className="text-white/70 mb-2">Tienes {open.list.filter(t => have.has(norm(t.title))).length} de {open.list.length} pistas.</p>
                      <ul>
                        {open.list.map((t, i) => (
                          <li key={i} className="flex items-center justify-between gap-3 py-1.5">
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

        <section className="mt-10 pt-6 border-t border-white/[0.06]">
          <h2 className="text-white/45 text-[11px] font-bold tracking-[0.2em] uppercase mb-3 px-1">
            Dónde conseguir música legalmente
          </h2>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {SOURCES.map(([name, url, note]) => (
              <a
                key={name}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] backdrop-blur-xl px-5 py-3.5 transition-colors no-underline group/src"
              >
                <span>
                  <span className="block text-sm md:text-base text-white font-semibold">{name}</span>
                  <span className="block text-xs text-white/50">{note}</span>
                </span>
                <ExternalLink className="w-4 h-4 shrink-0 text-white/35 group-hover/src:text-white/75 transition-colors" aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>

        {menu && <TrackMenu track={menu.track} album={menu.album} anchor={menu} onClose={() => setMenu(null)} hideGoToAlbum />}
      </div>
    </div>
  );
};
