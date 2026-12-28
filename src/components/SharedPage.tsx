import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Music, Play, Save } from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'wouter';
import { songPath } from '../lib/route.ts';
import { parseShared } from '../lib/share.ts';
import { db } from '../sources/db.ts';
import { fetchFromSource } from '../sources/fetchText.ts';
import { useSettings } from '../store/settings.ts';
import { currentLibrary, findShared, saveShared } from '../studio/draft.ts';
import type { LibraryItem } from '../types.ts';
import { SharedBy } from './SharedBy.tsx';

const main = 'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-bold text-on no-underline';
const second = 'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-line2 bg-surface2 px-5 text-sm font-semibold text-ink no-underline';

const onHash = (fn: () => void) => { window.addEventListener('hashchange', fn); return () => window.removeEventListener('hashchange', fn); };

// A song someone shared: builds it from the link, checks its lyrics, and offers to save it.
export default function SharedPage() {
  const theme = useSettings((s) => s.theme);
  const hash = useSyncExternalStore(onHash, () => location.hash);
  const shared = useMemo(() => parseShared(hash), [hash]);
  const existing = useMemo(() => shared && findShared(shared.item, currentLibrary()), [shared]);
  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);
  // A static text can only be one that ships with the app.
  const broken = !shared || (shared.item.source === 'static' && !existing);
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="mx-auto max-w-xl px-4 pt-5"><Link href="/" className="text-[28px] font-extrabold leading-none tracking-tight text-ink no-underline">Lernen<span className="text-en">stein</span></Link></header>
      <main className="mx-auto max-w-xl px-4 pb-12 pt-5">
        {broken ? (
          <section className="grid gap-4 rounded-2xl border border-line bg-surface p-5">
            <h1 className="m-0 text-xl font-bold">This link doesn't open a song</h1>
            <p className="m-0 text-muted">It may have been cut off when it was sent. Ask for the link again and copy all of it.</p>
            <Link href="/" className={second}>Go to the library</Link>
          </section>
        ) : <SharedSong key={hash} item={existing ?? shared.item} sharedBy={shared.sharedBy} saved={!!existing} />}
      </main>
    </div>
  );
}

function SharedSong({ item, sharedBy, saved }: { item: LibraryItem; sharedBy?: string; saved: boolean }) {
  const [, navigate] = useLocation();
  const { mode } = useSettings();
  const [error, setError] = useState('');
  const [noImage, setNoImage] = useState(false);
  const linkOnly = item.source === 'link';
  const lyrics = useQuery({
    queryKey: ['shared', item.lyricsUrl],
    queryFn: () => fetchFromSource(item),
    enabled: !saved && !linkOnly,
    staleTime: Infinity,
    retry: 2,
  });
  const lines = lyrics.data?.lines.length ?? 0;

  const save = async () => {
    const entry = saveShared({ item, sharedBy });
    if (!entry) { setError("Couldn't save: this browser's storage is full or turned off."); return; }
    // Sync points left over from a deleted song with the same slug would win over the shared ones.
    const { [entry.slug]: _, ...syncs } = useSettings.getState().syncs;
    useSettings.getState().set({ syncs });
    // Keep the lyrics that were just fetched; without this the song page fetches them again.
    if (lyrics.data) await db.texts.put({ ...lyrics.data, slug: entry.slug }).catch(() => {});
    navigate(linkOnly ? '/' : songPath({ slug: entry.slug, mode }));
  };

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="aspect-video bg-surface2">
        {item.youtubeId && !noImage
          ? <img src={`https://i.ytimg.com/vi/${item.youtubeId}/mqdefault.jpg`} alt="" onError={() => setNoImage(true)} className="size-full object-cover" />
          : <div className="grid size-full place-items-center text-faint"><Music size={40} /></div>}
      </div>
      <div className="grid gap-4 p-5">
        <div>
          {sharedBy && <p className="m-0 mb-2 text-sm text-muted"><SharedBy name={sharedBy} /></p>}
          <h1 className="m-0 break-words text-2xl font-bold leading-tight">{item.title}</h1>
          <p className="m-0 mt-1 break-words text-muted">{[item.by, item.level, item.genre].filter(Boolean).join(' · ')}</p>
        </div>
        {item.why_it_works && <p className="m-0 break-words text-sm">{item.why_it_works}</p>}
        {!saved && (
          <p role="status" className="m-0 text-sm text-muted">
            {linkOnly ? 'This entry only links to a page with the lyrics; it doesn\'t play in the app.'
              : lyrics.isPending ? 'Fetching the lyrics…'
                : lines ? `Lyrics found: ${lines} lines${lyrics.data!.synced ? ', timed to the song' : ', without timing'}.`
                  : 'The lyrics couldn\'t be loaded right now. You can still save the song and try again later.'}
          </p>
        )}
        {!item.youtubeId && !linkOnly && <p className="m-0 text-sm text-muted">There is no video with this one.</p>}
        <div className="flex flex-wrap gap-2">
          {saved
            ? linkOnly
              ? <Link href="/" className={main}>Open the library</Link>
              : <Link href={songPath({ slug: item.slug, mode })} className={main}><Play size={16} fill="currentColor" />Play</Link>
            : <button type="button" onClick={save} disabled={!linkOnly && lyrics.isPending} className={`${main} disabled:cursor-default disabled:opacity-50`}><Save size={16} />{linkOnly ? 'Save to my library' : 'Save and play'}</button>}
          {item.lyricsUrl && <a href={item.lyricsUrl} target="_blank" rel="noopener noreferrer nofollow" className={second}><ExternalLink size={15} />{new URL(item.lyricsUrl).hostname}</a>}
          {!saved && <Link href="/" className={second}>Not now</Link>}
        </div>
        <p className="m-0 text-xs text-muted">{saved ? 'This song is already in your library.' : 'Saved songs stay in this browser. You can delete them in the Studio.'}</p>
        {error && <p role="alert" className="m-0 text-sm text-en">{error}</p>}
      </div>
    </article>
  );
}
