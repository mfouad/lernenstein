import { CircleHelp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { QuizQuestion } from '../lib/quiz.ts';
import { usePlayback } from '../store/playback.ts';
import type { AnalyzedSong, LibraryItem } from '../types.ts';
import { PlayVerses } from './HelpButton.tsx';

// The words to pick from under the hidden one. A right pick fills the gap and
// moves on to the next line; a wrong one is crossed out. The song only plays
// when asked to, with "Play verses".
export function QuizOptions({ song, item, line, question, solved, advance }: { song: AnalyzedSong; item: LibraryItem; line: number; question: QuizQuestion | null; solved: boolean; advance: () => void }) {
  const [wrong, setWrong] = useState<string[]>([]);
  useEffect(() => setWrong([]), [line]);

  useEffect(() => () => usePlayback.getState().set({ playUntil: null, pop: null }), []); // leaving the mode

  // After a right pick, `advance` moves on once the gap has shown its word.
  const advanceRef = useRef(advance);
  advanceRef.current = advance;
  useEffect(() => {
    if (!solved) return;
    const id = setTimeout(() => advanceRef.current(), 700);
    return () => clearTimeout(id);
  }, [solved, line]);

  const pick = (option: string) => {
    if (!question || solved || wrong.includes(option)) return;
    const pb = usePlayback.getState();
    if (option !== question.answer) {
      setWrong((w) => [...w, option]);
      pb.set({ streak: 0, missed: { ...pb.missed, [line]: true } });
      return;
    }
    // A clean answer earns more, and a streak adds a bonus; one that took a
    // wrong pick earns a little.
    const clean = !pb.missed[line];
    const streak = clean ? pb.streak + 1 : 0;
    const points = clean ? 10 + Math.min(streak - 1, 9) * 2 : 3;
    pb.set({
      solved: { ...pb.solved, [line]: true },
      score: pb.score + points,
      streak,
      best: Math.max(pb.best, streak),
      pop: { id: (pb.pop?.id ?? 0) + 1, points },
    });
  };

  const hinted = usePlayback((s) => !!s.hints[line]);
  const hint = () => {
    if (!question || solved) return;
    const pb = usePlayback.getState();
    pb.set({ hints: { ...pb.hints, [line]: true } });
  };

  // 1–4 pick an option, H shows the hint.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'h' || e.key === '?') { hint(); return; }
      const option = question?.options[Number(e.key) - 1];
      if (option) pick(option);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!question) return <div className="h-16" />;
  return (
    <div className="flex items-center gap-2.5 md:gap-3">
    <div role="group" aria-label="Pick the hidden word" className="grid min-w-0 flex-1 grid-cols-2 gap-2.5 md:flex md:min-h-16 md:flex-wrap md:items-center md:justify-center">
      {question.options.map((o, i) => {
        const right = solved && o === question.answer;
        const bad = wrong.includes(o);
        return (
          <button key={o} type="button" disabled={solved || bad} onClick={() => pick(o)}
            className={`flex h-11 min-w-0 cursor-pointer items-center justify-center gap-2.5 rounded-xl border-2 px-3 text-lg font-bold md:h-14 md:max-w-full md:justify-start md:px-4 md:text-xl 2xl:px-5 2xl:text-2xl ${right ? 'border-good bg-surface2 text-good' : bad ? 'border-line text-faint line-through decoration-2 opacity-60' : 'border-line2 bg-surface2 text-ink hover:border-accent'} disabled:cursor-default`}>
            <span className="font-mono text-[11px] font-semibold text-faint">{i + 1}</span><span className="truncate">{o}</span>
          </button>
        );
      })}
    </div>
    <div className="flex shrink-0 flex-col gap-2.5 self-stretch md:contents">
    <PlayVerses song={song} item={item} className="min-h-11 w-11 flex-1 md:order-first md:size-14 md:flex-none" />
    <button type="button" aria-label="Show a hint: the word's translation" title="Hint (H)" aria-pressed={hinted} disabled={solved || hinted} onClick={hint}
      className={`grid min-h-11 w-11 flex-1 cursor-pointer place-items-center rounded-xl border-2 md:size-14 md:flex-none ${hinted ? 'border-accent text-accent' : 'border-line2 bg-surface2 text-muted hover:border-accent hover:text-ink'} disabled:cursor-default`}>
      <CircleHelp size={24} />
    </button>
    </div>
    </div>
  );
}
