import { cefrOf, levelRank } from '../data/categories.ts';
import type { LibraryItem } from '../types.ts';

export type Group = 'level' | 'genre';
export type LibraryGroup = [name: string, items: LibraryItem[]];

// Groups in the order they first appear; levels from easy to hard.
export function groupItems(items: LibraryItem[], by: Group): LibraryGroup[] {
  const map = new Map<string, LibraryItem[]>();
  for (const i of items) {
    const name = by === 'level' ? i.level || 'No level' : i.genre || 'No genre';
    map.set(name, [...(map.get(name) ?? []), i]);
  }
  return by === 'level' ? [...map].sort((a, b) => levelRank(a[0]) - levelRank(b[0])) : [...map];
}

// Songs are grouped as asked. Poems have a section of their own, always by level.
export const groupLibrary = (items: LibraryItem[], by: Group): { songs: LibraryGroup[]; poems: LibraryGroup[] } => ({
  songs: groupItems(items.filter((i) => i.kind === 'song'), by),
  poems: groupItems(items.filter((i) => i.kind === 'poem'), 'level'),
});

// "Beginner" → "Beginner · A2", to match the level on the cards.
export function groupTitle(name: string): string {
  const cefr = cefrOf(name);
  return cefr ? `${name} · ${cefr}` : name;
}
