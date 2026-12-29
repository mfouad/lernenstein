import { useEffect } from 'react';
import { FullLine } from './components/FullLine.tsx';
import { Header } from './components/Header.tsx';
import { LyricsTable } from './components/LyricsTable.tsx';
import { PlayerCard } from './components/PlayerCard.tsx';
import { MyWordsCard } from './components/Sidebar.tsx';
import { noLyrics, RightsNote } from './components/Rights.tsx';
import { WriteMode } from './components/WriteMode.tsx';
import { useIsMobile } from './hooks/useIsMobile.ts';
import { useSong } from './hooks/useSong.ts';
import { PlayMode } from './mobile/MobileLayout.tsx';
import { persistStorage } from './sources/db.ts';
import { usePlayback } from './store/playback.ts';
import { useSettings } from './store/settings.ts';
import type { LibraryItem } from './types.ts';

// A song or poem in the mode that is open. `startLine` comes from the link.
export default function App({ library, item, startLine }: { library: LibraryItem[]; item: LibraryItem; startLine: number | null }) {
  const { theme, mode } = useSettings();
  const { analysis, loading, failed } = useSong(item);
  const song = analysis.data;
  const mobile = useIsMobile();

  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);
  useEffect(() => { persistStorage(); }, []);

  useEffect(() => {
    const line = startLine == null ? undefined : song?.lines[startLine];
    if (line) usePlayback.getState().set({ active: startLine!, pass: 0, startAt: line.time });
  }, [song, startLine]);

  // ← → step through lines.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!song || (e.target as HTMLElement).closest('input, textarea')) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const { active, goTo } = usePlayback.getState();
      const i = Math.max(0, Math.min(song.lines.length - 1, active + (e.key === 'ArrowRight' ? 1 : -1)));
      goTo(i, song.lines[i].time);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [song]);

  if (mobile) return <PlayMode item={item} song={song} loading={loading} failed={failed} />;

  return (
    <div className="min-h-screen bg-bg text-ink">
      <Header library={library} item={item} />
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-start gap-6 px-4 pb-12 pt-6 md:px-7">
        <main className="min-w-0 flex-[999_1_640px]">
          {loading && <Status>Loading lyrics…</Status>}
          {failed && (
            <Status>
              {noLyrics(item)}{' '}
              {item.source !== 'own' && item.lyricsUrl && <a className="text-accent underline" href={item.lyricsUrl} target="_blank" rel="noreferrer">Open the source</a>}
            </Status>
          )}
          {song && (mode === 'table' ? <LyricsTable song={song} /> : mode === 'write' ? <WriteMode key={song.slug} song={song} item={item} /> : <FullLine song={song} item={item} />)}
        </main>
        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
          <PlayerCard item={item} song={song} />
          <MyWordsCard song={song} />
          <RightsNote item={item} />
        </aside>
      </div>
    </div>
  );
}

function Status({ children }: { children: React.ReactNode }) {
  return <section className="rounded-2xl border border-line bg-surface p-10 text-muted">{children}</section>;
}
