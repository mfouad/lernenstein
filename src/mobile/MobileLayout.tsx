import { Bookmark, ChevronLeft, CircleHelp, ExternalLink, Languages, LayoutGrid, Music, PenLine, Rows3, Search, SlidersHorizontal, TextQuote } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { CopyLink } from '../components/CopyLink.tsx';
import { FavouriteButton, favouritesOf } from '../components/Favourite.tsx';
import { GenreIcon } from '../components/GenreIcon.tsx';
import { GenreLevel } from '../components/GenreLevel.tsx';
import { FullLine } from '../components/FullLine.tsx';
import { MineFilter, MineNote } from '../components/Mine.tsx';
import { LyricsTable } from '../components/LyricsTable.tsx';
import { PitchCarousel } from '../components/PitchCarousel.tsx';
import { PlayerCard } from '../components/PlayerCard.tsx';
import { MyWordsCard } from '../components/Sidebar.tsx';
import { ScoreBar } from '../components/ScoreBar.tsx';
import { WriteMode } from '../components/WriteMode.tsx';
import { useSong } from '../hooks/useSong.ts';
import { noLyrics, ReportLink, RightsNote } from '../components/Rights.tsx';
import { openSong, songPath, studioHref } from '../lib/route.ts';
import { groupLibrary, groupTitle } from '../lib/groupLibrary.ts';
import { preloadYouTube } from '../lib/youtube.ts';
import { persistStorage } from '../sources/db.ts';
import { ShareButton } from '../studio/ShareButton.tsx';
import { currentLibrary, isLocalOnly } from '../studio/draft.ts';
import { usePlayback } from '../store/playback.ts';
import { useSettings, type GrammarStyle, type Mode } from '../store/settings.ts';
import type { AnalyzedSong, LibraryItem } from '../types.ts';

// The phone layout (below the md breakpoint, see useIsMobile) has two modes.
// Nav mode: Library, Words and Settings behind a bottom tab bar. Play mode:
// the song and nothing else, with a way back at the top; picking a song in the
// library asks how to practise it, then opens its address (see SongPage).
type Tab = 'library' | 'words' | 'settings';

const TABS: [Tab, string, typeof LayoutGrid][] = [
  ['library', 'Library', LayoutGrid],
  ['words', 'Words', Bookmark],
  ['settings', 'Settings', SlidersHorizontal],
];

export function MobileHome() {
  const { slug, theme } = useSettings();
  const library = useMemo(currentLibrary, []);
  const item = library.find((i) => i.slug === slug && i.source !== 'link') ?? library[0]; // the last song, for the Words tab
  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);
  useEffect(() => { persistStorage(); }, []);
  const [tab, setTab] = useState<Tab>('library');
  const [picking, setPicking] = useState<LibraryItem | null>(null);

  const open = (i: LibraryItem) => {
    if (i.source === 'link') { if (i.lyricsUrl) window.open(i.lyricsUrl, '_blank', 'noopener'); return; }
    if (i.youtubeId) preloadYouTube(); // the video comes next, after the mode is picked
    setPicking(i);
  };

  return (
    <div className="min-h-dvh overflow-x-clip bg-bg text-ink">
      <header className="px-4 pb-1 pt-4">
        <button type="button" aria-label="Lernenstein, to the library" onClick={() => { setTab('library'); scrollTo(0, 0); }}
          className="cursor-pointer bg-transparent p-0 text-2xl font-extrabold leading-none tracking-tight text-ink">Lernen<span className="text-en">stein</span></button>
      </header>
      <main className="px-4 pb-28 pt-3">
        {tab === 'library' && <><MobileLibrary library={library} current={item.slug} onOpen={open} /><div className="mt-6"><RightsNote /></div></>}
        {tab === 'words' && <WordsTab item={item} />}
        {tab === 'settings' && <SettingsTab />}
      </main>
      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); scrollTo(0, 0); }}
            className={`flex h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${tab === id ? 'text-accent' : 'text-muted'}`}>
            <Icon size={21} />{label}
          </button>
        ))}
      </nav>
      {picking && <ModeSheet item={picking} onStart={(mode) => openSong({ slug: picking.slug, mode })} onClose={() => setPicking(null)} />}
    </div>
  );
}

// The song is only loaded and analysed when this tab is open.
function WordsTab({ item }: { item: LibraryItem }) {
  return <MyWordsCard song={useSong(item).analysis.data} />;
}

// Play mode: score row, video (20% of the screen, never under 200px tall), the
// line, and in the quiz the options. The only controls are the switches for the
// English at the top; the video has YouTube's own.
export function PlayMode({ item, song, loading, failed }: { item: LibraryItem; song: AnalyzedSong | undefined; loading: boolean; failed: boolean }) {
  const [, navigate] = useLocation();
  const onBack = () => navigate('/');
  const { mode, hideTranslation, showLines, set } = useSettings();
  const active = usePlayback((s) => s.active);
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg text-ink">
      <div className="flex h-12 shrink-0 items-center gap-1 px-2 pt-[env(safe-area-inset-top)] box-content">
        <button type="button" aria-label="Back" onClick={onBack} className="grid size-10 cursor-pointer place-items-center rounded-xl text-ink"><ChevronLeft size={26} /></button>
        {song && (mode === 'quiz' || mode === 'write') && <ScoreBar song={song} item={item} mode={mode} bare />}
        <div className="flex-1" />
        {/* Write mode has its own switches, next to the field. */}
        {mode !== 'write' && (
          <button type="button" aria-label="Word meanings" aria-pressed={!hideTranslation} onClick={() => set({ hideTranslation: !hideTranslation })}
            className={`grid size-10 cursor-pointer place-items-center rounded-xl ${hideTranslation ? 'text-faint' : 'text-accent'}`}><Languages size={20} /></button>
        )}
        {(mode === 'line' || mode === 'table') && (
          <button type="button" aria-label="Line translation" aria-pressed={showLines} onClick={() => set({ showLines: !showLines })}
            className={`grid size-10 cursor-pointer place-items-center rounded-xl ${showLines ? 'text-accent' : 'text-faint'}`}><TextQuote size={20} /></button>
        )}
        <FavouriteButton item={item} size={20} className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl text-muted" />
        {/* The quiz's bar is full with the score; the song's link is in the ModeSheet too. */}
        {mode !== 'quiz' && (isLocalOnly(item)
          ? <ShareButton item={item} size={20} className="grid size-10 cursor-pointer place-items-center rounded-xl text-muted" />
          : <CopyLink size={20} className="grid size-10 cursor-pointer place-items-center rounded-xl text-muted" />)}
        {song && <span className="whitespace-nowrap pr-2 font-mono text-xs text-faint">{active + 1} / {song.lines.length}</span>}
      </div>
      <PlayerCard item={item} song={song} bare />
      {loading && <Status>Loading lyrics…</Status>}
      {failed && <Status>{noLyrics(item)}</Status>}
      {song && (mode === 'table'
        ? <div className="min-h-0 flex-1 overflow-auto px-3 pb-3 pt-2"><LyricsTable song={song} /></div>
        : mode === 'write' ? <WriteMode key={song.slug} song={song} item={item} bare />
        : <FullLine song={song} item={item} bare onExit={onBack} />)}
    </div>
  );
}

function MobileLibrary({ library, current, onOpen }: { library: LibraryItem[]; current: string; onOpen: (i: LibraryItem) => void }) {
  const [query, setQuery] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const mine = library.filter(isLocalOnly).length;
  const q = query.toLowerCase();
  const shown = library.filter((i) => (!q || `${i.title} ${i.by}`.toLowerCase().includes(q)) && (!onlyMine || isLocalOnly(i)));
  const top = favouritesOf(shown, useSettings((s) => s.favourites)); // they stay in their own group too
  const { songs, poems } = groupLibrary(shown, 'genre');
  const section = (name: string, list: LibraryItem[], within?: string, genre?: boolean) => {
    const Heading = within ? 'h3' : 'h2';
    return (
      <section key={name} aria-label={within ? `${within}: ${name}` : name} className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <Heading className={`m-0 mt-1 flex items-center gap-2 font-bold ${within ? 'text-sm' : 'text-base'}`}>{genre && <GenreIcon genre={name} size={18} />}{groupTitle(name)} <span className="font-mono text-xs font-normal text-muted">{list.length}</span></Heading>
        <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0">
          {list.map((i) => (
            <li key={i.slug} className="relative">
              <button type="button" onClick={() => onOpen(i)} disabled={i.source === 'link' && !i.lyricsUrl}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl border bg-surface p-2.5 pr-14 text-left disabled:opacity-50 ${i.slug === current ? 'border-accent' : 'border-line'}`}>
                <Thumb item={i} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{i.title}</span>
                  <span className="block truncate text-sm text-muted">{i.by || '—'}</span>
                  <GenreLevel item={i} className="mt-1.5" />
                  <MineNote item={i} plain />
                </span>
                {i.source === 'link' && <ExternalLink size={15} className="shrink-0 text-muted" />}
              </button>
              <FavouriteButton item={i} size={20} className="absolute right-1.5 top-1/2 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-xl text-muted" />
            </li>
          ))}
        </ul>
      </section>
    );
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <PitchCarousel />
      <label className="flex h-11 items-center gap-2 rounded-xl border border-line2 bg-surface2 px-3 text-muted">
        <Search size={16} />
        <input aria-label="Search the library" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none" />
      </label>
      <MineFilter count={mine} on={onlyMine} onChange={setOnlyMine} className="h-11 justify-center rounded-xl px-3 text-sm" />
      {songs.length + poems.length === 0 && <p className="m-0 text-muted">Nothing matches.</p>}
      {top.length > 0 && section('Favourites', top)}
      {songs.map(([name, list]) => section(name, list, undefined, true))}
      {poems.length > 0 && (
        <section aria-label="Poems" className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line2 pt-4">
          <h2 className="m-0 flex items-center gap-2 text-xl font-extrabold tracking-tight"><GenreIcon genre="Poems" size={20} />Poems</h2>
          {poems.map(([name, list]) => section(name, list, 'Poems'))}
        </section>
      )}
    </div>
  );
}

function Thumb({ item }: { item: LibraryItem }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="grid h-12 w-[86px] shrink-0 place-items-center overflow-hidden rounded-lg bg-surface2 text-faint">
      {item.youtubeId && !broken
        ? <img src={`https://i.ytimg.com/vi/${item.youtubeId}/mqdefault.jpg`} alt="" loading="lazy" onError={() => setBroken(true)} className="size-full object-cover" />
        : <Music size={20} />}
    </span>
  );
}

// "How do you want to practise this?" — the step between the library and play mode.
function ModeSheet({ item, onStart, onClose }: { item: LibraryItem; onStart: (mode: Mode) => void; onClose: () => void }) {
  const icon = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-line2 bg-surface2 text-ink';
  const choice = 'flex h-16 w-full cursor-pointer items-center gap-3 rounded-2xl border border-line2 bg-surface2 px-4 text-left';
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" role="dialog" aria-modal="true" aria-label="Choose how to practise" onClick={onClose}>
      <div className="w-full rounded-t-3xl border-t border-line2 bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-bold">{item.title}</div>
            <div className="truncate text-sm text-muted">{item.by}</div>
          </div>
          {isLocalOnly(item)
            ? <ShareButton item={item} size={18} className={icon} />
            : <CopyLink path={songPath({ slug: item.slug, mode: 'line' })} size={18} label={`Copy a link to ${item.title}`} className={icon} />}
        </div>
        <div className="grid gap-2.5">
          <button type="button" onClick={() => onStart('quiz')} className={choice}><CircleHelp size={20} className="text-accent" /><span className="font-semibold">Quiz</span></button>
          <button type="button" onClick={() => onStart('write')} className={choice}><PenLine size={20} className="text-accent" /><span className="font-semibold">Write from memory</span></button>
          <button type="button" onClick={() => onStart('line')} className={choice}><TextQuote size={20} className="text-accent" /><span className="font-semibold">Line by line</span></button>
          <button type="button" onClick={() => onStart('table')} className={choice}><Rows3 size={20} className="text-accent" /><span className="font-semibold">Full lyrics</span></button>
          {isLocalOnly(item) && <Link href={studioHref(item.slug)} className="py-1 text-center text-sm text-accent underline">Edit or delete in the Studio</Link>}
          <ReportLink item={item} className="justify-self-center py-1 text-sm" />
        </div>
      </div>
    </div>
  );
}

function SettingsTab() {
  const { gstyle, theme, speed, repeat, pause, set } = useSettings();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <section className="grid gap-4 rounded-2xl border border-line bg-surface p-4">
        <span className="eyebrow">Display</span>
        <Segmented showLabel label="Grammar style" value={gstyle} onChange={(v) => set({ gstyle: v as GrammarStyle })}
          options={[['plain', 'Plain'], ['grammar', 'Grammar']]} />
        <Segmented showLabel label="Theme" value={theme} onChange={(v) => set({ theme: v as 'dark' | 'light' })} options={[['dark', 'Dark'], ['light', 'Light']]} />
      </section>
      <section className="grid gap-4 rounded-2xl border border-line bg-surface p-4">
        <span className="eyebrow">Playback</span>
        <Segmented showLabel label="Speed" value={String(speed)} onChange={(v) => set({ speed: Number(v) as typeof speed })}
          options={[['0.7', '0.7x'], ['0.8', '0.8x'], ['0.9', '0.9x'], ['1', '1x']]} />
        <Segmented showLabel label="Repeat each line (not in quiz or write)" value={String(repeat)} onChange={(v) => set({ repeat: Number(v) as typeof repeat })}
          options={[['0', 'Off'], ['1', '1×'], ['2', '2×'], ['3', '3×']]} />
        <Segmented showLabel label="Pause after each line (not in quiz or write)" value={String(pause)} onChange={(v) => set({ pause: Number(v) as typeof pause })}
          options={[['0', 'Off'], ['2', '2s'], ['5', '5s'], ['10', '10s']]} />
      </section>
    </div>
  );
}

// Big, thumb-sized choice buttons.
function Segmented<T extends string>({ label, value, onChange, options, showLabel }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][]; showLabel?: boolean }) {
  return (
    <div>
      {showLabel && <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-faint">{label}</div>}
      <div role="group" aria-label={label} className="flex overflow-hidden rounded-xl border border-line2">
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
            className={`h-11 flex-1 cursor-pointer px-2 text-sm font-semibold ${value === v ? 'bg-accent text-bg' : 'bg-surface2 text-muted'}`}>{text}</button>
        ))}
      </div>
    </div>
  );
}

function Status({ children }: { children: ReactNode }) {
  return <p className="m-0 px-4 py-6 text-muted">{children}</p>;
}
