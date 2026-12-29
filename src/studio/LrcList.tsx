import { lrclibUrl, type LrcResult } from './lookup.ts';

// The hits of an LRCLIB search, to choose from. `chosen`: the lyrics link in use.
export function LrcList({ results, chosen, onChoose }: { results: LrcResult[]; chosen: string | null; onChoose: (r: LrcResult) => void }) {
  if (!results.length) return null;
  return (
    <ul className="m-0 mt-2 max-h-56 list-none overflow-auto p-0">
      {results.map((r) => (
        <li key={r.id}>
          <button type="button" onClick={() => onChoose(r)} aria-pressed={chosen === lrclibUrl(r.id)}
            className="flex w-full cursor-pointer items-center gap-3 rounded-[10px] border-0 bg-transparent px-2 py-1.5 text-left text-sm text-ink hover:bg-surface aria-pressed:bg-surface">
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.title}</span><span className="block truncate text-xs text-muted">{r.by}</span></span>
            <span className="font-mono text-xs text-muted">{Math.floor(r.duration / 60)}:{String(r.duration % 60).padStart(2, '0')}</span>
            <span className={`font-mono text-[10px] ${r.synced ? 'text-good' : 'text-faint'}`}>{r.synced ? 'synced' : 'plain'}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
