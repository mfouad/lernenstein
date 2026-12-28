import * as Tabs from '@radix-ui/react-tabs';
import { X } from 'lucide-react';
import { useSettings, wordKey } from '../store/settings.ts';
import type { AnalyzedSong } from '../types.ts';

const card = 'rounded-2xl border border-line bg-surface p-[18px]';

export function MyWordsCard({ song }: { song: AnalyzedSong | undefined }) {
  const { known, saved, toggleWord } = useSettings();
  const keys = new Set(song?.lines.flatMap((l) => l.tokens.map((t) => wordKey(t.lemma))) ?? []);
  const knownHere = [...keys].filter((k) => known[k]).length;
  const pct = keys.size ? Math.round((knownHere / keys.size) * 100) : 0;

  const exportCsv = () => {
    const rows = [['word', 'lemma', 'gloss', 'pos'], ...Object.values(saved).map((w) => [w.text, w.lemma, w.gloss, w.pos])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'lernenstein-flashcards.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className={card}>
      <div className="flex items-center justify-between">
        <span className="eyebrow">My words</span>
        <span className="font-mono text-xs text-muted">{pct}% of song known</span>
      </div>
      <div className="my-3 h-1.5 rounded-full bg-surface2"><div className="h-1.5 rounded-full bg-good" style={{ width: `${pct}%` }} /></div>
      <Tabs.Root defaultValue="saved">
        <div className="mb-2 flex items-center gap-1.5">
          <Tabs.List className="flex gap-1.5">
            {(['saved', 'known'] as const).map((t) => (
              <Tabs.Trigger key={t} value={t}
                className="cursor-pointer rounded-full border border-transparent px-3 py-1 text-[13px] font-semibold text-muted data-[state=active]:border-line2 data-[state=active]:bg-surface2 data-[state=active]:text-ink">
                {t === 'saved' ? `Saved · ${Object.keys(saved).length}` : `Known · ${Object.keys(known).length}`}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <button type="button" onClick={exportCsv} disabled={!Object.keys(saved).length}
            className="ml-auto cursor-pointer rounded-lg border border-line2 px-2.5 py-1 text-xs font-semibold text-muted disabled:opacity-40">Export CSV</button>
        </div>
        {(['saved', 'known'] as const).map((list) => {
          const items = Object.values(list === 'saved' ? saved : known);
          return (
            <Tabs.Content key={list} value={list}>
              <ul className="m-0 max-h-64 list-none overflow-auto p-0">
                {items.length === 0 && <li className="py-2 text-[13px] text-faint">{list === 'saved' ? 'Hover a word and press the bookmark to save it.' : 'Hover a word and press ✓ once you know it.'}</li>}
                {items.map((w) => (
                  <li key={w.key} className="flex items-center gap-2.5 border-t border-line py-2">
                    <span className="font-bold" style={{ color: `var(--pos-${w.pos})` }}>{w.lemma}</span>
                    <span className="flex-1 text-[13px] text-muted">{w.gloss}</span>
                    <button type="button" aria-label={`Remove ${w.lemma}`} onClick={() => toggleWord(list, w)}
                      className="grid size-6 cursor-pointer place-items-center rounded-lg text-muted hover:text-ink"><X size={13} /></button>
                  </li>
                ))}
              </ul>
            </Tabs.Content>
          );
        })}
      </Tabs.Root>
    </section>
  );
}
