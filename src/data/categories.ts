import type { Cefr } from '../ai/levels.ts';

// The genres and levels an entry can have. The Studio offers exactly these.
export const GENRES = [
  'Pop', 'Rock', 'Metal', 'Indie', 'Hip-Hop', 'Electronic', 'Neue Deutsche Welle', 'Schlager',
  'Chanson', 'Folk', 'Classical', "Children's Song", 'Disney', 'Movies', 'Musical',
];

// From easiest to hardest, with roughly the CEFR level a learner needs.
export const LEVELS: [name: string, cefr: Cefr][] = [
  ['Absolute Beginner', 'A1'], ['Beginner', 'A2'], ['Beginner / Intermediate', 'B1'], ['Intermediate', 'B2'], ['Advanced', 'C1'],
];

export const levelRank = (level: string) => LEVELS.findIndex(([name]) => name === level) + 1 || LEVELS.length + 1;

export const cefrOf = (level: string): Cefr | undefined => LEVELS.find(([name]) => name === level)?.[1];

// Free text from before there was a list: "Pop / Ballad" counts as its first genre.
const OLD: Record<string, string> = {
  'Pop / New Wave': 'Neue Deutsche Welle', 'Industrial Metal': 'Metal', 'Indie Pop': 'Indie',
  'Pop-Rap': 'Hip-Hop', 'Nursery Rhyme': "Children's Song", Liedermacher: 'Folk',
  'Singer-Songwriter': 'Pop', 'Musical & Film': 'Movies',
};

// The listed genre for a stored one; one that fits none stays as it is.
export function knownGenre(genre: string | undefined): string | undefined {
  if (!genre || GENRES.includes(genre)) return genre || undefined;
  const first = genre.split(' / ')[0].trim();
  return OLD[genre] ?? OLD[first] ?? (GENRES.includes(first) ? first : genre);
}
