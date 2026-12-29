import { averageLevel, CEFR, type Cefr } from '../ai/levels.ts';
import { LevelBar } from '../components/LevelBar.tsx';
import { LEVELS } from '../data/categories.ts';

// The average of the line levels, as a hint for the song's Level field, which is set by hand.
export function SongLevel({ levels }: { levels: (Cefr | '')[] }) {
  const song = averageLevel(levels);
  if (!song) return null;
  return (
    <p data-testid="song-level" className="mb-0 mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-semibold">Song level: {LEVELS.find(([, cefr]) => cefr === song.level)?.[0]}</span>
      <LevelBar level={song.level} />
      <span className="text-xs text-muted">Average {song.mean.toFixed(1)} of {CEFR.length} · Lines: {CEFR.map((c) => `${c} ${song.counts[c]}`).join(', ')}</span>
    </p>
  );
}
