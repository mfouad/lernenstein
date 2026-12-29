import { navigate } from 'wouter/use-browser-location';
import { useSettings, type Mode } from '../store/settings.ts';

// The address says which page, song and mode is open (see README, "Links"):
//   /                                    the library
//   /songs/<slug>                        a song or poem, line by line
//   /songs/<slug>/table, /quiz, /write   the other modes
//   /studio[/<slug>]                     the editor (built-in songs: on this machine only)
//   /shared#<data>                       a song someone shared (see share.ts)
// ?line=12 on a song opens it at that line. Everything else (theme, speed…) is
// the visitor's own and stays out of the address.
export type Route =
  | { page: 'library' }
  | { page: 'studio'; slug?: string }
  | { page: 'shared' }
  | { page: 'song'; slug: string; mode: Mode };

const decode = (part: string): string => {
  try { return decodeURIComponent(part); } catch { return part; } // a stray % typed by hand
};

// `path` is location.pathname as it is, still encoded (wouter's useLocation decodes only part of it).
export function parsePath(path: string): Route {
  const [page, slug, mode] = path.split('/').filter(Boolean).map(decode);
  if (page === 'studio') return { page, slug };
  if (page === 'shared') return { page };
  if (page !== 'songs' || !slug) return { page: 'library' };
  return { page: 'song', slug, mode: mode === 'table' || mode === 'quiz' || mode === 'write' ? mode : 'line' };
}

interface Place { slug: string; mode: Mode }

export function songPath({ slug, mode }: Place, line = 0): string {
  const tail = mode === 'line' ? '' : `/${mode}`;
  return `/songs/${encodeURIComponent(slug.trim())}${tail}${line > 0 ? `?line=${line + 1}` : ''}`;
}

// The line index a "?line=12" asks for.
export function lineParam(search: string): number | null {
  const n = Number(new URLSearchParams(search).get('line'));
  return Number.isInteger(n) && n > 0 ? n - 1 : null;
}

// Opens a song or mode; what isn't given stays as it is.
export function openSong(to: Partial<Place>) {
  const path = songPath({ ...useSettings.getState(), ...to });
  if (path !== location.pathname) navigate(path);
}

// Links from before there were paths: #/play (the last song), #/studio/<slug>, #/library.
export function legacyPath(hash: string, last: Place): string | null {
  if (!hash.startsWith('#/')) return null;
  const [, page, slug] = hash.split('/');
  if (page === 'play') return songPath(last);
  if (page === 'studio') return `/studio${slug ? `/${slug}` : ''}`;
  return '/';
}

// Whether the app is served from this machine. Only there can the Studio edit the built-in
// songs; on the published site it adds and edits the visitor's own.
export const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.hostname.endsWith('.localhost');

export const studioHref = (slug: string) => `/studio/${encodeURIComponent(slug)}`;
