import type { LibraryItem, Source } from '../types.ts';
import { lrclibId, wikisourceTitle } from '../sources/parse.ts';
import type { SyncPoint } from './sync.ts';

// A shared song is a link: /shared#<base64url of JSON>. It holds the index entry (names,
// YouTube id, lyrics link, sync points), never the lyrics: the receiver's browser fetches
// those. The part after # is not sent to the server. Anyone can write such a link, so
// nothing in it is trusted when it is read back.
const VERSION = 1;
export const MAX_NAME = 40;
const MAX_SYNC = 300;

export interface Shared { item: LibraryItem; sharedBy?: string }

export function sharePath({ item, sharedBy }: Shared): string {
  const { slug, kind, title, by, youtubeId, lyricsUrl, source, rights, genre, level, why_it_works, sync } = item;
  const name = cleanName(sharedBy ?? '');
  const json = JSON.stringify({
    v: VERSION, slug, kind, title, by, youtubeId, lyricsUrl, source, rights, level, why: why_it_works,
    ...(genre ? { genre } : {}),
    ...(sync?.length ? { sync: sync.map((p) => [p.line, p.video]) } : {}),
    ...(name ? { name } : {}),
  });
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `/shared#${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

// The song in a link, or null when the link is damaged or not something the app can open.
export function parseShared(hash: string): Shared | null {
  try {
    const binary = atob(hash.replace(/^#/, '').replace(/-/g, '+').replace(/_/g, '/'));
    const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
    if (raw?.v !== VERSION) return null;
    const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const title = text(raw.title, 200);
    const kind = raw.kind === 'poem' ? 'poem' : 'song';
    const item: LibraryItem = {
      slug: entrySlug(text(raw.slug, 100), title, kind),
      kind,
      title,
      by: text(raw.by, 200),
      youtubeId: typeof raw.youtubeId === 'string' && /^[\w-]{11}$/.test(raw.youtubeId) ? raw.youtubeId : null,
      lyricsUrl: text(raw.lyricsUrl, 1000) || null,
      source: raw.source as Source,
      rights: raw.rights === 'pd' ? 'pd' : 'copyrighted',
      genre: text(raw.genre, 60) || undefined,
      level: text(raw.level, 60),
      why_it_works: text(raw.why, 1000),
      sync: parseSync(raw.sync),
    };
    if (!title || !usableSource(item)) return null;
    return { item, sharedBy: cleanName(text(raw.name, 200)) || undefined };
  } catch {
    return null;
  }
}

// Whether another browser can open the entry from its links alone. "static" texts ship with
// the app, so those only open where the same entry exists (checked by the caller).
export function usableSource({ source, lyricsUrl }: Pick<LibraryItem, 'source' | 'lyricsUrl'>): boolean {
  if (source === 'static') return true;
  try {
    const url = new URL(lyricsUrl ?? '');
    if (url.protocol !== 'https:') return false;
    if (source === 'lrclib') return url.hostname === 'lrclib.net' && !!lrclibId(url.href);
    if (source === 'wikisource') return url.hostname === 'de.wikisource.org' && !!wikisourceTitle(url.href);
    return source === 'link';
  } catch {
    return false; // not a URL, or a broken % escape
  }
}

function parseSync(raw: unknown): SyncPoint[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const points = raw.slice(0, MAX_SYNC)
    .filter((p): p is [number, number] => Array.isArray(p) && ok(p[0]) && ok(p[1]))
    .map(([line, video]) => ({ line, video }))
    .sort((a, b) => a.line - b.line);
  return points.length ? points : undefined;
}

// "Shared by": a name, or an X handle written as @handle or as a link to the profile.
export function cleanName(input: string): string {
  const v = input.replace(/\s+/g, ' ').trim();
  const link = v.match(/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/@?(\w{1,15})\/?(?:\?.*)?$/i);
  return link ? `@${link[1]}` : v.slice(0, MAX_NAME).trim();
}

export const xProfile = (name: string): string | null => (/^@\w{1,15}$/.test(name) ? `https://x.com/${name.slice(1)}` : null);

export function slugify(text: string): string {
  return text.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Entries nobody renamed are called new-song-1 on every device; name those after the title.
const entrySlug = (slug: string, title: string, kind: string) =>
  (/^new-(song|poem)-\d+$/.test(slug) ? '' : slugify(slug)) || slugify(title) || `shared-${kind}`;
