import { RefreshCw, Search, Undo2 } from 'lucide-react';
import { useState } from 'react';
import type { LibraryItem } from '../types.ts';
import { LrcList } from './LrcList.tsx';
import { bestFirst, lrclibUrl, searchLrclib, type LrcResult } from './lookup.ts';

const btn = 'flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-line2 bg-surface2 px-3 text-[13px] font-semibold text-ink disabled:cursor-default disabled:opacity-40';
const field = 'h-9 min-w-40 flex-1 rounded-[10px] border border-line2 bg-surface px-2.5 text-sm text-ink outline-none focus:border-accent';

// Finds other lyrics for a song. The search starts from the song's own title and
// singer; changing them here changes only the search, not the song. The hits stay
// listed after a choice, to try one after the other.
export function LrcSearch({ item, onChoose, onRefetch, onBack, synced }: { item: LibraryItem; onChoose: (lyricsUrl: string) => void; onRefetch: () => Promise<void>; onBack?: () => void; synced: boolean }) {
  const [typedTitle, setTitle] = useState<string | null>(null); // null: as in the song
  const [typedBy, setBy] = useState<string | null>(null);
  const [results, setResults] = useState<LrcResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const title = typedTitle ?? (item.title === 'Untitled' ? '' : item.title);
  const by = typedBy ?? item.by;
  const query = `${by} ${title}`.trim();

  const run = async (task: () => Promise<string>) => {
    setBusy(true);
    setMsg('');
    try { setMsg(await task()); } catch (err) { setMsg(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  };
  const search = () => run(async () => {
    setResults([]);
    const found = bestFirst(await searchLrclib(query), title.trim());
    setResults(found);
    return found.length ? 'Click a result to try it, then another to compare. “Time to video” plays it with the video.' : 'Nothing found. Try fewer words, or leave out the singer.';
  });
  const refetch = () => run(async () => { await onRefetch(); return 'Fetched again from LRCLIB.'; });

  return (
    <form role="search" aria-label="Lyrics on LRCLIB" className="mb-3 rounded-[10px] border border-line2 bg-surface2 p-3" onSubmit={(e) => { e.preventDefault(); if (query && !busy) search(); }}>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Song to search for" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
        <input aria-label="Singer to search for" placeholder="Singer" value={by} onChange={(e) => setBy(e.target.value)} className={field} />
        <button type="submit" className={btn} disabled={busy || !query}><Search size={15} />Search LRCLIB</button>
        {item.source === 'lrclib' && item.lyricsUrl && (
          <button type="button" className={btn} onClick={refetch} disabled={busy} title="Loads the same lyrics again, in case they changed on LRCLIB"><RefreshCw size={15} />Fetch again</button>
        )}
        {onBack && <button type="button" className={btn} onClick={onBack} title="The lyrics and sync points from before you tried others"><Undo2 size={15} />Back to the first lyrics</button>}
      </div>
      {(busy || msg) && <p role="status" className="mb-0 mt-2 text-sm text-muted">{busy ? 'Asking LRCLIB…' : msg}</p>}
      {onBack && synced && <p className="mb-0 mt-2 text-xs text-en">The sync points were made for the first lyrics and may not fit these.</p>}
      <LrcList results={results} chosen={item.lyricsUrl} onChoose={(r) => onChoose(lrclibUrl(r.id))} />
    </form>
  );
}
