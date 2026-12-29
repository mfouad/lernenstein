import { Flame, Zap } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { writeScore } from '../lib/write.ts';
import { usePlayback } from '../store/playback.ts';
import type { AnalyzedSong, LibraryItem } from '../types.ts';
import { ShareScore } from './ScoreCard.tsx';

// The running score and its share button, the same in the quiz (points) and in
// write mode (lines written without help). Whatever adds to it pops the badge
// and floats up; a streak of 3+ lights up the flame.
export function ScoreBar({ song, item, mode, bare }: { song: AnalyzedSong; item: LibraryItem; mode: 'quiz' | 'write'; bare?: boolean }) {
  const { score, streak, pop, written, active } = usePlayback(useShallow((s) => (
    { score: s.score, streak: s.streak, pop: s.pop, written: s.written, active: s.active })));
  const now = mode === 'quiz' ? { total: score, streak } : writeScore(song.lines, written, active);
  const label = mode === 'quiz' ? `${score} points` : `${now.total} ${now.total === 1 ? 'line' : 'lines'} written without help`;
  return (
    <div className="flex items-center gap-2">
      <div className="relative flex items-center gap-2" aria-live="polite">
        {now.streak >= 3 && (
          <span className="flex items-center gap-0.5 text-xs font-bold text-accent" title={`${now.streak} in a row`}>
            <Flame size={14} fill="currentColor" />{now.streak}
          </span>
        )}
        <span key={pop?.id ?? 0} data-testid="score" title={label} className={`flex items-center gap-1.5 rounded-full border border-accent px-3 py-1 font-mono text-base font-extrabold text-accent ${pop ? 'score-pop' : ''}`}>
          <Zap size={14} fill="currentColor" />{now.total}
        </span>
        {pop && (
          <span key={`+${pop.id}`} className="score-float pointer-events-none absolute -top-1 right-2 font-mono text-sm font-extrabold text-good">+{pop.points}</span>
        )}
      </div>
      <ShareScore song={song} item={item} mode={mode} bare={bare} />
    </div>
  );
}
