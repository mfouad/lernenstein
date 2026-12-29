import type { CSSProperties } from 'react';
import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { shortTranslation } from '../lib/gloss.ts';
import { usePlayback } from '../store/playback.ts';
import { useSettings } from '../store/settings.ts';
import type { AnalyzedSong } from '../types.ts';
import { fmt } from './FullLine.tsx';
import { LevelBar } from './LevelBar.tsx';
import { ChunkStrip } from './ChunkStrip.tsx';

// Every line as a chunk strip (see ChunkStrip), with its translation to the side,
// or below where there is no room.
export function LyricsTable({ song }: { song: AnalyzedSong }) {
  const { active, goTo } = usePlayback(useShallow((s) => ({ active: s.active, goTo: s.goTo })));
  const { learned, gstyle, showLines } = useSettings();
  const activeRef = useRef<HTMLDivElement>(null);
  useEffect(() => { activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [active]);
  const side = showLines && song.lines.some((l) => l.translation);
  const marks = gstyle === 'grammar';

  return (
    <section className="@container rounded-2xl border border-line bg-surface px-6 pb-3 pt-6">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <span className="eyebrow">Full lyrics</span>
        {marks && (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-6 bg-(--slot-2)" />verb … its partner at the end</span>
            <span className="flex items-center gap-1.5"><span className="size-3 rounded border border-(--slot-1)" />who does it</span>
            <span>click a line to play it</span>
          </span>
        )}
      </div>
      {song.lines.map((line, li) => {
        const isActive = li === active;
        const q = line.question && marks && learned.includes(line.question === 'w' ? 'wQuestion' : 'ynQuestion') ? line.question : null;
        return (
          <div key={li} ref={isActive ? activeRef : undefined} onClick={() => goTo(li, line.time)}
            className={`grid cursor-pointer grid-cols-[64px_minmax(0,1fr)] border-b border-line py-2.5 ${side ? '@2xl:grid-cols-[64px_minmax(0,1fr)_minmax(0,15rem)]' : ''} ${isActive ? 'rounded-xl bg-surface2 shadow-[inset_3px_0_0_var(--accent)]' : ''}`}>
            <span className="flex flex-col items-start gap-1 pl-3 pt-1">
              <span className="font-mono text-[11px] text-faint">{line.time != null ? fmt(line.time) : ''}</span>
              <LevelBar level={line.level} reason={line.levelReason} stacked />
              {q && <Tag color={`var(--slot-${q === 'w' ? 1 : 2})`}>{q === 'w' ? 'W-?' : 'JA/NEIN?'}</Tag>}
            </span>
            <div className="min-w-0">
              {line.tokens.length > 0
                ? <ChunkStrip tokens={line.tokens} size="sm" />
                : <div className="text-sm text-faint">{line.text}</div>}
            </div>
            {side && line.translation && (
              <p lang="en" data-testid="line-translation" className="col-start-2 m-0 pt-1 text-sm leading-snug text-muted @2xl:col-start-3 @2xl:border-l @2xl:border-line @2xl:px-4 @2xl:pt-1.5">{shortTranslation(line.translation)}</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

function Tag({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="rounded-full px-1.5 font-mono text-[9px] font-bold tracking-wide"
      style={{ background: color, color: 'var(--on)' } as CSSProperties}>
      {children}
    </span>
  );
}
