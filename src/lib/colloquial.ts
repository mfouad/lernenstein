// Shortened words as songs write them (wär', war'n, geht's, 'ne, nix) and the
// full forms that write mode takes for them. Singers can shorten nearly any
// word, so there is no complete list: an apostrophe is resolved by rules, and
// only the common short forms without one are listed.

const LIST: Record<string, string> = {
  // What is left of ein, es, das, den…: 'ne, 's, 'n. The apostrophe in front isn't part of the word (see wordSpans).
  s: 'es|das', n: 'ein|einen|den', m: 'dem|ihm', r: 'er|der', ne: 'eine', nen: 'einen', nem: 'einem', ner: 'einer', nes: 'eines',
  is: 'ist', isses: 'ist es', nich: 'nicht', nix: 'nichts', un: 'und', ma: 'mal', scho: 'schon', no: 'noch', jetz: 'jetzt', biste: 'bist du', haste: 'hast du', kannste: 'kannst du', willste: 'willst du', weißte: 'weißt du', siehste: 'siehst du',
  hab: 'habe', ham: 'haben', geh: 'gehe', seh: 'sehe', steh: 'stehe', sag: 'sage', glaub: 'glaube', mach: 'mache', lass: 'lasse', brauch: 'brauche', denk: 'denke', find: 'finde', fühl: 'fühle', lieb: 'liebe', komm: 'komme', bleib: 'bleibe', wart: 'warte', wär: 'wäre', hätt: 'hätte', würd: 'würde',
  warn: 'waren', wärn: 'wären', wolln: 'wollen', solln: 'sollen', grad: 'gerade', grade: 'gerade', heut: 'heute', bös: 'böse', müd: 'müde', gern: 'gerne', allein: 'alleine',
  unsre: 'unsere', unsrer: 'unserer', unsren: 'unseren', unsern: 'unseren', unsrem: 'unserem', unserm: 'unserem', eurer: 'euerer', andre: 'andere', andren: 'anderen', andern: 'anderen', andrer: 'anderer', andres: 'anderes',
  rein: 'herein|hinein', raus: 'heraus|hinaus', rauf: 'herauf|hinauf', runter: 'herunter|hinunter', rüber: 'herüber|hinüber', rum: 'herum', ran: 'heran', naus: 'hinaus', nauf: 'hinauf', nunter: 'hinunter', nüber: 'hinüber',
  dran: 'daran', drauf: 'darauf', draus: 'daraus', drin: 'darin', drum: 'darum', drunter: 'darunter', drüber: 'darüber',
  gehts: 'geht es', gibts: 'gibt es', wars: 'war es', ists: 'ist es', wirds: 'wird es', hats: 'hat es', habs: 'habe es|hab es', wenns: 'wenn es', obs: 'ob es', ichs: 'ich es', dus: 'du es',
};

// An own word stuck to the one before it: geht's, auf'm, so'n, für'ne.
const ENDS: Record<string, string> = {
  s: 'es|das', n: 'ein|einen|den', m: 'dem|ihm|einem', r: 'er|der', ne: 'eine', nen: 'einen', nem: 'einem', ner: 'einer', nes: 'eines', ste: 'du',
};
const split = (forms: string | undefined) => forms?.split('|') ?? [];
const MARK = /['’ʼ]+/g;

// Every full form of a word, in lower case; a form can be two words ("geht es").
export function fullForms(word: string): string[] {
  const w = word.normalize('NFC').toLowerCase().replace(MARK, "'").replace(/^'/, '');
  const bare = w.replaceAll("'", '');
  const out = [...split(LIST[bare])];
  if (/^[bdfgklmnprstuwz]*[ei]hn$/.test(w) && w !== 'zehn') out.push(w.replace(/n$/, 'en')); // gehn, sehn, ziehn
  const at = w.lastIndexOf("'");
  if (at < 0) return out.filter((f) => f !== bare);

  const head = w.slice(0, at);
  const tail = w.slice(at + 1);
  const heads = [head.replaceAll("'", ''), ...(head.includes("'") ? fullForms(head) : [])]; // hab'n's
  for (const h of heads) {
    if (!tail) for (const end of ['e', 'en', 'n', 't', 'd']) out.push(h + end); // wär', mein', nich', un'
    else {
      for (const letter of ['e', 'i', ...(h === 'd' ? ['a'] : [])]) out.push(h + letter + tail); // war'n, ew'ge, d'rauf
      for (const own of split(ENDS[tail])) out.push(`${h} ${own}`, `${h}e ${own}`); // geht's; hab's: habe es
      if (h === 's') out.push(`es ${tail}`, `das ${tail}`); // s'ist
      if (h === 'n') out.push(`ein ${tail}`, `einen ${tail}`); // n'Abend
    }
  }
  return [...new Set(out)].filter((f) => f !== bare);
}
