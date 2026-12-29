import { AudioWaveform, Baby, Castle, Clapperboard, Drama, Feather, Flame, Guitar, Headphones, Leaf, MicVocal, Music, Piano, Radio, Star, Trees, Wine, type LucideIcon } from 'lucide-react';

// One icon per genre in GENRES, and one for poems.
export const GENRE_ICONS: Record<string, LucideIcon> = {
  Pop: Star, Rock: Guitar, Metal: Flame, Indie: Leaf, 'Hip-Hop': MicVocal, Electronic: AudioWaveform,
  'Neue Deutsche Welle': Radio, Schlager: Headphones, Chanson: Wine, Folk: Trees, Classical: Piano,
  "Children's Song": Baby, Disney: Castle, Movies: Clapperboard, Musical: Drama, Poem: Feather, Poems: Feather,
};

// The icon beside a genre's name; a genre that isn't listed gets a plain note.
export function GenreIcon({ genre, size }: { genre: string; size: number }) {
  const Icon = GENRE_ICONS[genre] ?? Music;
  return <Icon size={size} aria-hidden className="shrink-0 text-accent" />;
}
