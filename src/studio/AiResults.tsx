import { useState } from 'react';
import { LevelBar } from '../components/LevelBar.tsx';
import { linesToAsk, wordsToAsk, type SongGlosses } from '../ai/glosses.ts';

// What is saved for a song, line by line, to check it by eye. Words that got
// several meanings and words without one stand out.
export function AiResults({ glosses, lines }: { glosses: SongGlosses; lines: string[] }) {
  const [only, setOnly] = useState<'all' | 'several' | 'missing'>('all');
  const asked = wordsToAsk(lines);
  const byId = new Map(glosses.words.map((w) => [w.id, w]));
  const meanings = new Map<string, Set<string>>();
  for (const w of glosses.words) {
    const key = w.word.toLowerCase();
    meanings.set(key, (meanings.get(key) ?? new Set()).add(`${w.type} ${w.meaning.toLowerCase()}`));
  }
  const rows = asked.map((w) => {
    const found = byId.get(w.id);
    const gloss = found?.word === w.text ? found : undefined;
    return { ...w, gloss, several: (meanings.get(w.text.toLowerCase())?.size ?? 0) > 1 };
  });
  const several = rows.filter((r) => r.several);
  const missing = rows.filter((r) => !r.gloss);
  const shown = only === 'several' ? several : only === 'missing' ? missing : rows;
  const cell = 'border-t border-line px-2 py-1 text-left align-top';

  return (
    <details open className="mt-3">
      <summary className="cursor-pointer text-sm font-semibold">Results <span className="font-normal text-muted">({rows.length - missing.length} of {rows.length} words, from {glosses.model})</span></summary>
      <div role="group" aria-label="Show" className="my-2 flex flex-wrap gap-1.5">
        {([['all', `All · ${rows.length}`], ['several', `Several meanings · ${several.length}`], ['missing', `Missing · ${missing.length}`]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={only === id} onClick={() => setOnly(id)}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold ${only === id ? 'border-accent text-accent' : 'border-line2 text-muted'}`}>{label}</button>
        ))}
      </div>
      <div className="max-h-[28rem] overflow-auto rounded-[10px] border border-line2">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 bg-surface2">
            <tr>{['#', 'Word', 'Meaning', 'Base', 'Type'].map((h) => <th key={h} className="px-2 py-1.5 text-left font-semibold text-muted">{h}</th>)}</tr>
          </thead>
          {linesToAsk(lines).map((line, i) => {
            const words = shown.filter((r) => r.line === line);
            if (!words.length) return null;
            return (
              <tbody key={line}>
                <tr><th colSpan={5} scope="rowgroup" className="border-t border-line2 bg-surface2 px-2 py-1.5 text-left font-semibold">
                  <span className="flex items-center justify-between gap-2">{line}
                    <span className="flex items-center gap-2 text-right font-normal text-muted">{glosses.reasons?.[i]}<LevelBar level={glosses.levels?.[i] || undefined} /></span>
                  </span>{glosses.translations?.[i] && <span className="block font-normal text-muted">{glosses.translations[i]}</span>}
                </th></tr>
                {words.map((w) => (
                  <tr key={w.id}>
                    <td className={`${cell} font-mono text-faint`}>{w.id}</td>
                    <td className={`${cell} font-semibold`}>{w.text}</td>
                    <td className={`${cell} ${w.gloss ? (w.several ? 'font-semibold text-en' : '') : 'text-bad'}`}>{w.gloss?.meaning ?? 'missing'}</td>
                    <td className={`${cell} text-muted`}>{w.gloss?.base}</td>
                    <td className={`${cell} text-muted`}>{w.gloss?.type}</td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
        {!shown.length && <p className="m-0 p-3 text-xs text-muted">None.</p>}
      </div>
    </details>
  );
}
