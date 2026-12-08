// Minimal ID3v2.3/2.4 reader (title, artist, album, year, embedded cover) for imported MP3s.
// shortcut: no ID3v2.2, M4A or FLAC tags (those fall back to the file name), use `music-metadata` if that matters.
export interface Tags { title?: string; artist?: string; album?: string; year?: string; picture?: { mime: string; data: Uint8Array } }

const ENCODINGS = ['latin1', 'utf-16', 'utf-16be', 'utf-8'];
const FIELDS: Record<string, 'title' | 'artist' | 'album' | 'year'> = { TIT2: 'title', TPE1: 'artist', TALB: 'album', TYER: 'year', TDRC: 'year' };

export async function readId3(file: Blob): Promise<Tags> {
  const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (head.length < 10 || String.fromCharCode(head[0], head[1], head[2]) !== 'ID3' || head[3] < 3) return {};
  const v4 = head[3] === 4;
  const syncsafe = (b: Uint8Array, i: number) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
  const buf = new Uint8Array(await file.slice(10, 10 + syncsafe(head, 6)).arrayBuffer());
  const tags: Tags = {};

  for (let pos = 0; pos + 10 <= buf.length && buf[pos];) {
    const id = String.fromCharCode(...buf.subarray(pos, pos + 4));
    const size = v4 ? syncsafe(buf, pos + 4) : new DataView(buf.buffer).getUint32(pos + 4);
    const body = buf.subarray(pos + 10, pos + 10 + size);
    pos += 10 + size;
    if (!size) continue;

    if (FIELDS[id]) {
      const text = new TextDecoder(ENCODINGS[body[0]] ?? 'latin1').decode(body.subarray(1)).split('\0')[0].trim();
      if (text) tags[FIELDS[id]] = id === 'TDRC' ? text.slice(0, 4) : text;
    } else if (id === 'APIC') {
      const wide = body[0] === 1 || body[0] === 2;
      const mimeEnd = body.indexOf(0, 1);
      let i = mimeEnd + 2; // past the mime terminator and the picture type
      if (wide) { while (i + 1 < body.length && (body[i] || body[i + 1])) i += 2; i += 2; }
      else { while (i < body.length && body[i]) i++; i++; }
      tags.picture = { mime: new TextDecoder('latin1').decode(body.subarray(1, mimeEnd)) || 'image/jpeg', data: body.slice(i) };
    }
  }
  return tags;
}

/** "03 - Artist - Title.mp3" → { artist, title } */
export function fromFileName(name: string): { artist?: string; title: string } {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\s*\d{1,3}\s*[-.)]\s*/, '').trim();
  const [first, ...rest] = base.split(/\s+-\s+/);
  return rest.length ? { artist: first, title: rest.join(' - ') } : { title: base };
}
