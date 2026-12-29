import type { AnalyzedLine, Pos, Token } from '../types.ts';

// The German name of a word's type, as a grammar book has it ("trennbares
// Verb", "Possessivartikel"), for the hints in write mode.
const NAMES: Record<Pos, string> = {
  N: 'Nomen', V: 'Verb', AUX: 'Hilfsverb', MOD: 'Modalverb', PRON: 'Pronomen', ADJ: 'Adjektiv', ADV: 'Adverb',
  DET: 'Artikel', PREP: 'Präposition', CONN: 'Konjunktion', PRT: 'Partikel', NUM: 'Zahlwort', INTJ: 'Interjektion', X: '',
};

const set = (words: string) => new Set(words.split(' '));

// Prefixes that always split off. über, um, unter, durch and wieder only do in
// some verbs, so those are just "Verb" unless they are split in the line.
const PREFIX = /^(?:ab|an|auf|aus|bei|dar|ein|empor|entgegen|fest|fort|heim|her|hin|los|mit|nach|vor|weg|weiter|zu|zurück|zusammen|rein|raus|rüber|runter|rauf|ran)(?=\p{L}{3})/u;
// Verbs that only look as if they had one (checked against the dictionary).
const WHOLE = set('abonnieren absolvieren absorbieren abstrahieren analysieren angeln animieren ankern annektieren annullieren anonymisieren antworten beichten beinhalten beirren beissen beißen beizen darben einigen festigen heimsen herrschen herzen hindern hinken hinterfragen hintergehen hinterlassen hinterlegen hinterziehen nachtwandeln rangieren ranken reinigen zucken zuckeln zuckern zupfen zurren');
export const isSeparable = (infinitive: string) => PREFIX.test(infinitive) && !WHOLE.has(infinitive);

const POSSESSIVE = set('mein dein sein ihr unser euer');
const PERSONAL = set('ich du er sie es wir ihr');
const FUSED = set('im ins am ans zum zur vom beim aufs aufm durchs fürs ums übers überm unters unterm hinters hinterm vors vorm');
const QUESTION = set('wer was wen wem wessen wo wann warum wie wohin woher weshalb wieso wozu wovor welche welcher welches welchen welchem');

export function wordType(line: AnalyzedLine, token: Token): string {
  const lemma = token.lemma.toLowerCase();
  const word = token.text.toLowerCase().replace(/['’ʼ]/g, '');
  const name = NAMES[token.pos];
  if (token.pos === 'V') return token.forms.includes('separable') || isSeparable(lemma) ? 'trennbares Verb' : name;
  if (token.pos === 'AUX' || token.pos === 'MOD') return name;
  // The other half of a split verb: "Ich komme … an".
  if (token.forms.includes('separable')) return 'Vorsilbe (trennbares Verb)';
  if (line.question === 'w' && QUESTION.has(word)) return 'Fragewort';
  if (token.pos === 'PREP') return FUSED.has(word) ? 'Präposition + Artikel' : name;
  if (token.pos === 'PRON') {
    if (lemma === 'sich') return 'Reflexivpronomen';
    return PERSONAL.has(lemma) ? 'Personalpronomen' : name;
  }
  if (token.pos !== 'DET') return name;
  // An article stands before its noun; alone it's a pronoun ("Das ist …", "ihr kommt").
  const next = line.tokens[line.tokens.indexOf(token) + 1];
  const alone = !next || !['N', 'ADJ', 'NUM', 'X'].includes(next.pos);
  if (alone && word === 'ihr') return 'Personalpronomen';
  if (alone && word === 'sein') return 'Verb'; // "… zu sein"
  if (POSSESSIVE.has(lemma)) return alone ? 'Possessivpronomen' : 'Possessivartikel';
  if (alone && lemma !== 'ein' && lemma !== 'kein') return 'Pronomen';
  if (lemma === 'der') return 'bestimmter Artikel';
  if (lemma === 'ein') return 'unbestimmter Artikel';
  if (lemma === 'kein') return 'Negativartikel';
  return lemma === 'dieser' ? 'Demonstrativartikel' : name;
}
