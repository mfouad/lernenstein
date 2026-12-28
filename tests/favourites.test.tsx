import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { favouritesOf } from '../src/components/Favourite.tsx';
import LibraryPage from '../src/components/LibraryPage.tsx';
import { useSettings } from '../src/store/settings.ts';
import { currentLibrary } from '../src/studio/draft.ts';

const KEY = 'lernenstein-settings';
const top = () => screen.queryByRole('region', { name: 'Favourites' });
const stored = () => JSON.parse(localStorage.getItem(KEY)!).state.favourites;
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear(); useSettings.setState({ favourites: [] }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('the section appears with the first favourite, is stored, and goes with the last', () => {
  render(<LibraryPage />);
  expect(top()).toBeNull();
  const [a, b] = currentLibrary();
  const heart = (title: string) => screen.getAllByRole('button', { name: `Favourite ${title}` })[0];
  fireEvent.click(heart(a.title));
  fireEvent.click(heart(b.title));
  expect(within(top()!).getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getAllByRole('region').indexOf(top()!)).toBe(1); // right after the carousel
  expect(stored()).toEqual([b.slug, a.slug]);
  fireEvent.click(heart(a.title));
  fireEvent.click(heart(b.title));
  expect(top()).toBeNull();
  expect(stored()).toEqual([]);
});

it('skips favourites whose song is gone', () => {
  const [a] = currentLibrary();
  expect(favouritesOf(currentLibrary(), ['gone', a.slug, a.slug])).toEqual([a]);
  useSettings.setState({ favourites: ['gone'] });
  render(<LibraryPage />);
  expect(top()).toBeNull();
});

it('loads settings with no list, or something else in its place', async () => {
  for (const favourites of [undefined, null, 'x', { a: 1 }]) {
    localStorage.setItem(KEY, JSON.stringify({ state: { favourites }, version: 4 }));
    await useSettings.persist.rehydrate();
    expect(useSettings.getState().favourites).toEqual([]);
  }
});
