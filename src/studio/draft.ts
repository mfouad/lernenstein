import raw from '../../data/library.json';
import { loadLibrary, serializeLibrary, type RawLibrary } from '../data/library.ts';
import { isLocal } from '../lib/route.ts';
import type { Shared } from '../lib/share.ts';
import type { LibraryItem } from '../types.ts';

// On this machine the Studio edits the whole library; on the published site only the
// visitor's own songs, which are stored alone, next to the shipped library.
const KEY = isLocal ? 'lernenstein-studio-draft' : 'lernenstein-my-songs';

export const shipped = (): LibraryItem[] => loadLibrary(raw as RawLibrary);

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

// The text of data/library.json. Who shared an entry stays in this browser.
export const toJson = (items: LibraryItem[]) =>
  JSON.stringify(serializeLibrary(items.map((i) => ({ ...i, sharedBy: undefined }))), null, 2) + '\n';

const shippedSlugs = new Set(shipped().map((i) => i.slug));
// Entries that exist only in this browser's storage.
export const isLocalOnly = (item: LibraryItem) => !shippedSlugs.has(item.slug);

export const canEdit = (item: LibraryItem) => isLocal || isLocalOnly(item);

// What the app shows: the shipped library with this browser's edits (on this machine) and additions.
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

// Accept a full YouTube link as well as a bare id.
export function parseYoutubeId(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  const m = v.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})/);
  return m ? m[1] : v;
}

export interface Problem { slug: string; message: string; fatal: boolean }

export function validate(items: LibraryItem[]): Problem[] {
  const out: Problem[] = [];
  const seen = new Map<string, number>();
  items.forEach((i) => seen.set(i.slug, (seen.get(i.slug) ?? 0) + 1));
  for (const i of items) {
    const add = (message: string, fatal = false) => out.push({ slug: i.slug, message, fatal });
    if (!i.slug.trim()) add('Slug is empty', true);
    else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(i.slug)) add('Slug should be lowercase letters, digits and dashes');
    if ((seen.get(i.slug) ?? 0) > 1) add('Slug is used more than once', true);
    if (!isLocal && !isLocalOnly(i)) add('Slug belongs to a built-in song, choose another', true);
    if (!i.title.trim()) add('Title is empty', true);
    if (i.youtubeId && !/^[\w-]{11}$/.test(i.youtubeId)) add('YouTube id should be 11 characters');
    if (i.lyricsUrl && !/^https?:\/\//.test(i.lyricsUrl)) add('Lyrics URL should start with http(s)://');
    if (i.source !== 'link' && i.source !== 'static' && !i.lyricsUrl) add('This source needs a lyrics URL');
  }
  return out;
}
