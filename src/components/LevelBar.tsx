import { CEFR, type Cefr } from '../ai/levels.ts';

const COLOR: Record<Cefr, string> = { A1: 'var(--good)', A2: 'var(--good)', B1: 'var(--en)', B2: 'var(--en)', C1: 'var(--bad)' };

// How hard a line is: one dash for A1, up to five for C1. Lines without a level show nothing.
// The tooltip says why, if the model gave a reason.
export function LevelBar({ level, reason, stacked, className = '' }: { level?: Cefr; reason?: string; stacked?: boolean; className?: string }) {
  if (!level) return null;
  const rank = CEFR.indexOf(level) + 1;
  return (
    <span role="img" aria-label={`Level ${level}`} title={`Level ${level}: ${reason || `${rank} of ${CEFR.length}, from A1 (easy) to C1 (hard)`}`}
      className={`inline-flex shrink-0 ${stacked ? 'flex-col items-start gap-1' : 'items-center gap-2'} ${className}`}>
      <span className="font-mono text-[11px] font-bold leading-none" style={{ color: COLOR[level] }}>{level}</span>
      <span className="flex gap-0.5">
        {CEFR.map((l, i) => <span key={l} className="h-1 w-1.5 rounded-full" style={{ background: i < rank ? COLOR[level] : 'var(--line2)' }} />)}
      </span>
    </span>
  );
}
