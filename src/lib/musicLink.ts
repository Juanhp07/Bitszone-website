/** Video id of a YouTube / YouTube Music link, or null. */
export function youtubeId(url: URL): string | null {
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const id = host === 'youtu.be' ? url.pathname.slice(1)
    : host === 'youtube.com' ? url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]
    : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** "Artist - Song (Official Video)" by "ArtistVEVO" → { artist, title } */
export function parseVideoTitle(videoTitle: string, channel: string): { artist: string; title: string } {
  const clean = videoTitle.replace(/\s*[([][^)\]]*(official|oficial|video|audio|lyric|letra|visualizer|remaster|4k|hd)[^)\]]*[)\]]/gi, '').trim();
  const uploader = channel.replace(/\s*(- Topic|VEVO|Official|Oficial)$/i, '').trim();
  const [first, ...rest] = clean.split(/\s+[-–—|]\s+/);
  return rest.length ? { artist: first.trim(), title: rest.join(' - ').trim() } : { artist: uploader, title: clean };
}