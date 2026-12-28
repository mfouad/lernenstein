import { Headphones } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { versesRange } from '../lib/write.ts';
import { usePlayback } from '../store/playback.ts';
import type { AnalyzedSong, LibraryItem } from '../types.ts';

// Keeps the focus (and a phone's keyboard) where it is, such as on write mode's field.
export const keepFocus = (e: MouseEvent) => e.preventDefault();

export function HelpButton({ label, title, onClick, disabled, pressed, className = 'h-11 min-w-12', children }: { label: string; title: string; onClick: () => void; disabled?: boolean; pressed?: boolean; className?: string; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={title} disabled={disabled} aria-pressed={pressed} onMouseDown={keepFocus} onClick={onClick}
      className={`grid cursor-pointer place-items-center rounded-xl border-2 bg-surface2 px-2 text-lg font-extrabold hover:border-accent disabled:cursor-default disabled:opacity-40 disabled:hover:border-line2 ${className} ${pressed ? 'border-accent text-accent' : 'border-line2 text-ink'}`}>
      {children}
    </button>
  );
}

// Quiz and write mode: hear the lines around the active one. The player stops by itself (see PlayerCard).
export function PlayVerses({ song, item, onPlay, className }: { song: AnalyzedSong; item: LibraryItem; onPlay?: () => void; className?: string }) {
  const active = usePlayback((s) => s.active);
  const range = versesRange(song.lines, active);
  const play = () => {
    if (range) usePlayback.getState().set({ seekTo: range.from, playUntil: range.to, restart: true });
    onPlay?.();
  };
  return (
    <HelpButton label="Play verses" disabled={!item.youtubeId || !range} onClick={play} className={className}
      title={!item.youtubeId ? 'This song has no video' : !range ? 'This text has no timings' : 'Play verses: the line before, this line and the next one'}>
      <Headphones size={20} />
    </HelpButton>
  );
}
