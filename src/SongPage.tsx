import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useSearch } from 'wouter';
import { navigate, usePathname } from 'wouter/use-browser-location';
import App from './App.tsx';
import { lineParam, songPath, type Route } from './lib/route.ts';
import { currentLibrary } from './studio/draft.ts';
import { QUIZ_RESET, usePlayback } from './store/playback.ts';
import { useSettings } from './store/settings.ts';

const MODE_NAMES = { line: '', table: 'Full lyrics', quiz: 'Quiz', write: 'Write' };

// A song's address decides what is open; the settings follow it, so the rest of
// the app reads the mode from there (and remembers the last one).
export function SongPage({ route }: { route: Extract<Route, { page: 'song' }> }) {
  const path = usePathname(); // still encoded, as songPath() writes it
  const search = useSearch();
  const { slug, mode, set } = useSettings();
  const library = useMemo(currentLibrary, []);
  const item = library.find((i) => i.slug.trim() === route.slug && i.source !== 'link');

  // An unknown song goes to the library, an unknown mode to a known one.
  const proper = item ? songPath({ slug: item.slug, mode: route.mode }) : '/';
  useLayoutEffect(() => {
    if (path !== proper) navigate(proper + (item && search ? `?${search}` : ''), { replace: true });
  }, [path, proper, search, item]);

  useLayoutEffect(() => {
    if (!item || (slug === item.slug && mode === route.mode)) return;
    set({ slug: item.slug, mode: route.mode });
  }, [item, slug, mode, route.mode, set]);

  // Another song starts from the top.
  useLayoutEffect(() => {
    usePlayback.getState().set({ active: 0, pass: 0, seekTo: null, startAt: null, playUntil: null, ...QUIZ_RESET, time: 0, playing: false });
    scrollTo(0, 0);
  }, [item?.slug]);

  const name = item && [item.title, MODE_NAMES[route.mode]].filter(Boolean).join(' · ');
  useEffect(() => {
    if (!name) return;
    document.title = `${name} – Lernenstein`;
    return () => { document.title = 'Lernenstein'; };
  }, [name]);

  return item ? <App library={library} item={item} startLine={lineParam(search)} /> : null;
}
