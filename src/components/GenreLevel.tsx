import { cefrOf } from '../data/categories.ts';
import type { LibraryItem } from '../types.ts';
import { GenreIcon } from './GenreIcon.tsx';
import { LevelBar } from './LevelBar.tsx';

// What a library card says about its entry: the genre (or that it is a poem) and the level.
export function GenreLevel({ item, className = '' }: { item: LibraryItem; className?: string }) {
  const genre = item.genre || (item.kind === 'poem' ? 'Poem' : 'No genre');
  const cefr = cefrOf(item.level);
  return (
    <span className={`flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 ${className}`}>
      <span className="flex items-center gap-1.5 rounded-full border border-line2 bg-surface2 px-2 py-1 text-xs font-semibold leading-tight text-ink">
        <GenreIcon genre={genre} size={14} />{genre}
      </span>
      {cefr ? <LevelBar level={cefr} reason={item.level} /> : <span className="shrink-0 text-xs text-muted">{item.level || 'No level'}</span>}
    </span>
  );
}
