import { Check, Eye, Languages, Lightbulb, Plus, RotateCcw, TextQuote, Trash2, Wrench } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { glossRow, shortGloss, shortTranslation } from '../lib/gloss.ts';
import { addApostrophe, addNextLetter, addNextWord, askedAt, canWrite, checkLine, fixIssue, glossOf, leftovers, misspelling, passes, standIns, wordSpans, type Issue } from '../lib/write.ts';
import { wordType } from '../lib/wordType.ts';
import { usePlayback, type Written } from '../store/playback.ts';
import { useSettings } from '../store/settings.ts';
import type { AnalyzedLine, AnalyzedSong, LibraryItem } from '../types.ts';
import { HelpButton, keepFocus, PlayVerses } from './HelpButton.tsx';
import { LevelBar } from './LevelBar.tsx';
import { ProgressBar } from './ProgressBar.tsx';
import { ScoreBar } from './ScoreBar.tsx';
import { ScoreCard } from './ScoreCard.tsx';

// Write mode: type the lyrics from memory, line by line. A word is underlined
// from the first letter that can't be right, with a hint and the fix below the field right away;
// a click on an older mark shows its own. A right line moves on to the next one
// by itself. A "?" turns into the next right letter and shows the word's hint. ä, ö, ü and ß may be typed as a, o, u and ss: that gets a softer
// mark and counts as right. A shortened word (wär') may be written in full (wäre), and an apostrophe is filled in.
// `bare` is the phone's play mode: the lines written so far shrink, so the
// field stays above the on-screen keyboard.
export function WriteMode({ song, item, bare }: { song: AnalyzedSong; item: LibraryItem; bare?: boolean }) {
  const active = usePlayback((s) => s.active);
  const written = usePlayback((s) => s.written);
  const { writeEnglish, writeGlosses, set } = useSettings();
  const [text, setText] = useState('');
  const [final, setFinal] = useState(false); // Enter was pressed on this text
  const [helped, setHelped] = useState(false);
  const [caret, setCaret] = useState<number | null>(null); // the hint is for the mistake here, if there is one
  const [asked, setAsked] = useState<number | null>(null); // the word a "?" was typed for
  const ownMark = useRef(false); // the line just written ends with "?": typing it isn't asking for help
  const rest = useRef<string[]>([]); // letters of the line just written that may still come (see leftovers)
  const field = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const clear = () => { setText(''); setFinal(false); setHelped(false); setCaret(null); setAsked(null); };
  // Another line was picked: start it empty.
  const [shown, setShown] = useState(active);
  if (shown !== active) { setShown(active); clear(); }

  // Start on a line that has words.
  const line = song.lines[active] as AnalyzedLine | undefined;
  useEffect(() => {
    if (line && canWrite(line)) return;
    const i = song.lines.findIndex(canWrite);
    if (i >= 0) usePlayback.getState().goTo(i, null);
  }, [song, line]);
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [active, written]);
  useEffect(() => () => usePlayback.getState().set({ playUntil: null, pop: null }), []); // leaving the mode

  if (!line) return null;
  const finished = song.lines.some(canWrite) && song.lines.every((l, i) => !canWrite(l) || written[i]);
  const check = checkLine(line.text, text, final);
  const { issues } = check;
  const mistakes = issues.filter((i) => !passes(i));
  const left = wordSpans(line.text).length - check.next;
  // Where a wrong word touches a gap, the caret inside the word means the word, at its edge the gap.
  const touched = caret == null ? [] : issues.filter((i) => caret >= i.start && caret <= i.end);
  const issue = touched.find((i) => caret! > i.start && caret! < i.end) ?? touched.find((i) => i.kind === 'missing') ?? touched[0]
    ?? mistakes.at(-1) ?? issues.at(-1); // otherwise the latest mistake, or the latest missing umlaut

  // The hint asked for stays until the next word is begun, or a mistake needs its own.
  const hinted = asked != null && !touched.length && !issues.some((i) => i.open) && asked === check.next - (check.open ? 0 : 1) ? asked : null;

  const finishLine = (how: Written) => {
    const pb = usePlayback.getState();
    const all = { ...pb.written, [active]: how };
    const open = (i: number) => canWrite(song.lines[i]) && !all[i];
    const rest = song.lines.map((_, i) => i).filter(open);
    pb.set({ written: all, active: rest.find((i) => i > active) ?? rest[0] ?? active, pass: 0, ...(how === 'own' && pb.written[active] !== 'own' ? { pop: { id: (pb.pop?.id ?? 0) + 1, points: 1 } } : {}) });
    clear();
  };

  // `help`: the app wrote (part of) this text.
  const update = (value: string, { help = false, composing = false, enter = false } = {}) => {
    const flat = value.replace(/\s*\n\s*/g, ' ');
    const at = composing || help || (ownMark.current && flat.trim() === '?') ? -1 : askedAt(line.text, flat);
    if (!composing) {
      ownMark.current = false;
      const typed = flat.trim().toLowerCase();
      const more = text || !typed || line.text.toLowerCase().match(/\p{L}/u)?.[0] === typed[0] ? [] : rest.current.filter((r) => r.startsWith(typed));
      rest.current = more.map((r) => r.slice(typed.length)).filter(Boolean);
      if (more.length) { setText(''); return; }
    }
    if (at >= 0) {
      const kept = flat.slice(0, at) + flat.slice(at + 1).replaceAll('?', '');
      const more = addNextLetter(line.text, kept);
      setAsked(more?.index ?? null);
      setCaret(null);
      update(more?.text ?? kept, { help: !!more });
      return;
    }
    // Nothing before the first word counts, such as the last line's full stop.
    const next = composing ? value : flat.replace(/^[^\p{L}\p{N}]+/u, '');
    // Phone keyboards still own a word they are composing: judge it afterwards.
    if (!composing && checkLine(line.text, next, enter).done) { finishLine(help || helped ? 'helped' : 'own'); ownMark.current = /\?[^\p{L}\p{N}]*$/u.test(line.text); rest.current = leftovers(line.text, next); return; }
    // Not while deleting, or the apostrophe could never be removed.
    setText(!composing && next.length > text.length ? addApostrophe(line.text, next) : next);
    setFinal(enter);
    if (help) setHelped(true);
  };
  const assist = (value: string, help = true) => {
    // A word left out is added before one that may still be half-typed.
    update(check.open && issue?.kind === 'missing' && value.endsWith(check.open.text) ? value : value.trimEnd() + ' ', { help });
    setCaret(null);
    field.current?.focus();
  };

  const again = () => { clear(); usePlayback.getState().set({ written: {}, active: song.lines.findIndex(canWrite) }); };

  const past = song.lines.map((l, i) => ({ l, i })).filter(({ l, i }) => canWrite(l) && (finished || i < active));

  const status = !issues.length && final && left > 0 ? `Right so far · ${left} more ${left === 1 ? 'word' : 'words'}` : '';

  return (
    <section className={bare ? 'flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2' : 'flex min-h-[420px] flex-col rounded-2xl border border-line bg-surface px-6 pb-6 pt-4 md:px-10'}>
      {!bare && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="eyebrow">Write from memory</span>
            {!finished && <LevelBar level={line.level} reason={line.levelReason} />}
          </div>
          <div className="flex items-center gap-4">
            <ScoreBar song={song} item={item} mode="write" />
            <span className="font-mono text-xs text-faint">Line {active + 1} / {song.lines.length}</span>
          </div>
        </div>
      )}

      <div ref={list} aria-label="Lines written so far" role="list"
        className={`grid shrink-0 content-start gap-1.5 overflow-y-auto ${finished ? 'max-h-[50vh]' : bare ? 'max-h-14' : 'mt-3 max-h-56'}`}>
        {past.map(({ l, i }) => (
          <div role="listitem" key={i} className={`flex items-baseline gap-2 font-semibold text-muted ${bare ? 'text-base' : 'text-lg'}`}>
            <span className="w-4 shrink-0 self-center">
              {written[i] === 'own' && <Check size={15} strokeWidth={2.6} className="text-good" aria-label="Written without help" />}
              {written[i] === 'helped' && <Lightbulb size={15} className="text-en" aria-label="Written with help" />}
              {written[i] === 'shown' && <Eye size={15} className="text-faint" aria-label="Shown" />}
            </span>
            {written[i] ? l.text
              : <button type="button" onClick={() => usePlayback.getState().goTo(i, null)} className="cursor-pointer bg-transparent text-sm text-faint underline">Line {i + 1} skipped, write it</button>}
          </div>
        ))}
      </div>

      {finished ? (
        <div className="mt-6 grid justify-items-center gap-4 text-center">
          <div className="score-pop rounded-2xl border border-line2 p-3 [--poster-max:24rem]"><ScoreCard song={song} item={item} /></div>
          <button type="button" autoFocus onClick={again} className="flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-accent px-5 text-sm font-bold text-bg"><RotateCcw size={16} />Write it again</button>
        </div>
      ) : (
        <>
          {bare && <LevelBar level={line.level} reason={line.levelReason} className="mt-1.5 self-start" />}
          <div role="group" aria-label="Help" className={`flex items-center gap-2 ${bare ? 'my-2' : 'mb-3 mt-auto pt-5'}`}>
            <HelpButton label="Help: next word" title="Write the next word for me" onClick={() => assist(addNextWord(line.text, text))}>W?</HelpButton>
            <HelpButton label="Help: next line" title="Write this line for me and go on to the next" onClick={() => { finishLine('shown'); field.current?.focus(); }}>L?</HelpButton>
            <PlayVerses song={song} item={item} onPlay={() => field.current?.focus()} />
            <HelpButton label="Word meanings" title={writeGlosses ? 'Hide the meaning of each word' : 'Show the meaning of each word'} pressed={writeGlosses} onClick={() => set({ writeGlosses: !writeGlosses })}>
              <Languages size={20} />
            </HelpButton>
            <HelpButton label="Line translation" title={writeEnglish ? 'Hide the line in English' : 'Show the line in English'} pressed={writeEnglish} onClick={() => set({ writeEnglish: !writeEnglish })}>
              <TextQuote size={20} />
            </HelpButton>
          </div>

          {/* The styled copy sets the size; the field lies on it with see-through text. */}
          <div className={`relative shrink-0 rounded-xl border-2 border-line2 bg-surface2 font-bold leading-relaxed focus-within:border-accent ${bare ? 'text-xl' : 'text-3xl'}`}>
            <div aria-hidden="true" className="min-h-[2.6em] whitespace-pre-wrap break-words px-4 py-2">
              <Marked text={text} issues={issues} current={issue} />{'\u200b'}
            </div>
            <textarea ref={field} autoFocus value={text} rows={1} lang="de" aria-label={`Write line ${active + 1}`} aria-invalid={mistakes.length > 0}
              placeholder="Write the line…" spellCheck={false} autoCorrect="off" autoCapitalize="off" autoComplete="off" enterKeyHint="done"
              onChange={(e) => update(e.target.value, { composing: (e.nativeEvent as InputEvent).isComposing, enter: e.target.value.endsWith('\n') })}
              onCompositionEnd={(e) => update(e.currentTarget.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); update(text, { enter: true }); } }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              onClick={(e) => setCaret(e.currentTarget.selectionStart)}
              className="absolute inset-0 size-full resize-none overflow-hidden whitespace-pre-wrap break-words bg-transparent px-4 py-2 text-transparent caret-ink outline-none placeholder:text-faint" />
          </div>
          {writeGlosses && (
            <p lang="en" data-testid="line-glosses" className={`m-0 mt-2.5 px-1 font-semibold text-en ${bare ? 'text-base' : 'text-lg'}`}>
              {glossRow(line.tokens) || 'No word meanings for this line'}
            </p>
          )}
          {writeEnglish && (
            <p lang="en" data-testid="line-english" className={`m-0 mt-2.5 px-1 text-muted ${bare ? 'text-base' : 'text-xl'} ${line.translation ? '' : 'italic'}`}>
              {(line.translation ? shortTranslation(line.translation) : !writeGlosses && glossRow(line.tokens)) || 'No translation for this line'}
            </p>
          )}
          {/* Keeps its height, so nothing jumps when a hint comes or goes. */}
          <div role="status" className="mt-2 flex min-h-16 items-center gap-3 px-1 md:gap-6 text-sm text-muted">
            {hinted != null ? (
              <div className="min-w-0">
                <div className="font-semibold text-accent">Type ? again for the next letter</div>
                <Hint line={line} index={hinted} />
              </div>
            ) : issue ? (
              <>
                <div className="min-w-0 flex-1 md:flex-none">
                  <div className={`font-semibold ${passes(issue) ? 'text-en' : 'text-bad'}`}>
                    {issue.kind !== 'missing' && <>“{text.slice(issue.start, issue.end)}” · </>}
                    {passes(issue) ? <>OK, it's spelled <span lang="de" className="text-ink">{issue.right}</span></> : issue.kind === 'wrong' ? (spelled(text, issue) ? 'Check the spelling' : 'Not the right word') : issue.kind === 'extra' ? "This word isn't in the line" : 'A word is missing'}
                  </div>
                  {passes(issue) ? <p className="m-0">Counts as right. Fix it or just keep writing.</p> : issue.kind !== 'extra' && <Hint line={line} index={issue.expected} />}
                  {!passes(issue) && mistakes.length > 1 && <div className="text-xs text-faint">{mistakes.length} mistakes · click a red mark for its hint</div>}
                </div>
                <button type="button" onMouseDown={keepFocus} onClick={() => assist(fixIssue(text, issue), !passes(issue))}
                  className="flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-line2 bg-surface2 px-3.5 text-sm font-semibold text-ink hover:border-accent">
                  {issue.kind === 'wrong' || passes(issue) ? <><Wrench size={15} />Fix it</> : issue.kind === 'extra' ? <><Trash2 size={15} />Remove</> : <><Plus size={15} />Add it</>}
                </button>
              </>
            ) : status}
          </div>
        </>
      )}
      {!bare && (
        <div onMouseDown={keepFocus} className="mt-auto pt-4">
          <ProgressBar song={song} active={finished ? null : active} isDone={(i) => !!written[i]}
            canOpen={(i) => !finished && canWrite(song.lines[i])} onOpen={(i) => usePlayback.getState().goTo(i, null)} />
        </div>
      )}
    </section>
  );
}

const spelled = (text: string, i: Issue) => misspelling(text.slice(i.start, i.end), i.right, i.open);

// Letters that stand in for ä, ö, ü or ß: a note, not a mistake.
const STAND_IN = 'text-en underline decoration-dotted decoration-2 underline-offset-4';
const UNDERLINE = 'text-bad underline decoration-wavy decoration-2 underline-offset-4';
const Gap = () => <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 font-mono text-[0.6em] leading-none text-bad">▲</span>;

// The typed text with its mistakes underlined, in a misspelled word just the wrong letters; the one the hint is about is tinted.
function Marked({ text, issues, current }: { text: string; issues: Issue[]; current?: Issue }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const i of issues) {
    out.push(text.slice(at, i.start));
    const runs = i.kind === 'wrong' ? spelled(text, i) : null;
    const mark = i.kind === 'missing'
      ? <span key={`m${i.start}`} data-issue="missing" className="relative">{text.slice(i.start, i.end)}<Gap /></span>
      : passes(i)
      ? <span key={`u${i.start}`} data-issue="umlaut">
          {standIns(text.slice(i.start, i.end), i.right).map((p, k) => <span key={k} data-letters={p.exact ? 'ok' : 'umlaut'} className={p.exact ? undefined : STAND_IN}>{p.text}</span>)}
        </span>
      : <span key={`w${i.start}`} data-issue={i.kind} className={runs ? undefined : UNDERLINE}>
          {runs ? runs.map((r, k) => (r.kind === 'gap' ? <span key={k} data-letters="gap" className="relative"><Gap /></span>
            : <span key={k} data-letters={r.kind} className={r.kind === 'wrong' ? UNDERLINE : undefined}>{r.text}</span>)) : text.slice(i.start, i.end)}
        </span>;
    out.push(i === current ? <span key={`a${i.start}`} className={`rounded ${passes(i) ? 'bg-en/15' : 'bg-bad/15'}`}>{mark}</span> : mark);
    at = i.end;
  }
  out.push(text.slice(at));
  return out;
}

function Hint({ line, index }: { line: AnalyzedLine; index: number }) {
  const word = wordSpans(line.text)[index]?.text ?? '';
  const token = glossOf(line, index);
  const type = token && wordType(line, token);
  return (
    <p className="m-0">
      {type && <><span lang="de" className="font-semibold" style={{ color: `var(--pos-${token.pos})` }}>{type}</span> · </>}
      {token?.gloss && <><span className="font-semibold text-en">{shortGloss(token.gloss, token.pos)}</span> · </>}
      Starts with <b className="text-ink">{word[0]}</b>, {word.length} {word.length === 1 ? 'letter' : 'letters'}
    </p>
  );
}
