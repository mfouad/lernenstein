import { fullForms } from './colloquial.ts';
import type { AnalyzedLine, RawLine } from '../types.ts';
import type { Written } from '../store/playback.ts';

// Write mode: compares what was typed with the line, word by word. A word that
// was left out or added doesn't make the ones after it wrong.
export interface Span { text: string; start: number; end: number }

// wrong: another word belongs here; extra: no word belongs here; missing: a
// word was left out (the span is the gap where it goes); umlaut: the right
// word without its ä, ö, ü or ß, which counts as right
export interface Issue { kind: 'wrong' | 'extra' | 'missing' | 'umlaut'; start: number; end: number; expected: number; right: string; open?: boolean } // expected: index of the line's word; right: that word as it goes here, which may be its full form; open: still being typed

export interface Check {
  issues: Issue[];
  next: number; // index of the line's next word to write
  nextText: string | undefined; // that word, or what is left of its full form ("es" after "geht")
  done: boolean;
  open: Span | null; // the word still being typed
}

export const wordSpans = (text: string): Span[] =>
  [...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’ʼ][\p{L}\p{M}\p{N}]+)*['’ʼ]?/gu)]
    .map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));

// Case, punctuation and apostrophes don't count.
const plain = (w: string) => w.normalize('NFC').toLowerCase().replace(/['’ʼ]/g, '');

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
export const normWord = (w: string) =>
  plain(w).replace(/[äöüß]/g, (c) => UMLAUTS[c]);

// Not every keyboard has the German letters: a or ae passes for ä (o, u the
// same) and ss for ß. Not the other way round: "schön" isn't "schon".
const BASE: Record<string, string> = { ä: 'a', ö: 'o', ü: 'u' };
const FORMS: Record<string, string[]> = { ä: ['ä', 'ae', 'a'], ö: ['ö', 'oe', 'o'], ü: ['ü', 'ue', 'u'], ß: ['ß', 'ss'], ss: ['ss', 'ß'], ae: ['ae', 'ä'], oe: ['oe', 'ö'], ue: ['ue', 'ü'] };

export interface Part { text: string; exact: boolean }
// How a typed word (both plain) reads as the expected one: all of it, just its start so far, or not at all.
function read(typed: string, expected: string): { parts: Part[]; whole: boolean } | null {
  if (!typed) return { parts: [], whole: !expected };
  if (!expected) return null;
  let start: { parts: Part[]; whole: boolean } | null = null;
  for (const head of new Set([expected.slice(0, 2), expected[0]])) {
    if (head.length > 1 && !FORMS[head]) continue;
    for (const form of FORMS[head] ?? [head]) {
      if (typed.startsWith(form)) {
        const rest = read(typed.slice(form.length), expected.slice(head.length));
        const found = rest && { parts: [{ text: form, exact: form === head }, ...rest.parts], whole: rest.whole };
        if (found?.whole) return found;
        start ??= found;
      } else if (form.startsWith(typed)) start ??= { parts: [{ text: typed, exact: true }], whole: false };
    }
  }
  return start;
}

// The letters of a word that passes, with the ones that stand in for ä, ö, ü or ß apart.
export function standIns(typed: string, expected: string): Part[] {
  const parts = read(plain(typed), plain(expected))?.parts ?? [];
  if (parts.reduce((n, p) => n + p.text.length, 0) !== typed.length) return [{ text: typed, exact: false }]; // an apostrophe, say
  let at = 0;
  return parts.map((p) => ({ ...p, text: typed.slice(at, at += p.text.length) }));
}

const MISSING = 10;
const EXTRA = 12.5;

const sameLetter = (typed: string, expected: string) => typed === expected || BASE[expected] === typed;

// The two ways to spell a word out for comparing: ä as ae, or as one letter that a passes for.
const SPELLINGS = [normWord, (w: string) => plain(w).replace(/ß/g, 'ss')];

// Edit distances between all beginnings of two words.
function distances(a: string, b: string): number[][] {
  const d = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    d.push([i]);
    for (let j = 1; j <= b.length; j++) d[i].push(Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (sameLetter(a[i - 1], b[j - 1]) ? 0 : 1)));
  }
  return d;
}

// 0 for the same word, next to nothing without its umlauts, else 9 (one typo in a long word) to 12 (nothing in common).
function swapCost(typed: string, expected: string): number {
  if (typed === expected) return 0;
  if (read(typed, expected)?.whole) return 0.001;
  return 9 + 3 * Math.min(...SPELLINGS.map((spell) => {
    const [a, b] = [spell(typed), spell(expected)];
    return distances(a, b)[a.length][b.length] / Math.max(a.length, b.length);
  }));
}

export interface LetterRun { text: string; kind: 'ok' | 'wrong' | 'gap' } // gap: letters are missing here

// Which letters of a misspelled word are wrong; null when the word has too
// little in common with the right one to be a misspelling of it. An `open` word
// is still being typed: letters after its end aren't missing.
export function misspelling(typed: string, expected: string, open = false): LetterRun[] | null {
  const letters = typed.match(/\P{M}\p{M}*/gu) ?? [];
  const [{ norms, a, b, d, end }] = SPELLINGS.map((spell) => {
    const norms = letters.map(spell); // "ä" may be two letters here, an apostrophe is none
    const a = norms.join('');
    const b = spell(expected);
    const d = distances(a, b);
    // How far into the right word the typed one gets.
    const ends = open ? [...b, ''].map((_, j) => j).sort((x, y) => d[a.length][x] - d[a.length][y] || Math.abs(x - a.length) - Math.abs(y - a.length)) : [b.length];
    return { norms, a, b, d, end: ends[0] };
  }).sort((x, y) => x.d[x.a.length][x.end] - y.d[y.a.length][y.end]);
  if (d[a.length][end] > Math.max(a.length, end) / 2) return null;
  const wrong = new Set<number>();
  const gaps = new Set<number>(); // before this letter
  let i = a.length;
  let j = end;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (sameLetter(a[i - 1], b[j - 1]) ? 0 : 1)) {
      i--; j--;
      if (!sameLetter(a[i], b[j])) wrong.add(i);
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) wrong.add(--i);
    else { j--; gaps.add(i); }
  }
  const runs: LetterRun[] = [];
  let at = 0;
  letters.forEach((text, l) => {
    const own = [...norms[l]].map((_, k) => at + k);
    if (own.some((k) => gaps.has(k))) runs.push({ text: '', kind: 'gap' });
    const kind = own.some((k) => wrong.has(k)) ? 'wrong' : 'ok';
    const last = runs.at(-1);
    if (last?.kind === kind) last.text += text; else runs.push({ text, kind });
    at += own.length;
  });
  if (gaps.has(a.length)) runs.push({ text: '', kind: 'gap' });
  return runs;
}

export const passes = (i: Issue) => i.kind === 'umlaut';

// The cheapest way to read the typed words as the start of the line.
type Found = Omit<Issue, 'right'>;
function align(typed: Span[], line: string[]): { issues: Found[]; next: number } {
  const words = typed.map((w) => plain(w.text));
  const cost = [line.map((_, j) => j * MISSING).concat(line.length * MISSING)];
  words.forEach((w, i) => {
    const row = [(i + 1) * EXTRA];
    line.forEach((l, j) => row.push(Math.min(cost[i][j] + swapCost(w, l), cost[i][j + 1] + EXTRA, row[j] + MISSING)));
    cost.push(row);
  });
  const last = cost[words.length];
  const next = last.indexOf(Math.min(...last));
  const issues: Found[] = [];
  let i = words.length;
  let j = next;
  while (i > 0 || j > 0) {
    if (j > 0 && cost[i][j] === cost[i][j - 1] + MISSING) {
      j--;
      // Several words left out in one gap are one issue, for the first of them.
      const gap = { kind: 'missing' as const, start: i > 0 ? typed[i - 1].end : 0, end: typed[i]?.start ?? typed[i - 1]?.end ?? 0, expected: j };
      if (issues[0]?.kind === 'missing' && issues[0].start === gap.start) issues[0] = gap; else issues.unshift(gap);
    } else if (i > 0 && cost[i][j] === cost[i - 1][j] + EXTRA) {
      i--;
      issues.unshift({ kind: 'extra', start: typed[i].start, end: typed[i].end, expected: j });
    } else {
      i--; j--;
      if (words[i] !== line[j]) issues.unshift({ kind: read(words[i], line[j])?.whole ? 'umlaut' : 'wrong', start: typed[i].start, end: typed[i].end, expected: j });
    }
  }
  return { issues, next };
}

// The word being typed is wrong from the first letter that can't be right; until
// then it's left alone. `final` (Enter) takes it as finished.
export function checkLine(line: string, text: string, final = false): Check {
  const words = wordSpans(line);
  const typed = wordSpans(text);
  const checkWith = (forms: Map<number, string>) => checkWords(words.flatMap((w, index) => (forms.get(index)?.split(' ') ?? [w.text]).map((t) => ({ text: t, index }))), typed, text, final);
  // Only forms that were begun are worth a look.
  const begun = (form: string) => typed.some((t, i) => { const r = read(plain(t.text), form.split(' ')[0]); return r && (r.whole || i === typed.length - 1); });
  // Each shortened word is read as the full form that fits better than what the
  // line has, if there is one: "wäre" for "wär'", "geht es" for "geht's".
  const forms = new Map<number, string>();
  let best = checkWith(forms);
  words.forEach((w, index) => {
    if (!faults(best)) return;
    for (const form of fullForms(w.text).filter(begun)) {
      const found = checkWith(new Map(forms).set(index, form));
      if (faults(found) < faults(best)) { best = found; forms.set(index, form); }
    }
  });
  return best;
}

const faults = ({ issues }: Check) => issues.filter((i) => !passes(i)).length;

function checkWords(right: { text: string; index: number }[], typed: Span[], text: string, final: boolean): Check {
  const target = right.map((w) => plain(w.text));
  const count = (right.at(-1)?.index ?? -1) + 1;
  const result = ({ issues, next }: { issues: Found[]; next: number }, rest: Pick<Check, 'done' | 'open'>): Check => ({
    issues: issues.map((i) => ({ ...i, expected: right[i.expected]?.index ?? count, right: right[i.expected]?.text ?? '' })),
    next: right[next]?.index ?? count, nextText: right[next]?.text, ...rest,
  });
  const last = typed.at(-1);
  if (last && !final && last.end === text.length) {
    const before = align(typed.slice(0, -1), target);
    const { next } = before;
    // The word so far, read as the line's next one or one after it.
    const as = (j: number) => { const r = j < target.length ? read(plain(last.text), target[j]) : null; return r && (r.whole ? 'whole' : 'start'); };
    if (as(next) === 'start') return result(before, { done: false, open: last });
    // The start of the word after: one was left out.
    if (as(next) !== 'whole' && as(next + 1) === 'start') {
      const skipped = align([...typed.slice(0, -1), { ...last, text: target[next + 1] }], target);
      return result({ issues: skipped.issues, next: skipped.next - 1 }, { done: false, open: last });
    }
    if (![next, next + 1, next + 2].some((j) => as(j) === 'whole')) {
      const issue: Found = { kind: next < target.length ? 'wrong' : 'extra', start: last.start, end: last.end, expected: next, open: true };
      return result({ issues: [...before.issues, issue], next }, { done: false, open: last });
    }
  }
  const all = align(typed, target);
  return result(all, { done: all.next === target.length && all.issues.every((i) => i.kind === 'umlaut'), open: null });
}

export function fixIssue(text: string, issue: Issue): string {
  const word = issue.right;
  if (issue.kind === 'extra') return text.slice(0, issue.start) + text.slice(issue.end).trimStart();
  if (issue.kind === 'missing') return `${text.slice(0, issue.end)}${word} ${text.slice(issue.end)}`;
  return text.slice(0, issue.start) + word + text.slice(issue.end);
}

// The text with the line's next word added (in place of a half-typed one), or
// with its first mistake fixed when no word is left to add.
export function addNextWord(line: string, text: string): string {
  const { issues, nextText: word, open } = checkLine(line, text);
  const first = issues.find((i) => !passes(i));
  if (!word) return first ? fixIssue(text, first) : text;
  const base = (open ? text.slice(0, open.start) : text).trimEnd();
  return `${base}${base && ' '}${word} `;
}

// The text with the apostrophe the line has at this point, so that nobody has to
// type one: "war" becomes "war'" on the way to "war'n". The full form still works after it.
export function addApostrophe(line: string, text: string): string {
  const { issues, next, nextText, open } = checkLine(line, text);
  const last = wordSpans(text).at(-1);
  if (!last || last.end !== text.length || issues.some((i) => i.end === last.end && !passes(i))) return text;
  const word = (open ? nextText : wordSpans(line)[next - 1]?.text) ?? '';
  for (const { index, 0: mark } of word.matchAll(/['’ʼ]+/g)) {
    if (read(plain(last.text), plain(word.slice(0, index)))?.whole && !/['’ʼ]$/.test(last.text)) return text + mark;
  }
  return text;
}

// A line is done as soon as its last word is right, so someone writing "wäre" for
// "wär'" still has an "e" to type: the letters that may follow.
export function leftovers(line: string, text: string): string[] {
  const typed = plain(wordSpans(text).at(-1)?.text ?? '');
  return fullForms(wordSpans(line).at(-1)?.text ?? '').filter((f) => !f.includes(' '))
    .flatMap((f) => { const r = read(typed, f); return r?.whole ? [] : [f.slice(typed.length)].filter((rest) => rest && read(typed + rest, f)?.whole); });
}

// The text with the next right letter added, after dropping what is wrong at the
// end of a half-typed word, and the word it belongs to. Null when no word is left.
export function addNextLetter(line: string, text: string): { text: string; index: number } | null {
  const { next, nextText: word, open } = checkLine(line, text);
  if (!word) return null;
  const letters = word.match(/['’ʼ]*\P{M}\p{M}*['’ʼ]*$|['’ʼ]*\P{M}\p{M}*/gu) ?? [word];
  // The longest right start of the typed word, and how many letters of the right one it covers.
  let kept = '';
  let count = 0;
  for (let n = open?.text.length ?? 0; n > 0 && !count; n--) {
    const start = open!.text.slice(0, n);
    count = letters.findIndex((_, i) => read(plain(start), plain(letters.slice(0, i + 1).join('')))?.whole) + 1;
    if (count) kept = start;
  }
  const base = open ? text.slice(0, open.start) : text.trimEnd() && `${text.trimEnd()} `;
  return { text: base + kept + (letters[count] ?? ''), index: next };
}

// Where a "?" was typed to ask for help, or -1. One that the line itself has
// after the word just written is only punctuation.
export function askedAt(line: string, text: string): number {
  const words = wordSpans(line);
  for (const { index } of text.matchAll(/\?/g)) {
    const before = text.slice(0, index);
    const { next, open } = checkLine(line, before);
    const own = !open && next > 0 && /[^\s?]$/.test(before) && line.slice(words[next - 1].end, words[next]?.start).includes('?');
    if (!own) return index;
  }
  return -1;
}

// The gloss of the line's nth word. Tokens usually match the words one to one.
export function glossOf(line: AnalyzedLine, index: number) {
  const word = normWord(wordSpans(line.text)[index]?.text ?? '');
  const same = (t: { text: string } | undefined) => !!t && normWord(t.text) === word;
  return same(line.tokens[index]) ? line.tokens[index] : line.tokens.find(same);
}

export const canWrite = (line: RawLine) => wordSpans(line.text).length > 0;

const LAST_LINE_SECONDS = 8;

// "Play verses": from the line before to the end of the line after, in lyrics
// time. Null when the lines have no timings.
export function versesRange(lines: RawLine[], active: number): { from: number; to: number } | null {
  const from = lines[active - 1]?.time ?? lines[active]?.time;
  if (from == null) return null;
  const to = lines[active + 2]?.time ?? (lines[active + 1]?.time ?? lines[active]?.time ?? from) + LAST_LINE_SECONDS;
  return { from, to };
}

// The running score: the lines written without help, and how many of them in a row up to here.
export function writeScore(lines: RawLine[], written: Record<number, Written>, active: number): { total: number; streak: number } {
  const total = lines.filter((_, i) => written[i] === 'own').length;
  let streak = 0;
  for (let i = written[active] ? active : active - 1; i >= 0; i--) {
    if (!canWrite(lines[i])) continue;
    if (written[i] !== 'own') break;
    streak++;
  }
  return { total, streak };
}
