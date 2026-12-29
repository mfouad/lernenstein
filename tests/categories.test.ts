import { expect, it } from 'vitest';
import raw from '../data/library.json';
import { GENRE_ICONS } from '../src/components/GenreIcon.tsx';
import { GENRES, knownGenre, levelRank, LEVELS } from '../src/data/categories.ts';
import { loadLibrary, type RawLibrary } from '../src/data/library.ts';

it('every entry of the library has a listed genre and level', () => {
  for (const i of loadLibrary(raw as RawLibrary)) {
    expect(LEVELS.map(([name]) => name), i.slug).toContain(i.level);
    if (i.genre) expect(GENRES, i.slug).toContain(i.genre);
  }
});

it('every genre has an icon of its own', () => {
  expect(new Set(GENRES.map((g) => GENRE_ICONS[g] ?? 'missing')).size).toBe(GENRES.length);
  expect(Object.keys(GENRE_ICONS)).toEqual(expect.arrayContaining(GENRES));
});

it('turns old free text into a listed genre, and keeps what fits none', () => {
  expect(['Pop / Ballad', 'Liedermacher / Folk', 'Pop-Rap', 'Rock', 'Polka', ''].map(knownGenre)).toEqual(['Pop', 'Folk', 'Hip-Hop', 'Rock', 'Polka', undefined]);
});

it('orders levels from easy to hard, unknown ones last', () => {
  expect(['Other', 'Advanced', 'Beginner / Intermediate', 'Beginner'].sort((a, b) => levelRank(a) - levelRank(b))).toEqual(['Beginner', 'Beginner / Intermediate', 'Advanced', 'Other']);
});
