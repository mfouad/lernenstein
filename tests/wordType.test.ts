import { describe, expect, it } from 'vitest';
import { analyzeLocal } from '../src/analysis/local/analyze.ts';
import type { Lexicon } from '../src/analysis/local/lexicon.ts';
import { isSeparable, wordType } from '../src/lib/wordType.ts';

// Invented lines only (see CLAUDE.md).
const LEX: Lexicon = Object.fromEntries(([
  ['hund', 'Hund', 'noun'], ['park', 'Park', 'noun'], ['komme', 'kommen', 'verb'], ['kommt', 'kommen', 'verb'], ['angekommen', 'ankommen', 'verb'],
  ['antworte', 'antworten', 'verb'], ['schläft', 'schlafen', 'verb'], ['blau', 'blau', 'adj'], ['wohnst', 'wohnen', 'verb'],
] as const).map(([form, lemma, pos]) => [form, { claude: null, wiktionary: { lemma, pos, gloss: 'x' } }]));

const types = (text: string) => {
  const line = analyzeLocal('demo', [{ time: null, text }], LEX).lines[0];
  return Object.fromEntries(line.tokens.map((t) => [t.text, wordType(line, t)]));
};

describe('wordType', () => {
  it('names verbs, split or whole', () => {
    expect(types('Ich komme heute an')).toMatchObject({ Ich: 'Personalpronomen', komme: 'trennbares Verb', an: 'Vorsilbe (trennbares Verb)' });
    expect(types('Ich bin angekommen')).toMatchObject({ bin: 'Hilfsverb', angekommen: 'trennbares Verb' });
    expect(types('Ich antworte')).toMatchObject({ antworte: 'Verb' });
  });
  it('tells articles from pronouns', () => {
    expect(types('Mein Hund schläft im Park')).toEqual({ Mein: 'Possessivartikel', Hund: 'Nomen', schläft: 'Verb', im: 'Präposition + Artikel', Park: 'Nomen' });
    expect(types('Der Hund kommt')).toMatchObject({ Der: 'bestimmter Artikel' });
    expect(types('Das ist blau')).toMatchObject({ Das: 'Pronomen', blau: 'Adjektiv' });
    expect(types('Ihr kommt')).toMatchObject({ Ihr: 'Personalpronomen' });
    expect(types('Ich will hier sein')).toMatchObject({ sein: 'Verb' });
    expect(types('Ihr Hund kommt')).toMatchObject({ Ihr: 'Possessivartikel' });
  });
  it('names question words', () => {
    expect(types('Wo wohnst du?')).toMatchObject({ Wo: 'Fragewort', wohnst: 'Verb' });
  });
});

it('isSeparable goes by the prefix, with exceptions', () => {
  for (const v of ['ankommen', 'aufstehen', 'zumachen', 'zurückkommen', 'herunterfallen']) expect(isSeparable(v)).toBe(true);
  for (const v of ['kommen', 'einigen', 'beißen', 'antworten', 'verstehen', 'losen']) expect(isSeparable(v)).toBe(false);
});
