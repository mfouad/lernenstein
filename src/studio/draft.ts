import raw from '../../data/library.json';
import { libraryText, loadLibrary, serializeLibrary, type RawLibrary } from '../data/library.ts';
import { isLocal } from '../lib/route.ts';
import type { Shared } from '../lib/share.ts';
import { isSlug, slugify } from '../lib/slug.ts';
import type { LibraryItem } from '../types.ts';

// On this machine the Studio edits the whole library; on the published site only the
// visitor's own songs, which are stored alone, next to the shipped library.
const KEY = isLocal ? 'lernenstein-studio-draft' : 'lernenstein-my-songs';

let library = raw as RawLibrary;
export const shipped = (): LibraryItem[] => loadLibrary(library);

// The library as edited on this machine. `base` is the shipped library it was made from, so
// that songs shipped or changed later still show up. Drafts from before `base` lack it.
type SavedDraft = RawLibrary & { base?: RawLibrary };

// What the Studio can edit.
export function loadDraft(): LibraryItem[] {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && !isLocal) return loadLibrary(JSON.parse(saved) as RawLibrary);
    if (saved) {
      const draft = JSON.parse(saved) as SavedDraft;
      return draft.base ? mergeShipped(loadLibrary(draft), loadLibrary(draft.base), shipped()) : loadLibrary(draft);
    }
  } catch {
    // Unreadable: start again without it.
  }
  return isLocal ? shipped() : [];
}

const same = (a: LibraryItem, b: LibraryItem) => JSON.stringify(serializeLibrary([a])) === JSON.stringify(serializeLibrary([b]));

// Untouched entries follow the shipped library, edited and added ones stay as they are,
// deleted ones stay deleted, and newly shipped ones are added.
export function mergeShipped(draft: LibraryItem[], base: LibraryItem[], now: LibraryItem[]): LibraryItem[] {
  const before = new Map(base.map((i) => [i.slug, i]));
  const current = new Map(now.map((i) => [i.slug, i]));
  const kept = draft.flatMap((i) => {
    const old = before.get(i.slug);
    if (!old || !same(old, i)) return [i];
    return current.get(i.slug) ?? [];
  });
  const taken = new Set([...kept.map((i) => i.slug), ...before.keys()]);
  return [...kept, ...now.filter((i) => !taken.has(i.slug))];
}

// False when the browser refused (storage full or blocked).
export function saveDraft(items: LibraryItem[]): boolean {
  try {
    if (!isLocal) {
      localStorage.setItem(KEY, JSON.stringify(serializeLibrary(items)));
      return true;
    }
    const draft: SavedDraft = { ...serializeLibrary(items), base: serializeLibrary(shipped()) };
    if (JSON.stringify(serializeLibrary(items)) === JSON.stringify(draft.base)) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

// Calls back when another tab changes the draft (e.g. saves a shared song).
export function onDraftChange(fn: () => void): () => void {
  const on = (e: StorageEvent) => { if (e.key === KEY || e.key === null) fn(); };
  window.addEventListener('storage', on);
  return () => window.removeEventListener('storage', on);
}

export const toJson = libraryText;

let shippedSlugs = new Set(shipped().map((i) => i.slug));

// Writes data/library.json through the dev server (scripts/libraryServer.ts).
// From then on these are the shipped entries.
export async function saveToProject(items: LibraryItem[]): Promise<void> {
  const next = JSON.parse(toJson(items)) as RawLibrary;
  const res = await fetch('/api/library', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library: next, base: library }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Error ${res.status}`);
  library = next;
  shippedSlugs = new Set(shipped().map((i) => i.slug));
}

// The entries that data/library.json doesn't have in this form.
export function unsavedSlugs(items: LibraryItem[]): Set<string> {
  const saved = new Map(shipped().map((i) => [i.slug, i]));
  return new Set(items.filter((i) => { const old = saved.get(i.slug); return !old || !same(old, i); }).map((i) => i.slug));
}

// Entries that exist only in this browser's storage.
export const isLocalOnly = (item: LibraryItem) => !shippedSlugs.has(item.slug);

export const canEdit = (item: LibraryItem) => isLocal || isLocalOnly(item);

// What the app shows: the shipped library with this browser's edits (on this machine) and additions.
// For visitors, a shipped song with typed-in lyrics has the video but no lyrics.
export const currentLibrary = (): LibraryItem[] => (isLocal ? loadDraft() : [...shipped(), ...loadDraft().filter(isLocalOnly)]);

// The entry a shared song already has here, if any.
export const findShared = (item: LibraryItem, items: LibraryItem[]): LibraryItem | undefined =>
  item.source === 'static'
    ? items.find((i) => i.source === 'static' && i.slug === item.slug && !isLocalOnly(i))
    : items.find((i) => i.source === item.source && i.lyricsUrl === item.lyricsUrl && i.youtubeId === item.youtubeId);

// Saves a shared song and returns the entry, or null when the browser refused.
export function saveShared({ item, sharedBy }: Shared): LibraryItem | null {
  const items = loadDraft();
  const taken = new Set([...items.map((i) => i.slug), ...shippedSlugs]);
  let slug = item.slug;
  for (let n = 2; taken.has(slug); n++) slug = `${item.slug}-${n}`;
  const entry = { ...item, slug, sharedBy };
  return saveDraft([...items, entry]) ? entry : null;
}

// Append a blank entry to the saved draft and return its slug.
export function addDraftItem(kind: LibraryItem['kind']): string {
  const items = loadDraft();
  const item = blankItem(kind, new Set(items.map((i) => i.slug)));
  saveDraft([...items, item]);
  return item.slug;
}

export function blankItem(kind: LibraryItem['kind'], taken: Set<string>): LibraryItem {
  let n = 1;
  while (taken.has(`new-${kind}-${n}`) || shippedSlugs.has(`new-${kind}-${n}`)) n++; // never a built-in song's slug
  return {
    slug: `new-${kind}-${n}`, kind, title: 'Untitled', by: '', youtubeId: null, lyricsUrl: null,
    source: kind === 'song' ? 'lrclib' : isLocal ? 'static' : 'wikisource', rights: kind === 'song' ? 'copyrighted' : 'pd',
    level: 'Beginner', why_it_works: '',
  };
}

// The slug for an entry that was just given a title by a search. One that someone
// chose, or that is in the shipped library, stays: links and files use it.
export function slugFor(item: LibraryItem, title: string, items: LibraryItem[]): string {
  const unnamed = /^new-(song|poem)-\d+$/.test(item.slug);
  const fromTitle = isLocalOnly(item) && item.slug.replace(/-\d+$/, '') === slugify(item.title).replace(/-\d+$/, '');
  const base = slugify(title);
  if (!base || !(unnamed || fromTitle)) return item.slug;
  const taken = new Set([...items.filter((i) => i.slug !== item.slug).map((i) => i.slug), ...shippedSlugs]);
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

// The slug for what someone typed into the slug field, or why it can't be one.
export function typedSlug(item: LibraryItem, typed: string, items: LibraryItem[]): { slug: string } | { error: string } {
  const slug = slugify(typed);
  if (!slug) return { error: 'A slug needs at least one letter (a-z) or digit' };
  if (items.some((i) => i !== item && i.slug === slug)) return { error: `"${slug}" is already used by another entry` };
  if (!isLocal && shippedSlugs.has(slug)) return { error: `"${slug}" belongs to a built-in song, choose another` };
  return { slug };
}

// Accept a full YouTube link as well as a bare id.
export function parseYoutubeId(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  const m = v.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})/);
  return m ? m[1] : v;
}

// What a problem is about: the list shows an icon for each (EntryIcons.tsx).
export type ProblemKind = 'title' | 'lyrics' | 'video' | 'slug' | 'ownLyrics';
export interface Problem { slug: string; kind: ProblemKind; message: string; fatal: boolean }

export function validate(items: LibraryItem[]): Problem[] {
  const out: Problem[] = [];
  const seen = new Map<string, number>();
  items.forEach((i) => seen.set(i.slug, (seen.get(i.slug) ?? 0) + 1));
  for (const i of items) {
    const add = (kind: ProblemKind, message: string, fatal = false) => out.push({ slug: i.slug, kind, message, fatal });
    if (!i.slug.trim()) add('slug', 'Slug is empty', true);
    else if (!isSlug(i.slug)) add('slug', `Slug can only have the letters a-z, digits and single dashes${slugify(i.slug) ? `, such as "${slugify(i.slug)}"` : ''}`, true);
    if ((seen.get(i.slug) ?? 0) > 1) add('slug', 'Slug is used more than once', true);
    if (!isLocal && !isLocalOnly(i)) add('slug', 'Slug belongs to a built-in song, choose another', true);
    if (!i.title.trim()) add('title', 'Title is empty', true);
    if (!i.youtubeId && i.kind === 'song' && i.source !== 'link') add('video', 'No YouTube video yet');
    if (i.youtubeId && !/^[\w-]{11}$/.test(i.youtubeId)) add('video', 'YouTube id should be 11 characters');
    if (i.source === 'own') {
      if (isLocal) add('ownLyrics', 'Your own lyrics stay in this browser: visitors see this song with its video, but without lyrics');
      continue;
    }
    if (i.lyricsUrl && !/^https?:\/\//.test(i.lyricsUrl)) add('lyrics', 'Lyrics URL should start with http(s)://');
    if (i.source !== 'link' && i.source !== 'static' && !i.lyricsUrl) add('lyrics', 'No lyrics yet: this source needs a lyrics URL');
  }
  return out;
}
