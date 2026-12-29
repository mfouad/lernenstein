import * as ToggleGroup from '@radix-ui/react-toggle-group';
import { ExternalLink, Moon, Music, Pencil, Play, Plus, Sun } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PitchCarousel } from './PitchCarousel.tsx';
import { Link, useLocation } from 'wouter';
import { songPath, studioHref } from '../lib/route.ts';
import { addDraftItem, canEdit, currentLibrary, isLocalOnly } from '../studio/draft.ts';
import { ShareButton } from '../studio/ShareButton.tsx';
import { CopyLink } from './CopyLink.tsx';
import { FavouriteButton, favouritesOf } from './Favourite.tsx';
import { MineFilter, MineNote } from './Mine.tsx';
import { useSettings } from '../store/settings.ts';
import type { LibraryItem } from '../types.ts';
import { RightsNote } from './Rights.tsx';
import { GenreIcon } from './GenreIcon.tsx';
import { GenreLevel } from './GenreLevel.tsx';
import { groupLibrary, groupTitle, type Group } from '../lib/groupLibrary.ts';

const GROUPS: [Group, string][] = [['level', 'Level'], ['genre', 'Genre']];

export default function LibraryPage() {
  const { theme, favourites, set } = useSettings();
  const [group, setGroup] = useState<Group>('genre');
  const [query, setQuery] = useState('');
  const items = useMemo(currentLibrary, []);
  const mine = useMemo(() => items.filter(isLocalOnly).length, [items]);
  const [onlyMine, setOnlyMine] = useState(false);
  const [, navigate] = useLocation();

  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);

  const { top, songs, poems } = useMemo(() => {
    const q = query.toLowerCase();
    const shown = items.filter((i) => (!q || `${i.title} ${i.by}`.toLowerCase().includes(q)) && (!onlyMine || isLocalOnly(i)));
    return { top: favouritesOf(shown, favourites), ...groupLibrary(shown, group) }; // favourites stay in their own group too
  }, [items, group, query, onlyMine, favourites]);

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-4 py-3.5 md:px-7">
          <Link href="/" className="text-[28px] font-extrabold leading-none tracking-tight text-ink no-underline">Lernen<span className="text-en">stein</span></Link>
          <span className="font-mono text-sm font-semibold uppercase tracking-widest text-faint">Library</span>
          <div className="flex-1" />
          {(['song', 'poem'] as const).map((kind) => (
            <button key={kind} type="button" onClick={() => { navigate(studioHref(addDraftItem(kind))); }}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-line2 bg-surface2 px-3 text-[13px] font-semibold text-ink">
              <Plus size={15} />Add {kind}
            </button>
          ))}
          <MineFilter count={mine} on={onlyMine} onChange={setOnlyMine} className="h-9 rounded-[10px] px-3 text-[13px]" />
          <input aria-label="Search the library" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)}
            className="h-9 w-48 rounded-[10px] border border-line2 bg-surface2 px-2.5 text-sm text-ink outline-none focus:border-accent" />
          <ToggleGroup.Root type="single" value={group} onValueChange={(v) => v && setGroup(v as Group)} aria-label="Group songs by"
            className="flex items-center gap-0.5 rounded-[10px] border border-line bg-surface p-[3px]">
            <span className="px-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-faint">Group songs</span>
            {GROUPS.map(([v, l]) => (
              <ToggleGroup.Item key={v} value={v} className="cursor-pointer rounded-[7px] px-3 py-1.5 text-[13px] font-medium text-muted data-[state=on]:bg-surface2 data-[state=on]:text-ink">{l}</ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>
          <button type="button" aria-label={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })}
            className="grid size-9 cursor-pointer place-items-center rounded-[10px] border border-line2 bg-surface2 text-ink">
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-[1440px] px-4 pb-12 pt-6 md:px-7">
        <PitchCarousel />
        {songs.length + poems.length === 0 && <p className="text-muted">Nothing matches.</p>}
        {top.length > 0 && <Section name="Favourites" list={top} />}
        {songs.map(([name, list]) => <Section key={name} name={name} list={list} genre={group === 'genre'} />)}
        {poems.length > 0 && (
          <section aria-label="Poems" className="mt-10 border-t border-line2 pt-6">
            <h2 className="mb-4 mt-0 flex items-center gap-2 text-2xl font-extrabold tracking-tight"><GenreIcon genre="Poems" size={24} />Poems <Count n={poems.reduce((n, [, list]) => n + list.length, 0)} /></h2>
            {poems.map(([name, list]) => <Section key={name} name={name} list={list} within="Poems" />)}
          </section>
        )}
        <footer className="border-t border-line pt-4"><RightsNote /></footer>
      </main>
    </div>
  );
}

const Count = ({ n }: { n: number }) => <span className="font-mono text-xs font-normal tracking-normal text-muted">{n}</span>;

function Section({ name, list, within, genre }: { name: string; list: LibraryItem[]; within?: string; genre?: boolean }) {
  const Heading = within ? 'h3' : 'h2';
  return (
    <section className="mb-8" aria-label={within ? `${within}: ${name}` : name}>
      <Heading className={`mb-3 mt-0 flex items-center gap-2 font-bold ${within ? 'text-base' : 'text-lg'}`}>{genre && <GenreIcon genre={name} size={20} />}{groupTitle(name)} <Count n={list.length} /></Heading>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4 p-0">
        {list.map((i) => <Card key={i.slug} item={i} />)}
      </ul>
    </section>
  );
}

// Songs open in the mode used last.
function Card({ item }: { item: LibraryItem }) {
  const last = useSettings();
  const [broken, setBroken] = useState(false);
  const linkOnly = item.source === 'link';
  const main = 'flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-accent text-[13px] font-bold text-on no-underline';
  const icon = 'grid size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] border border-line2 bg-surface2 text-ink';
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="aspect-video bg-surface2">
        {item.youtubeId && !broken ? (
          <img src={`https://i.ytimg.com/vi/${item.youtubeId}/mqdefault.jpg`} alt="" loading="lazy" onError={() => setBroken(true)} className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center text-faint"><Music size={32} /></div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-3">
        <div className="flex items-start gap-1">
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold" title={item.title}>{item.title}</div>
            <div className="truncate text-sm text-muted">{item.by || '—'}</div>
            <MineNote item={item} />
          </div>
          <FavouriteButton item={item} size={18} className="-mr-1.5 -mt-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] text-muted hover:bg-surface2 hover:text-ink" />
        </div>
        <GenreLevel item={item} className="mt-auto" />
        <div className="flex gap-2">
          {linkOnly
            ? <a href={item.lyricsUrl ?? undefined} target="_blank" rel="noopener noreferrer" aria-label={`Open ${item.title}`} className={`${main} ${item.lyricsUrl ? '' : 'opacity-40'}`}><ExternalLink size={14} />Open</a>
            : <Link href={songPath({ slug: item.slug, mode: last.mode })} aria-label={`Play ${item.title}`} className={main}><Play size={14} fill="currentColor" />Play</Link>}
          {canEdit(item) && <Link href={studioHref(item.slug)} aria-label={`Edit ${item.title}`}
            className="flex h-9 items-center gap-1.5 rounded-[10px] border border-line2 bg-surface2 px-3 text-[13px] font-semibold text-ink no-underline">
            <Pencil size={14} />Edit
          </Link>}
          {isLocalOnly(item)
            ? <ShareButton item={item} size={14} className={icon} />
            : !linkOnly && <CopyLink path={songPath({ slug: item.slug, mode: 'line' })} size={14} label={`Copy a link to ${item.title}`} className={icon} />}
        </div>
      </div>
    </li>
  );
}
