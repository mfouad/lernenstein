import { Download, Share2, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { buildQuiz } from '../lib/quiz.ts';
import { quizImage, quizText, type Answer, type QuizScore } from '../lib/quizImage.ts';
import { scoreImage, scoreText, type Score } from '../lib/scoreImage.ts';
import { wordSpans } from '../lib/write.ts';
import { usePlayback } from '../store/playback.ts';
import type { AnalyzedSong, LibraryItem } from '../types.ts';
import { keepFocus } from './HelpButton.tsx';

// As large as fits in the window with the buttons below it, up to --poster-max.
// --poster-top is the space taken above (the phone's video).
const poster = 'mx-auto aspect-[4/5] h-[clamp(12rem,min(100dvh-var(--poster-top,0px)-9rem,125vw-5rem),var(--poster-max,32rem))] rounded-xl';

// The score as a modal. The video stays visible and uncovered (YouTube terms,
// CLAUDE.md): the backdrop leaves it out (see index.css), and on phones the
// card sits in the space below it.
function ScoreModal({ bare, onClose, children }: { bare?: boolean; onClose: () => void; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => { card.current?.focus(); }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation(); // the app's own shortcuts wait
    if (e.key === 'Escape') onClose();
    if (e.key !== 'Tab') return;
    // Tab stays inside the card.
    const stops = [...card.current!.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)')];
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement === edge || (e.shiftKey && document.activeElement === card.current)) {
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
    }
  };
  return (
    <div data-score-modal onClick={onClose} onKeyDown={onKeyDown}
      style={{ '--poster-top': bare ? 'calc(3rem + env(safe-area-inset-top) + max(20dvh, 200px))' : '0px' } as CSSProperties}
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 px-4 pb-4 pt-[calc(var(--poster-top)+1rem)]">
      <div ref={card} role="dialog" aria-modal="true" aria-label="Score" tabIndex={-1} onClick={(e) => e.stopPropagation()}
        className="card-pop relative rounded-2xl border border-line2 bg-surface p-3 text-center text-ink shadow-2xl outline-none">
        {children}
        <button type="button" aria-label="Close" onClick={onClose}
          className="absolute -right-3 -top-3 grid size-9 cursor-pointer place-items-center rounded-full border border-line2 bg-surface text-ink shadow-lg hover:border-accent"><X size={18} /></button>
      </div>
    </div>
  );
}

// Write mode, how it's going so far: the lines written without help and the words in them,
// as the picture that gets shared.
export function ScoreCard({ song, item }: { song: AnalyzedSong; item: LibraryItem }) {
  const written = usePlayback((s) => s.written);
  const lines = song.lines.map((l, i) => ({ words: wordSpans(l.text).length, how: written[i] })).filter((l) => l.words > 0);
  const right = lines.filter((l) => l.how === 'own');
  const helped = lines.filter((l) => l.how === 'helped').length;
  const shown = lines.filter((l) => l.how === 'shown').length;
  const score: Score = { title: item.title, by: item.by, lines: right.length, allLines: lines.length, words: right.reduce((n, l) => n + l.words, 0) };
  const left = [helped && `${helped} with help`, shown && `${shown} shown`].filter(Boolean).join(', ');
  return <Poster score={score} draw={scoreImage} alt={scoreText(score)} note={left && `Not counted: ${left}`} />;
}

export function useQuizScore(song: AnalyzedSong, item: LibraryItem): QuizScore {
  const { solved, missed, score, best } = usePlayback(useShallow((s) => ({ solved: s.solved, missed: s.missed, score: s.score, best: s.best })));
  const answers = buildQuiz(song).flatMap((q, i): Answer[] => (q ? [!solved[i] ? 'open' : missed[i] ? 'later' : 'first'] : []));
  return { title: item.title, by: item.by, points: score, best, answers };
}

// Opens the mode's poster: an icon next to the score, or with `text` a full button.
export function ShareScore({ song, item, mode, bare, text }: { song: AnalyzedSong; item: LibraryItem; mode: 'quiz' | 'write'; bare?: boolean; text?: boolean }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const before = useRef<Element | null>(null); // where the focus was, such as write mode's field
  const show = () => { before.current = document.activeElement; setOpen(true); };
  const close = () => {
    setOpen(false);
    const back = before.current;
    (back instanceof HTMLElement && back !== document.body && back.isConnected ? back : button.current)?.focus();
  };
  return (
    <>
      <button ref={button} type="button" aria-label="Share score" title="Share score" aria-haspopup="dialog" onMouseDown={keepFocus} onClick={show}
        className={`cursor-pointer items-center justify-center rounded-xl border border-line2 bg-surface2 text-ink hover:border-accent ${text ? 'flex h-10 gap-1.5 text-sm font-semibold' : 'grid size-9'}`}>
        <Share2 size={16} className="text-accent" />{text && 'Share my score'}
      </button>
      {open && <ScoreModal bare={bare} onClose={close}>{mode === 'quiz' ? <QuizCard song={song} item={item} /> : <ScoreCard song={song} item={item} />}</ScoreModal>}
    </>
  );
}

function QuizCard({ song, item }: { song: AnalyzedSong; item: LibraryItem }) {
  const score = useQuizScore(song, item);
  return <Poster score={score} draw={quizImage} alt={quizText(score)} />;
}

// The picture that gets shared, with its buttons.
function Poster<S>({ score, draw, alt, note }: { score: S; draw: (score: S) => Promise<File | null>; alt: string; note?: string }) {
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const key = JSON.stringify(score);
  // Drawn before any click: Safari only opens the share menu straight from one.
  useEffect(() => {
    let stale = false;
    let url = '';
    draw(JSON.parse(key)).then((file) => {
      if (stale || !file) return;
      url = URL.createObjectURL(file);
      setPicture({ file, url });
    }, () => {});
    return () => { stale = true; if (url) URL.revokeObjectURL(url); setPicture(null); };
  }, [key, draw]);

  // The device's own share menu, with Instagram, Facebook or whatever else is
  // installed. Not every browser has one; the download works everywhere.
  const files = picture ? [picture.file] : [];
  const canShare = !!picture && !!navigator.canShare?.({ files });
  const share = () => { navigator.share({ files }).catch(() => {}); }; // closing the menu rejects too
  const button = 'flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-sm font-bold no-underline';

  return (
    <>
      {picture
        ? <img src={picture.url} alt={alt} className={`${poster} block`} />
        : <div role="img" aria-label={alt} className={`${poster} grid place-items-center bg-surface2 p-4 text-sm text-muted`}>{alt}</div>}
      {note && <p className="mb-0 mt-2 text-xs text-muted">{note}</p>}
      <div className="mt-2.5 flex h-10 gap-2">
        {canShare && <button type="button" onClick={share} className={`${button} bg-accent text-bg`}><Share2 size={15} />Share</button>}
        {picture && <a href={picture.url} download={picture.file.name} className={`${button} border border-line2 bg-surface2 text-ink hover:border-accent`}><Download size={15} />Save image</a>}
      </div>
    </>
  );
}
