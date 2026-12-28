import { HardDrive } from 'lucide-react';
import type { LibraryItem } from '../types.ts';
import { isLocalOnly } from '../studio/draft.ts';
import { SharedBy } from './SharedBy.tsx';

// Songs that exist only in this browser: a filter for them, and a note on each.
export function MineFilter({ count, on, onChange, className }: { count: number; on: boolean; onChange: (on: boolean) => void; className: string }) {
  if (!count) return null;
  return (
    <button type="button" aria-pressed={on} onClick={() => onChange(!on)} title="Show only the songs saved in this browser"
      className={`flex cursor-pointer items-center gap-1.5 border font-semibold ${on ? 'border-accent bg-accent text-on' : 'border-line2 bg-surface2 text-ink'} ${className}`}>
      <HardDrive size={15} />Only on this device · {count}
    </button>
  );
}

export function MineNote({ item, plain }: { item: LibraryItem; plain?: boolean }) {
  if (!isLocalOnly(item)) return null;
  return (
    <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted">
      <HardDrive size={12} className="shrink-0" aria-label="On this device" />
      <span className="truncate">{item.sharedBy ? <SharedBy name={item.sharedBy} plain={plain} /> : 'On this device'}</span>
    </span>
  );
}
