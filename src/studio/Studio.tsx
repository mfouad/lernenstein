import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Copy, Download, ExternalLink, Play, Plus, RotateCcw, Save, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadLibrary, type RawLibrary } from '../data/library.ts';
import { GENRES, LEVELS } from '../data/categories.ts';
import { Link } from 'wouter';
import { navigate } from 'wouter/use-browser-location';
import { downloadJson } from '../lib/download.ts';
import { isLocal, openSong, songPath, studioHref } from '../lib/route.ts';
import { isSlug, slugify } from '../lib/slug.ts';
import { addPoint, type SyncPoint } from '../lib/sync.ts';
import { useSettings } from '../store/settings.ts';
import type { LibraryItem, Source } from '../types.ts';
import { newOwnId, notOnDisk, writeOwn } from '../sources/ownLyrics.ts';
import { LyricsSection } from './LyricsSection.tsx';
import { AiGlosses } from './AiGlosses.tsx';
import { backupName, isBackup, makeBackup, readBackup, restoreBackup } from './backup.ts';
import { EntryIcons, IconLegend, NOT_ON_DISK, ProblemList, UNSAVED, type Mark } from './EntryIcons.tsx';
import { VIDEO_RULE } from '../components/Rights.tsx';
import { ShareButton } from './ShareButton.tsx';
import { Prefill } from './Prefill.tsx';
import { blankItem, loadDraft, onDraftChange, parseYoutubeId, saveDraft, saveToProject, shipped, slugFor, toJson, typedSlug, unsavedSlugs, validate } from './draft.ts';

const field = 'h-9 w-full rounded-[10px] border border-line2 bg-surface2 px-2.5 text-sm text-ink outline-none focus:border-accent';
const btn = 'no-underline flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-line2 bg-surface2 px-3 text-[13px] font-semibold text-ink disabled:cursor-default disabled:opacity-40';
const SOURCES: [Source, string][] = [['lrclib', 'LRCLIB'], ['wikisource', 'Wikisource'], ['own', 'Your own (in this browser)'], ['static', 'Built into the app (public domain)'], ['link', 'Link only']];

export default function Studio({ slug: wanted }: { slug?: string }) {
  const [items, setItems] = useState(loadDraft);
  const [slug, setSlug] = useState<string | null>(wanted ?? null); // null: the Studio's home, the list alone
  // The address always names the open entry, so that it can be reloaded, kept and
  // sent. Choosing one adds to the history; a rename or a deletion doesn't.
  const open = (to: string | null, replace = false) => {
    setSlug(to);
    if (to !== '') navigate(to ? studioHref(to) : '/studio', { replace }); // '': a slug being retyped
  };
  useEffect(() => setSlug(wanted ?? null), [wanted]); // also Back and Forward
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const [saves, setSaves] = useState(0); // a save changes what shipped() gives
  const [imports, setImports] = useState(0);
  const queries = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const theme = useSettings((s) => s.theme);

  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);
  // Only what changed here is stored: a tab that just opened must not write its
  // copy over an edit made in another one.
  const stored = useRef(items);
  useEffect(() => { if (items !== stored.current || saves) saveDraft(items); }, [items, saves]);
  useEffect(() => onDraftChange(() => { stored.current = loadDraft(); setItems(stored.current); }), []);

  const problems = useMemo(() => validate(items), [items]);
  const fatal = problems.some((p) => p.fatal);
  // Sync points set in the app on this machine are what one hears there, so they
  // count as changes to the song and are saved with it.
  const syncs = useSettings((s) => s.syncs);
  const full = useMemo(() => (isLocal ? items.map((i) => (syncs[i.slug] ? { ...i, sync: syncs[i.slug] } : i)) : items), [items, syncs]);
  const dropSyncs = (slugs: string[]) => {
    const all = useSettings.getState().syncs;
    if (slugs.some((s) => all[s])) useSettings.getState().set({ syncs: Object.fromEntries(Object.entries(all).filter(([s]) => !slugs.includes(s))) });
  };
  const dirty = useMemo(() => toJson(full) !== toJson(shipped()), [full, saves]);
  const ownIds = items.flatMap((i) => (i.source === 'own' && i.lyricsUrl ? [i.lyricsUrl] : []));
  const titles = useRef(new Map<string, string>());
  titles.current = new Map(items.map((i) => [i.lyricsUrl ?? '', i.title]));
  // Own lyrics are written to public/lyrics/ by themselves. What is left has failed.
  const { data: only } = useQuery({
    queryKey: ['notOnDisk', ownIds],
    queryFn: async () => {
      for (const id of await notOnDisk(ownIds)) await writeOwn(id, titles.current.get(id) ?? '').catch(() => {});
      return notOnDisk(ownIds);
    },
    enabled: import.meta.env.DEV && isLocal, placeholderData: (old) => old,
  });
  const marks = useMemo(() => {
    const unsaved = isLocal ? unsavedSlugs(full) : new Set<string>(); // on the published site every entry is only here
    return new Map(items.map((i): [LibraryItem, Mark[]] => [i, [
      ...problems.filter((p) => p.slug === i.slug),
      ...(unsaved.has(i.slug) ? [UNSAVED] : []),
      ...(i.lyricsUrl && only?.includes(i.lyricsUrl) ? [NOT_ON_DISK] : []),
    ]]));
  }, [items, full, problems, only, saves]);
  const index = items.findIndex((i) => i.slug === slug);
  const current = items[index] as LibraryItem | undefined;
  const home = slug == null || !items.length;
  const shown = items.filter((i) => `${i.title} ${i.by} ${i.slug}`.toLowerCase().includes(query.toLowerCase()));

  const flash = (m: string, ms = 2500) => { setNote(m); setTimeout(() => setNote(''), ms); };
  // Favourites are kept by slug: they follow a rename, and a deleted song's slug must not mark a later song.
  const setFavourites = (change: (all: string[]) => string[]) => useSettings.getState().set({ favourites: change(useSettings.getState().favourites) });
  // unasked: nothing is lost, so there is nothing to confirm.
  const patch = (change: Partial<LibraryItem>, unasked = false) => {
    let p = change;
    if (!unasked && current?.source === 'own' && p.source && p.source !== 'own') {
      const { source: _, lyricsUrl: __, ...rest } = p;
      if (!confirm('Stop using the lyrics you added for this song? You would have to add them again.')) p = rest;
      else if (p.lyricsUrl === undefined) p = { ...p, lyricsUrl: null };
    }
    setItems((all) => all.map((i, n) => (n === index ? { ...i, ...p } : i)));
    if ('sync' in p && slug) dropSyncs([slug]); // the new points were made from them
    if (p.slug === undefined) return;
    open(p.slug, true);
    const to = p.slug;
    if (items.some((i) => i.slug === to)) return;
    setFavourites((all) => all.map((f) => (f === slug ? to : f)));
    const { [slug ?? '']: points, ...others } = useSettings.getState().syncs;
    if (points) useSettings.getState().set({ syncs: { ...others, [to]: points } });
  };
  const add = (kind: LibraryItem['kind']) => {
    const item = blankItem(kind, new Set(items.map((i) => i.slug)));
    setItems([...items, item]);
    open(item.slug);
  };
  const remove = () => {
    if (!current || !confirm(`Delete "${current.title}"?`)) return;
    const next = items.filter((_, n) => n !== index);
    setItems(next);
    setFavourites((all) => all.filter((f) => f !== current.slug));
    open(null, true);
  };
  const move = (d: number) => {
    const to = index + d;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    [next[index], next[to]] = [next[to], next[index]];
    setItems(next);
  };
  // After the whole list was replaced: the same entry, if it is still there.
  const stay = (next: LibraryItem[]) => { if (slug != null && !next.some((i) => i.slug === slug)) open(null, true); };
  const reset = () => {
    if (!confirm('Go back to data/library.json? This discards every edit and song you have not saved to the project.')) return;
    const next = shipped();
    setItems(next);
    dropSyncs(items.map((i) => i.slug));
    setFavourites((all) => all.filter((f) => next.some((i) => i.slug === f)));
    stay(next);
  };

  const save = async () => {
    try {
      await saveToProject(full);
      setItems(full);
      dropSyncs(full.map((i) => i.slug));
      setSaves((n) => n + 1);
      flash(`Saved to data/library.json${ownIds.length ? '. Lyrics you wrote yourself stay in this browser' : ''}`, 6000);
    } catch (err) {
      alert(`Not saved: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(toJson(full)); flash('Copied to clipboard'); } catch { flash('Copy failed'); }
  };
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data: unknown = JSON.parse(await file.text());
      if (isBackup(data)) return await restore(data);
      const next = loadLibrary(data as RawLibrary);
      if (!next.length) throw new Error('empty');
      setItems(next);
      stay(next);
      flash(`Imported ${next.length} entries`);
    } catch {
      flash('Not a valid library.json or backup');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const backup = async () => {
    try {
      const all = await makeBackup(items);
      downloadJson(backupName(all), JSON.stringify(all));
      flash(`Downloaded ${items.length} entries, ${all.texts.length} with lyrics, ${all.glosses.length} with AI meanings`, 6000);
    } catch (err) {
      flash(`Backup failed: ${err instanceof Error ? err.message : String(err)}`, 6000);
    }
  };
  const restore = async (data: Parameters<typeof readBackup>[0]) => {
    try {
      const { items: next, backup: all } = readBackup(data);
      if (!confirm(`Restore the backup from ${all.createdAt.slice(0, 10)}? It replaces the library in the Studio (${items.length} entries) with ${next.length} entries, and overwrites the lyrics and AI files of the songs it has: ${all.texts.length} with lyrics, ${all.glosses.length} with AI meanings.`)) return;
      const failed = await restoreBackup(all);
      setItems(next);
      stay(next);
      setImports((n) => n + 1);
      queries.removeQueries();
      flash(failed.length ? `Restored, but these AI files could not be saved: ${failed.join(', ')}` : `Restored ${next.length} entries`, 6000);
    } catch (err) {
      flash(`Not restored: ${err instanceof Error ? err.message : String(err)}`, 6000);
    }
  };

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-4 py-3.5 md:px-7">
          <div className="text-[28px] font-extrabold leading-none tracking-tight"><Link href="/" aria-label="Lernenstein, to the library" title="To the library" className="text-ink no-underline">Lernen<span className="text-en">stein</span></Link> <Link href="/studio" title="All entries" className="font-mono text-sm font-semibold uppercase tracking-widest text-faint no-underline">Studio</Link></div>
          <Link href={songPath(useSettings.getState())} className="text-sm text-accent underline">Back to the app</Link>
          <Link href="/" className="text-sm text-accent underline">Library</Link>
          <div className="flex-1" />
          {note && <span role="status" className="text-sm text-good">{note}</span>}
          <span className="font-mono text-xs text-muted">{isLocal ? `${items.length} entries` : `${items.length} of your own`}{isLocal && dirty ? ' · not saved' : ''}</span>
          {isLocal && <>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => importFile(e.target.files?.[0])} />
            <button type="button" className={btn} onClick={() => fileRef.current?.click()}><Upload size={15} />Import</button>
            <button type="button" className={btn} onClick={reset} disabled={!dirty}><RotateCcw size={15} />Reset</button>
            <button type="button" className={btn} onClick={backup} title="Songs, fetched lyrics, AI meanings, sync points, favourites and words, in one file for you. Import puts it back."><Download size={15} />Download all</button>
            {import.meta.env.DEV && <button type="button" className={btn} onClick={save} disabled={!dirty || fatal} title={fatal ? 'Fix the entries with a red icon first' : 'Writes data/library.json'}><Save size={15} />Save to project</button>}
          </>}
          {current && <ShareButton item={current} text className={`${btn} !border-accent !bg-accent !text-on`}
            blocked={problems.some((p) => p.fatal && p.slug === current.slug)} />}
        </div>
      </header>

      <div className="mx-auto flex max-w-[1440px] flex-wrap items-start gap-6 px-4 pb-12 pt-6 md:px-7">
        <nav className={`flex min-w-0 flex-col gap-3 ${home ? 'w-full' : 'flex-[1_1_280px]'}`} aria-label="Library entries">
          {home && <h1 className="m-0 text-2xl font-extrabold">{items.length ? 'Choose a song to edit, or add a new one' : isLocal ? 'Add your first song' : 'You have no songs of your own yet'}</h1>}
          <input className={field} placeholder="Filter…" aria-label="Filter entries" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="flex gap-2">
            <button type="button" className={btn} onClick={() => add('song')}><Plus size={15} />Song</button>
            <button type="button" className={btn} onClick={() => add('poem')}><Plus size={15} />Poem</button>
          </div>
          {home && <IconLegend marks={[...marks.values()].flat()} />}
          <ul className={`m-0 list-none p-0 ${home ? 'grid gap-2 sm:grid-cols-2 lg:grid-cols-3' : 'flex flex-col gap-1'}`}>
            {shown.map((i) => {
              return (
                <li key={i.slug}>
                  <Link href={studioHref(i.slug)} onClick={(e) => { if (!i.slug) { e.preventDefault(); setSlug(''); } }} aria-current={i.slug === slug ? 'page' : undefined}
                    className={`flex w-full items-center gap-2 rounded-[10px] border px-3 py-2 text-left text-sm text-ink no-underline ${i.slug === slug ? 'border-accent bg-surface2' : 'border-line bg-surface'}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{i.title || '(no title)'}</span>
                      <span className="block truncate text-xs text-muted">{i.by || '—'} · {i.kind}</span>
                    </span>
                    <EntryIcons marks={marks.get(i) ?? []} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <main className={`min-w-0 ${home ? 'w-full' : 'flex-[999_1_560px]'}`}>
          {current ? (
            <Editor key={`${imports}:${index}`} item={current} patch={patch} checkSlug={(typed) => typedSlug(current, typed, items)}
              prefill={(p) => patch(p.title ? { ...p, slug: slugFor(current, p.title, items) } : p)} problems={problems.filter((p) => p.slug === current.slug)}
              onDelete={remove} onMove={move} canUp={index > 0} canDown={index < items.length - 1} />
          ) : !home ? (
            <p className="rounded-2xl border border-line bg-surface p-10 text-muted">There is no entry “{slug}” {isLocal ? 'in the library' : 'among your own songs'}. Choose one from the list.</p>
          ) : !isLocal && !items.length && <p className="m-0 text-muted">Add a song or a poem; it stays in this browser.</p>}
          {isLocal && <details className="mt-4 rounded-2xl border border-line bg-surface p-4">
            <summary className="cursor-pointer text-sm font-semibold">JSON preview</summary>
            <div className="my-2 flex flex-wrap items-center gap-3">
              <p className="m-0 flex-1 text-xs text-muted">The content of <code>data/library.json</code>, with your edits.</p>
              <button type="button" className={btn} onClick={copy} disabled={fatal}><Copy size={15} />Copy JSON</button>
            </div>
            <pre className="max-h-96 overflow-auto font-mono text-xs">{toJson(full)}</pre>
          </details>}
        </main>
      </div>
    </div>
  );
}

function Editor({ item, patch, checkSlug, prefill, problems, onDelete, onMove, canUp, canDown }: {
  item: LibraryItem; patch: (p: Partial<LibraryItem>, unasked?: boolean) => void; checkSlug: (typed: string) => ReturnType<typeof typedSlug>; prefill: (p: Partial<LibraryItem>) => void; problems: ReturnType<typeof validate>;
  onDelete: () => void; onMove: (d: number) => void; canUp: boolean; canDown: boolean;
}) {
  const text = (key: 'title' | 'by', label: string) => (
    <Field label={label}>
      <input className={field} value={item[key] ?? ''} onChange={(e) => patch({ [key]: e.target.value })} />
    </Field>
  );
  const nullable = (key: 'youtubeId' | 'lyricsUrl', label: string, parse: (v: string) => string | null) => (
    <Field label={label}>
      <input className={`${field} font-mono`} value={item[key] ?? ''} onChange={(e) => patch({ [key]: parse(e.target.value) })} />
    </Field>
  );
  return (
    <>
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="m-0 flex-1 text-lg font-bold">{item.title || '(no title)'}</h2>
        <button type="button" className={btn} onClick={() => { if (item.source !== 'link') openSong({ slug: item.slug }); else if (item.lyricsUrl) window.open(item.lyricsUrl, '_blank', 'noopener'); }}><Play size={15} />Play in app</button>
        {item.youtubeId && <a className={btn} href={`https://www.youtube.com/watch?v=${item.youtubeId}`} target="_blank" rel="noreferrer"><ExternalLink size={15} />YouTube</a>}
        {item.source !== 'own' && item.lyricsUrl && <a className={btn} href={item.lyricsUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} />{item.source === 'lrclib' ? 'LRCLIB' : 'Lyrics'}</a>}
        <button type="button" className={btn} aria-label="Move up" onClick={() => onMove(-1)} disabled={!canUp}><ArrowUp size={15} /></button>
        <button type="button" className={btn} aria-label="Move down" onClick={() => onMove(1)} disabled={!canDown}><ArrowDown size={15} /></button>
        <button type="button" className={btn} onClick={onDelete}><Trash2 size={15} />Delete</button>
      </div>
      {item.kind === 'song' && <Prefill item={item} patch={prefill} />}
      {problems.length > 0 && <ProblemList problems={problems} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {text('title', 'Title')}
        {text('by', item.kind === 'song' ? 'Artist' : 'Author')}
        <SlugField slug={item.slug} check={checkSlug} onChange={(slug) => patch({ slug })} />
        <Field label="Kind">
          <select className={field} value={item.kind} onChange={(e) => patch({ kind: e.target.value as LibraryItem['kind'] })}>
            <option value="song">Song</option>
            <option value="poem">Poem</option>
          </select>
        </Field>
        <div>
          {nullable('youtubeId', 'YouTube id or link', (v) => parseYoutubeId(v))}
          <p className="mb-0 mt-1 text-xs text-muted">{VIDEO_RULE}</p>
        </div>
        {item.source === 'own' ? <Field label="Lyrics URL"><input className={field} value="Your own lyrics, below" disabled /></Field> : nullable('lyricsUrl', 'Lyrics URL', (v) => v.trim() || null)}
        <Field label="Source">
          <select className={field} value={item.source} onChange={(e) => (e.target.value === 'own' ? patch({ source: 'own', lyricsUrl: newOwnId() }) : patch({ source: e.target.value as Source }))}>
            {SOURCES.filter(([s]) => isLocal || s !== 'static').map(([s, name]) => <option key={s} value={s}>{name}</option>)}
          </select>
        </Field>
        <Field label="Rights">
          <select className={field} value={item.rights} onChange={(e) => patch({ rights: e.target.value as LibraryItem['rights'] })}>
            <option value="pd">pd (public domain)</option>
            <option value="copyrighted">copyrighted</option>
          </select>
        </Field>
        {(item.kind === 'song' || item.genre) && <Choice label="Genre" value={item.genre ?? ''} options={[['', 'No genre'], ...GENRES.map((g): [string, string] => [g, g])]} onChange={(genre) => patch({ genre: genre || undefined })} />}
        <Choice label="Level" value={item.level} options={LEVELS.map(([name, cefr]) => [name, `${cefr} · ${name}`])} onChange={(level) => patch({ level })} />
      </div>
      <Field label="Why it works" className="mt-3">
        <textarea className={`${field} h-24 py-2`} value={item.why_it_works} onChange={(e) => patch({ why_it_works: e.target.value })} />
      </Field>
    </section>
    <LyricsSection item={item} patch={patch}><SyncEditor item={item} onChange={(sync) => patch({ sync })} /></LyricsSection>
      {import.meta.env.DEV && isLocal && ['lrclib', 'wikisource', 'own'].includes(item.source) && <section className="mt-4 rounded-2xl border border-line bg-surface p-5"><AiGlosses item={item} /></section>}
    </>
  );
}

function SyncEditor({ item, onChange }: { item: LibraryItem; onChange: (s: SyncPoint[]) => void }) {
  const device = useSettings((s) => s.syncs[item.slug]); // set in the app; see "full" above
  const points = device ?? item.sync ?? [];
  const edit = (n: number, key: keyof SyncPoint, v: string) => {
    const num = Number.parseFloat(v);
    if (!Number.isFinite(num) || num < 0) return;
    onChange(points.map((p, i) => (i === n ? { ...p, [key]: num } : p)).sort((a, b) => a.line - b.line));
  };
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-sm font-semibold">Sync points · {points.length} <span className="font-normal text-muted">(the corrections as numbers, for fine-tuning)</span></summary>
      <div className="my-2 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={() => onChange(addPoint(points, { line: (points.at(-1)?.line ?? -1) + 1, video: (points.at(-1)?.video ?? -1) + 1 }))}><Plus size={15} />Add</button>
      </div>
      {points.length === 0 ? (
        <p className="m-0 text-sm text-muted">No sync points. Lyrics time = video time. If the lines come too early or too late, use “Time to video” above.</p>
      ) : (
        <div className="max-h-72 overflow-auto"><table className="w-full font-mono text-xs">
          <thead><tr className="text-left text-muted"><th className="font-normal">Line (s)</th><th className="font-normal">Video (s)</th><th /></tr></thead>
          <tbody>
            {points.map((p, n) => (
              <tr key={`${n}:${p.line}:${p.video}`}>
                {(['line', 'video'] as const).map((k) => (
                  <td key={k} className="py-1 pr-2">
                    <input type="number" min={0} step={0.01} aria-label={`${k} time of point ${n + 1}`} className={field} defaultValue={p[k]} onBlur={(e) => edit(n, k, e.target.value)} />
                  </td>
                ))}
                <td className="text-right">
                  <button type="button" aria-label="Remove sync point" className="cursor-pointer bg-transparent text-muted" onClick={() => onChange(points.filter((_, i) => i !== n))}><X size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </details>
  );
}

// A value from outside the list (an old or shared entry) is shown until another is chosen.
function Choice({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <select className={field} value={value} onChange={(e) => onChange(e.target.value)}>
        {!options.some(([v]) => v === value) && <option value={value}>{value ? `${value} (not in the list)` : 'Choose…'}</option>}
        {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
    </Field>
  );
}

// Links, files and saved data use the slug, so the entry is renamed once, when the
// typing is done, and only to a slug that works.
function SlugField({ slug, check, onChange }: { slug: string; check: (typed: string) => ReturnType<typeof typedSlug>; onChange: (slug: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null); // null: not being edited
  const [error, setError] = useState('');
  const reset = () => { setTyped(null); setError(''); };
  const finish = () => {
    if (typed === null && isSlug(slug)) return;
    const result = check(typed ?? slug);
    if ('error' in result) return setError(result.error);
    reset();
    if (result.slug !== slug) onChange(result.slug);
  };
  return (
    <div>
      <Field label="Slug">
        <input className={field} value={typed ?? slug} spellCheck={false} autoCapitalize="none" aria-invalid={!!error} aria-describedby="slug-help"
          onChange={(e) => { setTyped(e.target.value); setError(''); }} onBlur={finish}
          onKeyDown={(e) => { if (e.key === 'Enter') finish(); else if (e.key === 'Escape') reset(); }} />
      </Field>
      <p id="slug-help" role={error ? 'alert' : undefined} className={`mb-0 mt-1 text-xs ${error ? 'text-bad' : 'text-muted'}`}>
        {error || (typed && slugify(typed) && slugify(typed) !== typed ? `Will be saved as “${slugify(typed)}”` : 'The name in the address: a-z, 0-9 and dashes')}
      </p>
    </div>
  );
}

function Field({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`grid gap-1 ${className}`}>
      <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-faint">{label}</span>
      {children}
    </label>
  );
}
