import type { AnalyzedSong } from '../types.ts';

// One piece per line of the song; a click goes there.
export function ProgressBar({ song, active, isDone, canOpen, onOpen, className = '' }: {
  song: AnalyzedSong; active: number | null; isDone: (i: number) => boolean; canOpen?: (i: number) => boolean; onOpen: (i: number) => void; className?: string;
}) {
  const total = song.lines.length;
  return (
    <div role="group" className={`flex h-2 items-center gap-[3px] ${className}`} aria-label={active == null ? 'Song progress, all lines done' : `Song progress, line ${active + 1} of ${total}`}>
      {song.lines.map((_, i) => (
        <button key={i} type="button" aria-label={`Go to line ${i + 1}`} disabled={canOpen && !canOpen(i)} onClick={() => onOpen(i)}
          className={`flex-1 cursor-pointer rounded-sm disabled:cursor-default ${i === active ? 'h-2 bg-accent' : isDone(i) ? 'h-1 bg-line2' : 'h-1 bg-line'}`} />
      ))}
    </div>
  );
}
