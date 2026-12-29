import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Timer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isLocal } from '../lib/route.ts';
import { lineToVideo } from '../lib/sync.ts';
import { db, type CachedText } from '../sources/db.ts';
import { fetchFromSource, loadText } from '../sources/fetchText.ts';
import { newOwnId, ownText, parseOwn, readOwn, sameLyrics, saveOwn } from '../sources/ownLyrics.ts';
import { useSettings } from '../store/settings.ts';
import type { LibraryItem, RawLine } from '../types.ts';
import { LrcSearch } from './LrcSearch.tsx';
import { PublishLyrics } from './PublishLyrics.tsx';
import { TapSync } from './TapSync.tsx';

const NAMES: Partial<Record<LibraryItem['source'], string>> = { lrclib: 'LRCLIB', wikisource: 'Wikisource' };
type Lyrics = Pick<CachedText, 'lines' | 'from'> & { original?: RawLine[] }; // of an own copy: the text it was made from

async function lyricsOf(item: LibraryItem): Promise<Lyrics> {
  if (item.source === 'own') {
    const own = await readOwn(item.lyricsUrl!);
    if (!own) return { lines: [] };
    // Copies from before "from" was stored: the fetched text is still on the device.
    const fetched = await db.texts.get(item.slug);
    const from = own.from ?? (fetched && fetched.source !== 'own' ? { source: fetched.source, lyricsUrl: fetched.url } : undefined);
    const original = from && (await loadText({ ...item, ...from }).catch(() => null))?.lines;
    return { lines: own.lines, from, original };
  }
  if (item.source !== 'static') return { lines: (await loadText(item)).lines };
  const res = await fetch(`${import.meta.env.BASE_URL}pd/${item.slug}.json`);
  const file = await res.json().catch(() => null); // no such file: the app's start page
  if (!file) throw new Error(`there is no public/pd/${item.slug}.json`);
  return { lines: file.song.lines };
}

// The song's lyrics in one text box. Changing fetched lyrics makes a copy of
// one's own; timing them only makes sync points and leaves the text alone.
export function LyricsSection({ item, patch, children }: { item: LibraryItem; patch: (p: Partial<LibraryItem>, unasked?: boolean) => void; children: React.ReactNode }) {
  const queries = useQueryClient();
  const [timing, setTiming] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [fetches, setFetches] = useState(0); // a new fetch replaces the text in the box
  const [length, setLength] = useState<{ video: string; s: number }>();
  const own = item.source === 'own' && !!item.lyricsUrl;
  const device = useSettings((s) => s.syncs[item.slug]);
  const points = device ?? item.sync ?? [];

  // A link that is being typed isn't fetched at every key.
  const wanted = `${item.source} ${item.source === 'static' ? item.slug : item.lyricsUrl ?? ''}`;
  const [settled, setSettled] = useState(wanted);
  useEffect(() => { const id = setTimeout(() => setSettled(wanted), 500); return () => clearTimeout(id); }, [wanted]);
  const has = item.source === 'static' || (item.source !== 'link' && !!item.lyricsUrl);
  const { data, error } = useQuery({ queryKey: ['lyrics', wanted], queryFn: () => lyricsOf(item), enabled: has && (own || settled === wanted), retry: 1, staleTime: Infinity });
  const lines = data?.lines ?? (!has || error ? [] : undefined);

  // An own copy that is no different from the original isn't needed.
  useEffect(() => {
    if (own && data?.from && data.original && sameLyrics(data.lines, data.original)) patch(data.from, true);
  }, [own, data]);

  // The box stays the same one while its text turns into an own copy.
  const copy = useRef({ of: '', id: '' });
  const box = copy.current.id && wanted === `own ${copy.current.id}` ? copy.current.of : wanted;
  const save = (next: RawLine[]) => {
    let id = item.lyricsUrl!;
    let from = data?.from;
    let original = data?.original;
    if (!own) {
      if (has && lines && sameLyrics(next, lines)) return; // only a space, or typed and taken back
      original = has ? lines : undefined;
      if (copy.current.of !== wanted) copy.current = { of: wanted, id: newOwnId() };
      id = copy.current.id;
      if (has) from = { source: item.source, lyricsUrl: item.lyricsUrl };
    }
    queries.setQueryData(['lyrics', `own ${id}`], { lines: next, from, original });
    saveOwn(id, next, from).then(() => {
      setBlocked(false);
      queries.removeQueries({ queryKey: ['text', item.slug] });
      queries.invalidateQueries({ queryKey: ['notOnDisk'] });
    }).catch(() => setBlocked(true));
    if (!own) patch({ source: 'own', lyricsUrl: id });
  };
  // Every tap on fetched lyrics makes a sync point (the line's time = the video's
  // time); lines without one follow the points around them.
  const savePoints = (next: RawLine[]) => {
    patch({ sync: next.flatMap((l, i) => (l.time == null ? [] : [{ line: lines![i].time!, video: l.time }])) });
  };

  // loadText() gives the copy on the device first; this waits for the source.
  const refetch = async () => {
    const fresh = await fetchFromSource(item);
    await db.texts.put(fresh);
    queries.setQueryData(['lyrics', wanted], { lines: fresh.lines });
    for (const key of ['text', 'analysis']) queries.removeQueries({ queryKey: [key, item.slug] });
    setFetches((n) => n + 1);
  };

  // Several versions can be tried, also with the video open. The lyrics from before
  // the first try, with their sync points, are one click away.
  const [before, setBefore] = useState<Pick<LibraryItem, 'source' | 'lyricsUrl' | 'sync'>>();
  const trying = !!before && before.lyricsUrl !== item.lyricsUrl;
  const choose = (lyricsUrl: string) => {
    if (lyricsUrl === item.lyricsUrl) return;
    if (lyricsUrl === before?.lyricsUrl) return patch(before);
    if (!trying) setBefore(item.lyricsUrl ? { source: item.source, lyricsUrl: item.lyricsUrl, sync: points.length ? points : undefined } : undefined);
    patch({ source: 'lrclib', lyricsUrl });
  };

  const fixed = item.source === 'static';
  const timed = lines?.filter((l) => l.time != null).length ?? 0;
  const why = !item.youtubeId ? 'Add a YouTube link first' : !lines?.length ? 'Add the lyrics first' : undefined;
  // The lines that have a sync point. One set in the app can be between two lines:
  // it then counts for the nearest, so that it can be seen and removed.
  const synced = new Set(points.map((p) => (lines ?? []).reduce((best, l, i, all) => (Math.abs((l.time ?? 0) - p.line) < Math.abs((all[best].time ?? 0) - p.line) ? i : best), 0)));
  return (
    <section aria-label="Lyrics" className="mt-4 rounded-2xl border border-line bg-surface p-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-lg font-bold">Lyrics</h2>
          <p role="status" className={`m-0 text-xs ${blocked || error ? 'text-bad' : 'text-muted'}`}>
            {blocked ? 'Not saved: this browser is out of storage or blocks it.'
              : error ? `The lyrics could not be loaded: ${error.message}`
              : !lines ? 'Loading…'
              : !lines.length ? 'Paste or type them below, one sung line per line.'
              : <>
                  {`${lines.length} lines, ${timed === 0 ? 'not timed yet' : timed === lines.length ? 'all timed' : `${timed} timed`}`}
                  {own ? ` · your own, saved ${isLocal ? 'on this computer (not shown to visitors)' : 'in this browser'}` : NAMES[item.source] && ` · from ${NAMES[item.source]}`}
                  {own && data?.from && <> · <button type="button" className="cursor-pointer bg-transparent p-0 text-accent underline" onClick={() => patch(data.from!)}>back to {NAMES[data.from.source] ?? 'the original'}</button></>}
                </>}
          </p>
        </div>
        {!fixed && (
          <button type="button" onClick={() => setTiming(!timing)} disabled={!timing && !!why} title={why}
            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] bg-accent px-4 text-sm font-bold text-on disabled:cursor-default disabled:opacity-40">
            {timing ? <><Check size={16} />Done</> : <><Timer size={16} />Time to video</>}
          </button>
        )}
      </div>
      {item.kind === 'song' && !fixed && (
        <LrcSearch item={item} onRefetch={refetch} onChoose={choose} onBack={trying ? () => patch(before) : undefined} synced={points.length > 0} />
      )}
      {!lines ? null
        : timing && item.youtubeId && lines.length ? (own || timed < lines.length
          ? <TapSync key={`${box} ${fetches}`} onLength={(s) => setLength({ video: item.youtubeId!, s })} videoId={item.youtubeId} lines={lines} points={points} onChange={save} />
          : <TapSync key={`${box} ${fetches}`} onLength={(s) => setLength({ video: item.youtubeId!, s })} videoId={item.youtubeId} lines={lines.map((l, i) => ({ ...l, time: synced.has(i) ? Math.round(lineToVideo(l.time!, points) * 100) / 100 : null }))} points={[]}
              guess={lines.map((l) => lineToVideo(l.time!, points))} onChange={savePoints} />)
        : <TextBox key={`${box} ${fetches}`} lines={lines} readOnly={fixed} wait={own ? 400 : 0} onSave={save} />}
      {import.meta.env.DEV && isLocal && own && !!lines?.length && (
        <PublishLyrics key={`${item.lyricsUrl} ${item.youtubeId}`} item={item} length={length?.video === item.youtubeId ? length?.s : undefined}
          onLength={timing ? undefined : (s) => setLength({ video: item.youtubeId!, s })}
          lines={lines.map((l) => (l.time == null ? l : { ...l, time: Math.max(0, lineToVideo(l.time, points)) }))}
          onPublished={(lyricsUrl) => { setTiming(false); patch({ source: 'lrclib', lyricsUrl, sync: undefined }, true); }} />
      )}
      {children}
    </section>
  );
}

// Saves while you type, and when you leave.
function TextBox({ lines, readOnly, wait, onSave }: { lines: RawLine[]; readOnly: boolean; wait: number; onSave: (lines: RawLine[]) => void }) {
  const [text, setText] = useState(() => ownText(lines));
  const pending = useRef<RawLine[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = useRef(() => {});
  flush.current = () => {
    clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    if (next) onSave(next);
  };
  useEffect(() => {
    const leave = () => flush.current();
    addEventListener('pagehide', leave);
    return () => { removeEventListener('pagehide', leave); leave(); };
  }, []);
  const change = (next: string) => {
    setText(next);
    pending.current = parseOwn(next);
    clearTimeout(timer.current);
    if (wait) timer.current = setTimeout(() => flush.current(), wait); else flush.current();
  };
  return (
    <textarea aria-label="Lyrics text" value={text} readOnly={readOnly} onChange={(e) => change(e.target.value)} onBlur={() => flush.current()} spellCheck={false} lang="de"
      placeholder={'Ich gehe heute in den Park\nKommst du mit?'}
      className="h-80 w-full rounded-[10px] border border-line2 bg-surface2 px-3 py-2 text-[15px] leading-7 text-ink outline-none focus:border-accent" />
  );
}
