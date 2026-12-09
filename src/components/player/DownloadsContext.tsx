import { albumKey } from '../../lib/localLibrary';
import React, { createContext, useContext, useState, useEffect } from 'react';
import type { Track, Album } from './types';
import { userStorage, useUserStorageVersion } from '../../lib/userStorage';

interface DownloadsContextType {
  downloadedTracks: Track[];
  downloadTrack: (track: Track, album?: Album, silent?: boolean) => Promise<void>;
  removeDownload: (trackId: number, silent?: boolean) => void;
  isDownloaded: (trackId: number) => boolean;
  totalBytes: number;
  
  favoriteTracks: Track[];
  licensedTracks: Track[];
  addLicensedTrack: (track: Track, album?: Album) => void;
  removeLicensedTrack: (trackId: number) => void;
  isLicensed: (trackId: number) => boolean;
  toggleFavorite: (track: Track, album?: Album) => void;
  toggleFavoriteAlbum: (album: Album) => void;
  isFavorite: (trackId: number) => boolean;
  
  newDownloadsCount: number;
  clearNewDownloads: () => void;
  removeAlbumFromDownloads: (albumId: string) => void;
  removeAlbumFromFavorites: (albumId: string) => void;
  downloadingAlbums: string[];
  downloadAlbum: (album: Album) => void;
  cancelAlbumDownload: (albumId: string) => void;
  clearDownloads: () => void;
  clearFavorites: () => void;
  clearLicenses: () => void;
  removeAlbumFromLicenses: (albumId: string) => void;
}

// links saved before they were grouped by album had one album per video
const regroup = (t: Track): Track =>
  String(t.albumId).startsWith('youtube-') && t.albumTitle && t.albumTitle !== 'From YouTube' ? { ...t, albumId: albumKey(t.albumTitle, t.artist) } : t;

const DownloadsContext = createContext<DownloadsContextType | undefined>(undefined);

// Songs saved from a playlist or song radio keep the album they really belong to
const sourceAlbum = (album?: Album) => (album && (String(album.id).startsWith('playlist:') || String(album.id).startsWith('radio:')) ? undefined : album);

export const DownloadsProvider = ({ children }: { children: React.ReactNode }) => {
  const [downloadedTracks, setDownloadedTracks] = useState<Track[]>([]);
  const [favoriteTracks, setFavoriteTracks] = useState<Track[]>([]);
  const [licensedTracks, setLicensedTracks] = useState<Track[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [newDownloadsCount, setNewDownloadsCount] = useState(0);
  const [downloadingAlbums, setDownloadingAlbums] = useState<string[]>([]);
  const cancelRef = React.useRef<Record<string, boolean>>({});
  
  // re-read whenever the account's data is replaced (login, logout, changes from another device)
  const storageVersion = useUserStorageVersion();
  useEffect(() => {
    setDownloadedTracks([]);
    setFavoriteTracks([]);
    setLicensedTracks([]);
    setTotalBytes(0);
    const savedDownloads = userStorage.getItem('bz_downloads');
    if (savedDownloads) {
      try {
        const parsed = JSON.parse(savedDownloads);
        setDownloadedTracks(parsed);
        calculateBytes(parsed);
        
        // Background fetch real sizes if missing
        let changed = false;
        Promise.all(parsed.map(async (t: Track) => {
          if (!t.sizeMb || t.sizeMb === (t.duration / 1000 * 0.023) || t.sizeMb === (t.duration / 1000 * 0.0390625)) {
            try {
              const res = await fetch(t.previewUrl, { method: 'HEAD' });
              const len = res.headers.get('content-length');
              if (len) {
                t.sizeMb = parseInt(len, 10) / (1024 * 1024);
                changed = true;
              }
            } catch(e) {}
          }
          return t;
        })).then(updated => {
          if (changed) {
            setDownloadedTracks([...updated]);
            userStorage.setItem('bz_downloads', JSON.stringify(updated));
            calculateBytes(updated);
          }
        });
      } catch (e) {}
    }

    const savedFavs = userStorage.getItem('bz_favorites');
    if (savedFavs) {
      try {
        setFavoriteTracks(JSON.parse(savedFavs).map(regroup));
      } catch (e) {}
    }
    const savedLicenses = userStorage.getItem('bz_licenses');
    if (savedLicenses) {
      try {
        const parsed = JSON.parse(savedLicenses).map(regroup);
        const validLicenses: Track[] = [];
        let expiredCount = 0;
        
        parsed.forEach((track: Track) => {
          if (!track.addedAt) {
             validLicenses.push(track);
             return;
          }
          const daysPassed = (Date.now() - new Date(track.addedAt).getTime()) / (1000 * 60 * 60 * 24);
          const remaining = Math.floor(30 - daysPassed);
          
          if (remaining < 0) {
            expiredCount++;
          } else {
            validLicenses.push(track);
            if (remaining === 3 || remaining === 2 || remaining === 1 || remaining === 0) {
              setTimeout(() => {
                const dayText = remaining === 0 ? 'hoy' : `en ${remaining} día${remaining !== 1 ? 's' : ''}`;
                window.dispatchEvent(new CustomEvent('show-toast', { detail: `La licencia de '${track.title}' expirará ${dayText}` }));
              }, 1500); // Show notification shortly after load
            }
          }
        });

        setLicensedTracks(validLicenses);
        if (expiredCount > 0) {
          userStorage.setItem('bz_licenses', JSON.stringify(validLicenses));
          setTimeout(() => {
             window.dispatchEvent(new CustomEvent('show-toast', { detail: `${expiredCount} canción(es) con licencia expirada fueron removidas` }));
          }, 500);
        }
      } catch (e) {}
    }
  }, [storageVersion]);

  const calculateBytes = (tracks: Track[]) => {
    // Calculamos los megabytes usando el campo sizeMb o el estimado por duracion
    const totalMb = tracks.reduce((sum, t) => sum + (t.sizeMb || (t.duration / 1000 * 0.023)), 0);
    // Lo guardamos en bytes para no romper el tipado anterior que usa bytes
    setTotalBytes(totalMb * 1024 * 1024);
  };

  const downloadTrack = async (track: Track, rawAlbum?: Album, silent: boolean = false) => {
    const album = sourceAlbum(rawAlbum);
    return new Promise<void>(async (resolve) => {
      let realSizeMb = track.sizeMb;
      try {
        const res = await fetch(track.previewUrl, { method: 'HEAD' });
        const len = res.headers.get('content-length');
        if (len) realSizeMb = parseInt(len, 10) / (1024 * 1024);
      } catch(e) {}

      setTimeout(() => {
        setDownloadedTracks(prev => {
          const trackWithRealSize = { ...track, sizeMb: realSizeMb || track.sizeMb };
          if (prev.find(t => t.id === trackWithRealSize.id)) return prev;
          const trackToSave = { ...trackWithRealSize, albumId: album?.id || track.albumId, albumTitle: album?.title || track.albumTitle, albumCover: album?.coverUrl || track.albumCover, addedAt: track.addedAt || new Date().toISOString() };
          const updated = [...prev, trackToSave];
          userStorage.setItem('bz_downloads', JSON.stringify(updated));
          calculateBytes(updated);
          return updated;
        });
        setNewDownloadsCount(prev => prev + 1);
        if (!silent) {
          window.dispatchEvent(new CustomEvent('show-toast', { detail: `Canción '${track.title}' descargada` }));
        }
        resolve();
      }, 1500);
    });
  };

  const removeDownload = (trackId: number, silent: boolean = false) => {
    setDownloadedTracks(prev => {
      const removedTrack = prev.find(t => t.id === trackId);
      const updated = prev.filter(t => t.id !== trackId);
      userStorage.setItem('bz_downloads', JSON.stringify(updated));
      calculateBytes(updated);
      if (!silent && removedTrack) {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: `Canción '${removedTrack.title}' eliminada de Descargas` }));
      }
      return updated;
    });
  };

  const isDownloaded = (trackId: number) => {
    return downloadedTracks.some(t => t.id === trackId);
  };

  const toggleFavorite = (track: Track, rawAlbum?: Album) => {
    const album = sourceAlbum(rawAlbum);
    const isFav = isFavorite(track.id);
    window.dispatchEvent(new CustomEvent('show-toast', { detail: isFav ? `Canción '${track.title}' eliminada de tu Biblioteca` : `Canción '${track.title}' agregada a tu Biblioteca` }));
    
    setFavoriteTracks(prev => {
      const exists = prev.find(t => t.id === track.id);
      let updated;
      if (exists) {
        updated = prev.filter(t => t.id !== track.id);
      } else {
        const trackToSave = { ...track, albumId: album?.id || track.albumId, albumTitle: album?.title || track.albumTitle, albumCover: album?.coverUrl || track.albumCover, addedAt: track.addedAt || new Date().toISOString() };
        updated = [...prev, trackToSave];
      }
      userStorage.setItem('bz_favorites', JSON.stringify(updated));
      return updated;
    });
  };

  
  const toggleFavoriteAlbum = (album: Album) => {
    if (!album.tracks) return;
    
    const allFavorited = album.tracks.every(t => favoriteTracks.some(pt => pt.id === t.id));
    window.dispatchEvent(new CustomEvent('show-toast', { detail: allFavorited ? `Álbum '${album.title}' eliminado de tu Biblioteca` : `Álbum '${album.title}' agregado a tu Biblioteca` }));

    setFavoriteTracks(prev => {
      let updated = [...prev];
      const isAllFav = album.tracks!.every(t => prev.some(pt => pt.id === t.id));
      if (isAllFav) {
        updated = updated.filter(pt => !album.tracks!.some(t => t.id === pt.id));
      } else {
        const tracksToAdd = album.tracks!
          .filter(t => !prev.some(pt => pt.id === t.id))
          .map(track => {
            const src = sourceAlbum(album);
            return { ...track, albumId: src?.id ?? track.albumId, albumTitle: src?.title ?? track.albumTitle, albumCover: src?.coverUrl ?? track.albumCover, addedAt: track.addedAt || new Date().toISOString() };
          });
        updated = [...updated, ...tracksToAdd];
      }
      userStorage.setItem('bz_favorites', JSON.stringify(updated));
      return updated;
    });
  };

  const isFavorite = (trackId: number) => {
    return favoriteTracks.some(t => t.id === trackId);
  };
  const addLicensedTrack = (track: Track, album?: Album) => {
    setLicensedTracks(prev => {
      if (prev.some(t => t.id === track.id)) return prev;
      const trackToSave = { ...track, albumId: album?.id || track.albumId, albumTitle: album?.title || track.albumTitle, albumCover: album?.coverUrl || track.albumCover, addedAt: track.addedAt || new Date().toISOString() };
      const updated = [...prev, trackToSave];
      userStorage.setItem('bz_licenses', JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('show-toast', { detail: `La canción '${track.title}' se agregó a Canciones con licencia` }));
      return updated;
    });
  };

  useEffect(() => {
    const handleAddLicense = (e: any) => addLicensedTrack(e.detail.track, e.detail.album);
    window.addEventListener('add-license', handleAddLicense);
    return () => window.removeEventListener('add-license', handleAddLicense);
  }, []);


  const isLicensed = (trackId: number) => {
    return licensedTracks.some(t => t.id === trackId);
  };
  const removeLicensedTrack = (trackId: number) => {
    setLicensedTracks(prev => {
      const removedTrack = prev.find(t => t.id === trackId);
      const updated = prev.filter(t => t.id !== trackId);
      userStorage.setItem('bz_licenses', JSON.stringify(updated));
      if (removedTrack) {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: `La canción '${removedTrack.title}' se eliminó de Canciones con licencia` }));
      }
      return updated;
    });
  };



  const clearNewDownloads = () => setNewDownloadsCount(0);

  
  const downloadAlbum = async (album: Album) => {
    if (!album.tracks) return;
    const albumId = String(album.id);
    cancelRef.current[albumId] = false;
    setDownloadingAlbums(prev => [...prev, albumId]);
    
    const tracksToDownload = album.tracks.filter(t => !isDownloaded(t.id));
    for (const track of tracksToDownload) {
      if (cancelRef.current[albumId]) break;
      await downloadTrack(track, album, true);
    }
    
    if (!cancelRef.current[albumId]) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: `Álbum '${album.title}' descargado` }));
      window.dispatchEvent(new CustomEvent('bz-album-download-completed', { detail: { albumId } }));
    }
    setDownloadingAlbums(prev => prev.filter(id => id !== albumId));
  };

  const cancelAlbumDownload = (albumId: string) => {
    cancelRef.current[albumId] = true;
    setDownloadingAlbums(prev => prev.filter(id => id !== albumId));
    window.dispatchEvent(new CustomEvent('show-toast', { detail: 'Descarga cancelada' }));
  };

  const removeAlbumFromDownloads = (albumId: string) => {
    setDownloadedTracks(prev => {
      const albumTitle = prev.find(t => (t.albumId ? String(t.albumId) : 'unknown') === albumId)?.albumTitle || 'Álbum';
      const updated = prev.filter(t => (t.albumId ? String(t.albumId) : 'unknown') !== albumId);
      userStorage.setItem('bz_downloads', JSON.stringify(updated));
      calculateBytes(updated);
      window.dispatchEvent(new CustomEvent('show-toast', { detail: `Álbum '${albumTitle}' eliminado de Descargas` }));
      return updated;
    });
  };

  const removeAlbumFromFavorites = (albumId: string) => {
    setFavoriteTracks(prev => {
      const albumTitle = prev.find(t => (t.albumId ? String(t.albumId) : 'unknown') === albumId)?.albumTitle || 'Álbum';
      const updated = prev.filter(t => (t.albumId ? String(t.albumId) : 'unknown') !== albumId);
      userStorage.setItem('bz_favorites', JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('show-toast', { detail: `Álbum '${albumTitle}' eliminado de tu Biblioteca` }));
      return updated;
    });
  };

  const clearDownloads = () => {
    setDownloadedTracks([]);
    userStorage.setItem('bz_downloads', JSON.stringify([]));
    calculateBytes([]);
    window.dispatchEvent(new CustomEvent('show-toast', { detail: 'Todas las descargas eliminadas' }));
  };

  const clearFavorites = () => {
    setFavoriteTracks([]);
    userStorage.setItem('bz_favorites', JSON.stringify([]));
    window.dispatchEvent(new CustomEvent('show-toast', { detail: 'Todas tus canciones favoritas fueron eliminadas' }));
  };

  const clearLicenses = () => {
    setLicensedTracks([]);
    userStorage.setItem('bz_licenses', JSON.stringify([]));
    window.dispatchEvent(new CustomEvent('show-toast', { detail: 'Todas las canciones con licencia fueron eliminadas' }));
  };

  const removeAlbumFromLicenses = (albumId: string) => {
    setLicensedTracks(prev => {
      const albumTitle = prev.find(t => (t.albumId ? String(t.albumId) : 'unknown') === albumId)?.albumTitle || 'Álbum';
      const updated = prev.filter(t => (t.albumId ? String(t.albumId) : 'unknown') !== albumId);
      userStorage.setItem('bz_licenses', JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('show-toast', { detail: `Álbum '${albumTitle}' eliminado de Licencias` }));
      return updated;
    });
  };

  return (
    <DownloadsContext.Provider value={{ 
      downloadedTracks, downloadTrack, removeDownload, isDownloaded, totalBytes,
      favoriteTracks, toggleFavorite, toggleFavoriteAlbum, isFavorite,
      licensedTracks, addLicensedTrack, removeLicensedTrack, isLicensed,
      newDownloadsCount, clearNewDownloads, removeAlbumFromDownloads, removeAlbumFromFavorites, clearDownloads, clearFavorites, clearLicenses, removeAlbumFromLicenses, downloadingAlbums, downloadAlbum, cancelAlbumDownload
    }}>
      {children}
    </DownloadsContext.Provider>
  );
};

export const useDownloads = () => {
  const context = useContext(DownloadsContext);
  if (!context) throw new Error('useDownloads must be used within a DownloadsProvider');
  return context;
};
