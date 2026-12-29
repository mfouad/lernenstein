import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import LibraryPage from '../src/components/LibraryPage.tsx';
import { groupLibrary } from '../src/lib/groupLibrary.ts';
import type { LibraryItem } from '../src/types.ts';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })); localStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const item = (slug: string, kind: LibraryItem['kind'], level: string, genre?: string): LibraryItem => ({
  slug, kind, level, genre, title: slug, by: '', youtubeId: null, lyricsUrl: null, source: 'static', rights: 'pd', why_it_works: '',
});

it('keeps poems apart from the songs, by level from easy to hard, however the songs are grouped', () => {
  const items = [item('p1', 'poem', 'Advanced'), item('s1', 'song', 'Intermediate', 'Pop'), item('p2', 'poem', 'Beginner'), item('p3', 'poem', ''), item('s2', 'song', 'Beginner')];
  const names = (by: 'genre' | 'level') => {
    const { songs, poems } = groupLibrary(items, by);
    return [songs.map(([n]) => n), poems.map(([n]) => n)];
  };
  expect(names('genre')).toEqual([['Pop', 'No genre'], ['Beginner', 'Advanced', 'No level']]);
  expect(names('level')).toEqual([['Beginner', 'Intermediate'], ['Beginner', 'Advanced', 'No level']]);
});

it('every card shows its genre and level, and poems stay in their section', () => {
  render(<LibraryPage />);
  const poems = () => within(screen.getByRole('region', { name: 'Poems' }));
  const card = screen.getByRole('link', { name: 'Play Du Hast' }).closest('li')!;
  within(card).getByText('Metal');
  within(card).getByRole('img', { name: 'Level A1' });
  for (const li of screen.getAllByRole('listitem').filter((l) => l.querySelector('[aria-label^="Favourite"]'))) within(li).getByRole('img', { name: /^Level / });
  const before = poems().getAllByRole('heading').map((h) => h.textContent);
  fireEvent.click(screen.getByRole('radio', { name: 'Level' }));
  expect(poems().getAllByRole('heading').map((h) => h.textContent)).toEqual(before);
  expect(screen.getAllByRole('link', { name: 'Play Erlkönig' })).toHaveLength(1);
});
