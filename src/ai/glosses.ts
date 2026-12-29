import type { DictCandidate, Lexicon } from '../analysis/local/lexicon.ts';
import { tokenizeLine } from '../analysis/local/tokenize.ts';
import { isSlug } from '../lib/slug.ts';
import type { AnalyzedSong, Pos } from '../types.ts';
import { CEFR, isCefr, levelPrompt, type Cefr } from './levels.ts';

// Word meanings chosen by a language model for one song: a small dictionary with
// the meaning each word has in that text. Pure code, shared by the app, the dev server and
// the scripts. The same prompt and the same reader are used for every model.

export const WORD_TYPES = ['noun', 'name', 'verb', 'adj', 'adv', 'pron', 'det', 'prep', 'conj', 'particle', 'num', 'intj'] as const;

// One word at one place, just as the model answered.
export interface WordGloss {
  id: number; // its place in the text (AskedWord.id)
  word: string;
  base: string;
  type: string;
  meaning: string;
}
export type LineLevel = Cefr | ''; // '' if missing
export interface SongGlosses {
  slug: string;
  model: string;
  words: WordGloss[];
  translations?: string[]; // an extra from a call of its own: one per line of linesToAsk(), '' if missing
  levels?: LineLevel[]; // from the same call, in the same order
  reasons?: string[]; // why each line has its level, '' if missing
}

const wordsOf = (line: string) => tokenizeLine(line).filter((t) => t.kind === 'word');
const wordKey = (text: string) => text.toLowerCase();

// Every different line that has words, in the song's order.
export const linesToAsk = (lines: string[]) => [...new Set(lines)].filter((l) => wordsOf(l).length > 0);

// Every word of those lines with its place in the text, counted from 1.
export interface AskedWord { id: number; text: string; line: string }
export const wordsToAsk = (lines: string[]): AskedWord[] =>
  linesToAsk(lines).flatMap((line) => wordsOf(line).map((t) => ({ text: t.text, line }))).map((w, i) => ({ id: i + 1, ...w }));

const SYSTEM = `You help English speakers learn German. You get the lines of one German song or poem, in order (repeated lines are left out). Under each line, its words are listed with a number: "12 Hund" is word 12. For every numbered word, give the English meaning it has at that place.

One entry per number:
- "id": the number.
- "word": the German word, copied exactly.
- "base": its dictionary form: the infinitive for verbs (with the prefix for separable verbs), the nominative singular for nouns, the plain form for adjectives. Write nouns with a capital letter.
- "type": one of ${WORD_TYPES.join(', ')}.
- "meaning": the English meaning, in 1 to 3 words.

How to choose the meaning:
- Read the whole text first. For a word with several meanings, take the one that fits at this place, not the most common one.
- The same word can differ from place to place, even within a line. Look at each one anew, small words too: in "Die Frau, die singt", the first "die" is "the" (det), the second is "who" (pron); "sie" can be "she", "her", "they" or "them".
- Give exactly one meaning per entry. No alternatives, slashes, brackets or explanations.
- Match the form in the text: "ging" is "went", "Kindern" is "children", "schönsten" is "most beautiful".
- Separable verbs: give the verb the meaning of the whole verb ("gibt ... auf": gibt = "gives up", base "aufgeben"), and the split-off part its own short meaning ("up"), type particle.
- Prepositions merged with an article keep both parts: "zum" (zu dem) and "zur" (zu der) are "to the", "im" is "in the", "ins" and "in's" are "into the", "vom" is "from the", "beim" is "at the". Base: the preposition alone ("zu"), type prep. Only drop "the" where English can't have it ("am schönsten" is "most", "zum Beispiel" is "for").
- Other words with 's include "it": "geht's" is "goes it", base "gehen".
- Dialect, slang and shortened poetic words: use the meaning of the standard German word, and its base.
- Compound words: the meaning of the whole word ("Sommerregen" is "summer rain").
- Names and English words: repeat the word itself as the meaning.
- Never leave out a number.

Answer with JSON only, in this shape:
{"words":[{"id":1,"word":"...","base":"...","type":"...","meaning":"..."}]}`;

const object = (properties: Record<string, unknown>) =>
  ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const string = { type: 'string' };

export const SCHEMA = object({
  words: {
    type: 'array',
    items: object({ id: { type: 'integer' }, word: string, base: string, type: { type: 'string', enum: WORD_TYPES }, meaning: string }),
  },
});

// `only`: the numbers still missing. The text stays complete, as context.
export function buildMessages(lines: string[], only?: string[]) {
  const words = wordsToAsk(lines);
  const text = linesToAsk(lines)
    .map((l) => `${l}\n   ${words.filter((w) => w.line === l).map((w) => `${w.id} ${w.text}`).join(' | ')}`).join('\n');
  return [{ role: 'system', content: SYSTEM }, { role: 'user', content: only ? `${text}\n\nAnswer only for these numbers: ${only.join(', ')}.` : text }];
}

// Line translations and levels are asked for on their own, so that they don't
// distract the model from the words.
const TRANSLATE = `You translate German songs and poems for English speakers who are learning German. You get the numbered lines of one text, in order (repeated lines are left out). Read the whole text first, then translate every line into natural, simple English that says what the line means here. Stay close to the German, so a learner can follow it, but translate fixed expressions by their sense. One translation per line, no notes or alternatives, and never merge or skip lines.

${levelPrompt()}

Answer with JSON only, in this shape:
{"lines":[{"line":1,"translation":"...","reason":"...","level":"A1"}]}`;

export const TRANSLATION_SCHEMA = object({ lines: { type: 'array', items: object({ line: { type: 'integer' }, translation: string, reason: string, level: { type: 'string', enum: CEFR } }) } });

// `only`: the numbers of the lines still missing.
export function buildTranslationMessages(lines: string[], only?: string[]) {
  const text = linesToAsk(lines).map((l, i) => `${i + 1}. ${l}`).join('\n');
  return [{ role: 'system', content: TRANSLATE }, { role: 'user', content: only ? `${text}\n\nTranslate only these lines: ${only.join(', ')}.` : text }];
}

export const lineNumbers = (lines: string[]) => linesToAsk(lines).map((_, i) => String(i + 1));

export interface LineAnswer { translation: string; level: LineLevel; reason: string }

// The reasons are published, line by line, so they must not give away the lyrics:
// one that repeats a word of its line is dropped. Only words that English
// explanations need anyway may be in both.
const MAX_REASON = 120;
const SHARED = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'so', 'the', 'to', 'was', 'will', 'with', 'word', 'words']);
function readReason(value: unknown, line: string): string {
  const reason = clean(value);
  const inLine = new Set(wordsOf(line).map((t) => wordKey(t.text)));
  const quotes = wordsOf(reason).some((t) => inLine.has(wordKey(t.text)) && !SHARED.has(wordKey(t.text)));
  return quotes || reason.length > MAX_REASON ? '' : reason;
}

// A line without a level or a reason keeps the rest, but is asked for again.
export function readTranslations(raw: string, lines: string[], only = lineNumbers(lines)): { found: Record<string, LineAnswer>; missing: string[] } {
  const json = parseJson(raw) as { lines?: unknown };
  const list = Array.isArray(json) ? json : json.lines;
  const asked = linesToAsk(lines);
  const found: Record<string, LineAnswer> = {};
  for (const entry of Array.isArray(list) ? list : []) {
    const n = String(entry?.line);
    const translation = clean(entry?.translation);
    const level = clean(entry?.level).toUpperCase();
    if (only.includes(n) && translation) found[n] = { translation, level: isCefr(level) ? level : '', reason: readReason(entry.reason, asked[Number(n) - 1]) };
  }
  return { found, missing: only.filter((n) => !found[n]?.level || !found[n].reason) };
}

function parseJson(raw: string): unknown {
  const start = raw.search(/[{[]/);
  const end = Math.max(raw.lastIndexOf('}'), raw.lastIndexOf(']'));
  if (start < 0 || end < start) throw new Error('The model did not answer with JSON');
  try {
    return JSON.parse(raw.slice(start, end + 1)); // without the ```json fences some models add
  } catch {
    throw new Error('The model answered with broken JSON');
  }
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');

export const wordIds = (lines: string[]) => wordsToAsk(lines).map((w) => String(w.id));

// Reads a model's answer. An entry only counts if its number and its word belong
// together, so a model that loses count can't shift the meanings.
export function readReply(raw: string, lines: string[], only = wordIds(lines)): { found: Record<string, WordGloss>; missing: string[] } {
  const json = parseJson(raw) as { words?: unknown };
  const list = Array.isArray(json) ? json : json.words;
  const words = new Map(wordsToAsk(lines).map((w) => [String(w.id), w.text]));
  const found: Record<string, WordGloss> = {};
  for (const entry of Array.isArray(list) ? list : []) {
    const id = String(entry?.id);
    const meaning = clean(entry?.meaning).split(/\s*[/;]\s*/)[0].slice(0, 40);
    if (!only.includes(id) || !meaning || letters(clean(entry.word)) !== letters(words.get(id) ?? '')) continue;
    found[id] = { id: Number(id), word: words.get(id)!, base: clean(entry.base), type: clean(entry.type).toLowerCase(), meaning };
  }
  return { found, missing: only.filter((id) => !found[id]) };
}

// What public/glosses/<slug>.json holds. The file is published, so it must not
// give away the lyrics: the words are in alphabetical order, and only a meaning
// that differs from the word's usual one in this song says where it belongs.
export interface FileWord { word: string; base: string; type: string; meaning: string; at?: number[] }
export interface GlossFile { slug: string; model: string; words: FileWord[]; translations?: string[]; levels?: LineLevel[]; reasons?: string[] }

const byAlphabet = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function toFile(g: SongGlosses): GlossFile {
  const all = new Map<string, (FileWord & { at: number[] })[]>();
  for (const { id, word, base, type, meaning } of g.words) {
    const key = wordKey(word);
    const known = all.get(key) ?? [];
    const same = known.find((w) => w.type === type && w.meaning.toLowerCase() === meaning.toLowerCase());
    if (same) same.at.push(id); else known.push({ word: key, base, type, meaning, at: [id] });
    all.set(key, known);
  }
  const words = [...all.keys()].sort(byAlphabet).flatMap((key) => {
    const [{ at: _, ...usual }, ...others] = all.get(key)!.sort((a, b) => b.at.length - a.at.length);
    return [usual, ...others];
  });
  return { slug: g.slug, model: g.model, words, ...(g.translations && { translations: g.translations }), ...(g.levels && { levels: g.levels }), ...(g.reasons && { reasons: g.reasons }) };
}

// Puts the meanings back in their places, with the lyrics the browser has loaded.
export function fromFile(file: GlossFile, lines: string[]): SongGlosses {
  const all = new Map<string, FileWord[]>();
  for (const w of file.words) all.set(w.word, [...(all.get(w.word) ?? []), w]);
  const words = wordsToAsk(lines).flatMap(({ id, text }) => {
    const known = all.get(wordKey(text));
    if (!known) return [];
    const { base, type, meaning } = known.find((w) => w.at?.includes(id)) ?? known[0];
    return [{ id, word: text, base, type, meaning }];
  });
  return { ...file, words };
}

// Reads a file sent by the Studio, keeping only the fields it may have.
export function checkFile(data: unknown): GlossFile {
  const { slug, model, words, translations, levels, reasons } = (data ?? {}) as Partial<GlossFile>;
  const text = (v: unknown) => typeof v === 'string';
  if (!isSlug(slug) || !text(model) || !Array.isArray(words) || !words.length
    || !words.every((w) => w && text(w.word) && text(w.base) && text(w.type) && text(w.meaning) && (w.at === undefined || (Array.isArray(w.at) && w.at.every(Number.isInteger))))
    || (translations !== undefined && !(Array.isArray(translations) && translations.every(text)))
    || (levels !== undefined && !(Array.isArray(levels) && levels.every((l) => l === '' || isCefr(l))))
    || (reasons !== undefined && !(Array.isArray(reasons) && reasons.every((r) => text(r) && r.length <= MAX_REASON)))) throw new Error('Not a translation file');
  return {
    slug, model: model!,
    words: words.map(({ word, base, type, meaning, at }) => ({ word, base, type, meaning, ...(at && { at }) })).sort((a, b) => byAlphabet(a.word, b.word)),
    ...(translations && { translations }),
    ...(levels && { levels }),
    ...(reasons && { reasons }),
  };
}


// One word per line, so that a change is easy to read in git.
export function fileText({ words, translations, levels, reasons, ...head }: GlossFile): string {
  const list = (items: unknown[]) => `[\n${items.map((i) => `    ${JSON.stringify(i)}`).join(',\n')}\n  ]`;
  return `{\n  "slug": ${JSON.stringify(head.slug)},\n  "model": ${JSON.stringify(head.model)},\n  "words": ${list(words)}${translations ? `,\n  "translations": ${list(translations)}` : ''}${levels ? `,\n  "levels": ${JSON.stringify(levels)}` : ''}${reasons ? `,\n  "reasons": ${list(reasons)}` : ''}\n}\n`;
}

// With every word covered, a song needs no dictionary.
export function covers(g: SongGlosses, lines: string[]): boolean {
  const known = new Set(g.words.map((w) => wordKey(w.word)));
  return wordsToAsk(lines).every((w) => known.has(wordKey(w.text)));
}

// The song's own small dictionary, for the grammar analysis.
export function lexiconFromGlosses(g: SongGlosses, lines: string[]): Lexicon {
  const readings = new Map<string, DictCandidate[]>();
  for (const { word, base, type, meaning } of g.words) {
    const known = readings.get(wordKey(word)) ?? [];
    readings.set(wordKey(word), [...known, { lemma: base || word, pos: type, gloss: meaning }]);
  }
  const lex: Lexicon = {};
  for (const t of linesToAsk(lines).flatMap(wordsOf)) {
    const candidates = readings.get(wordKey(t.text));
    if (candidates) lex[t.norm] ??= { claude: null, wiktionary: candidates[0], candidates };
  }
  return lex;
}

// "der" and the like are articles in the app's own table; here the model knows better.
const POS_FIX: Record<string, Pos> = { det: 'DET', pron: 'PRON' };

// Gives each word the meaning it has at its place, and each line its
// level and, unless the song already has one, its translation.
export function applyGlosses(song: AnalyzedSong, g: SongGlosses): AnalyzedSong {
  const texts = song.lines.map((l) => l.text);
  const asked = linesToAsk(texts);
  const firstId = new Map<string, number>();
  for (const w of wordsToAsk(texts)) if (!firstId.has(w.line)) firstId.set(w.line, w.id);
  // By place; if the text has changed since, by the word's first meaning.
  const byPlace = new Map(g.words.map((w) => [w.id, w]));
  const byWord = new Map([...g.words].reverse().map((w) => [wordKey(w.word), w]));
  // Only for the same text: with other lines the numbers would be off.
  const translations = g.translations?.length === asked.length ? g.translations : [];
  const levels = g.levels?.length === asked.length ? g.levels : [];
  const reasons = g.reasons?.length === asked.length ? g.reasons : [];
  return {
    ...song,
    engine: 'model',
    lines: song.lines.map((line) => ({
      ...line,
      translation: line.translation || translations[asked.indexOf(line.text)] || undefined,
      level: levels[asked.indexOf(line.text)] || undefined,
      levelReason: reasons[asked.indexOf(line.text)] || undefined,
      tokens: line.tokens.map((t, i) => {
        const here = byPlace.get((firstId.get(line.text) ?? 0) + i);
        const gloss = here && wordKey(here.word) === wordKey(t.text) ? here : byWord.get(wordKey(t.text));
        if (!gloss) return t;
        const pos = t.pos === 'DET' || t.pos === 'PRON' ? POS_FIX[gloss.type] ?? t.pos : t.pos;
        return { ...t, pos, gloss: gloss.meaning };
      }),
    })),
  };
}
