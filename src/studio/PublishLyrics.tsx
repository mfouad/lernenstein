import { Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import YouTube, { type YouTubeEvent } from 'react-youtube';
import { ownText, sameLyrics } from '../sources/ownLyrics.ts';
import type { LibraryItem, RawLine } from '../types.ts';
import { readLength } from './TapSync.tsx';
import { clock, PUBLISH_API, seconds, type Track } from './publishTrack.ts';

const field = 'h-9 w-full rounded-[10px] border border-line2 bg-surface2 px-2.5 text-sm text-ink outline-none focus:border-accent';

// Puts own lyrics on LRCLIB, where everyone can fetch them, and then uses them
// from there. `lines` have the video's times. `onLength` is left out while another
// player is open, which then finds the length. Only in `npm run dev`.
export function PublishLyrics({ item, lines, length, onLength, onPublished }: { item: LibraryItem; lines: RawLine[]; length?: number; onLength?: (s: number) => void; onPublished: (lyricsUrl: string) => void }) {
  const [form, setForm] = useState({ trackName: item.title, artistName: item.by, albumName: item.title, length: length ? clock(length) : '' });
  const [open, setOpen] = useState(false);
  const [noLength, setNoLength] = useState(!item.youtubeId);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState(false);
  const stop = useRef<AbortController>(undefined);
  const latest = useRef(lines);
  latest.current = lines;
  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => { if (length) setForm((f) => ({ ...f, length: f.length || clock(length) })); }, [length]);

  const timed = lines.filter((l) => l.time != null).length;
  const duration = seconds(form.length);
  const missing = timed > 0 && timed < lines.length ? 'Time every line first, or none.'
    : ![form.trackName, form.artistName, form.albumName].every((v) => v.trim()) ? 'LRCLIB needs a title, an artist and an album.'
    : !duration ? noLength ? 'Add the length of the song, like 3:45.' : 'Reading the length from YouTube…' : '';

  const publish = async () => {
    const track: Track = {
      trackName: form.trackName, artistName: form.artistName, albumName: form.albumName, duration: duration!,
      plainLyrics: lines.map((l) => l.text).join('\n'), syncedLyrics: timed ? ownText(lines) : '',
    };
    const { signal } = (stop.current = new AbortController());
    setBusy(true);
    setFailed(false);
    setMsg('Looking whether LRCLIB has this song…');
    try {
      const query = new URLSearchParams({ track_name: track.trackName, artist_name: track.artistName, album_name: track.albumName, duration: String(track.duration) });
      const there = await fetch(`https://lrclib.net/api/get?${query}`, { signal });
      if (!there.ok && there.status !== 404) throw new Error('LRCLIB can\'t be reached right now');
      const ask = `${there.ok ? 'LRCLIB already has lyrics for this song. Yours would be shown to everyone instead of them.\n\n' : ''}Publish the lyrics of “${track.trackName}” by ${track.artistName} on LRCLIB?\n\nEveryone can see them, and they can't be deleted from here. Only publish lyrics you are allowed to publish.`;
      if (!confirm(ask)) { setMsg(''); return; }
      setMsg('Solving LRCLIB\'s puzzle against spam, then publishing. This usually takes under a minute…');
      const res = await fetch(PUBLISH_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(track), signal });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      if (data.id && sameLyrics(latest.current, lines)) onPublished(`https://lrclib.net/api/get/${data.id}`);
      else setMsg(data.id ? 'Published. You changed the lyrics in the meantime, so this song still uses your own.' : 'Published, but LRCLIB doesn\'t show it yet. Search for it with Prefill in a few minutes.');
    } catch (err) {
      if (signal.aborted) return;
      setFailed(true);
      setMsg(`Something went wrong: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const input = (key: keyof typeof form, label: string) => (
    <label className="grid gap-1 text-xs text-muted">{label}
      <input className={field} value={form[key]} disabled={busy} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );
  return (
    <details className="mt-4" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-semibold">Publish on LRCLIB <span className="font-normal text-muted">(so that visitors get these lyrics too)</span></summary>
      <div className="my-2 grid gap-2 sm:grid-cols-4">
        {input('trackName', 'Song title')}{input('artistName', 'Performed by')}{input('albumName', 'Album')}{input('length', 'Length')}
      </div>
      {/* The player is there only until it has said how long the video is. */}
      {open && !length && !noLength && onLength && (
        <div className="mb-2 h-[200px] w-[320px] overflow-hidden rounded-xl bg-black">
          <YouTube videoId={item.youtubeId!} className="size-full" iframeClassName="size-full" opts={{ playerVars: { playsinline: 1, rel: 0 } }}
            onReady={(e: YouTubeEvent) => { void readLength(e.target).then((s) => { if (s) onLength(s); else setNoLength(true); }); }} onError={() => setNoLength(true)} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={publish} disabled={busy || !!missing}
          className="flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-line2 bg-surface2 px-3 text-[13px] font-semibold text-ink disabled:cursor-default disabled:opacity-40"><Send size={15} />{busy ? 'Publishing…' : 'Publish'}</button>
        <p role="status" className={`m-0 min-w-0 flex-1 text-xs ${failed ? 'text-bad' : 'text-muted'}`}>{msg || missing}</p>
      </div>
    </details>
  );
}
