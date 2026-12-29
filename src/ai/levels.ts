// What makes a line of German easy or hard, by CEFR level. The model gets this
// list in its prompt (see glosses.ts). C1 also stands for everything above it.
export const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1'] as const;
export type Cefr = (typeof CEFR)[number];

export const isCefr = (v: unknown): v is Cefr => CEFR.includes(v as Cefr);

interface LevelRules { grammar: string[]; verbs: string[]; topics: string[] }

// Each rule is listed at the level where learners first meet it. All examples are invented.
export const LEVEL_RULES: Record<Cefr, LevelRules> = {
  A1: {
    grammar: [
      'present tense, also with a future meaning ("Ich komme morgen")',
      'main clause with the verb second, also after a time or place ("Heute gehe ich")',
      'W-questions, yes/no questions',
      'simple commands ("Komm!", "Warten Sie!")',
      'nominative and accusative; der/die/das, ein, kein, mein/dein',
      'personal pronouns in the nominative and accusative (ich, mich)',
      'negation with nicht and kein',
      'modal verbs in the present, and "möchte"',
      'separable verbs in the present ("Ich stehe auf")',
      'perfect tense of very common verbs ("Ich habe gegessen")',
      '"war" and "hatte"',
      'fixed place and time phrases ("im Haus", "am Montag", "zu Hause")',
      'und, oder, aber, denn',
      'adjective after sein, without an ending ("Das Haus ist groß")',
    ],
    verbs: ['sein, haben, gehen, kommen, machen, wohnen, essen, trinken, sehen, schlafen, kaufen'],
    topics: ['greetings, family, numbers, time, food, home, colours, weather, daily routine'],
  },
  A2: {
    grammar: [
      'dative: objects, pronouns (mir, dir, ihm), verbs with dative (helfen, gefallen)',
      'perfect tense in general, with haben and sein',
      'simple past of modal verbs ("konnte", "wollte")',
      'two-way prepositions: where to (accusative) or where (dative)',
      'subordinate clauses with weil, dass, wenn, als',
      'reflexive verbs ("sich freuen")',
      'comparative and superlative',
      'adjective endings after ein and der',
      'polite "könnte", "würde gern"',
      '"es gibt"; deshalb, trotzdem, dann',
      'indirect questions with ob or a question word',
    ],
    verbs: ['everyday verbs with a prefix or a dative: anrufen, vergessen, verlieren, erzählen, bleiben, gehören, versuchen'],
    topics: ['travel, shopping, work, health, free time, friends, feelings in simple words, directions'],
  },
  B1: {
    grammar: [
      'simple past of full verbs ("ging", "sah", "sagte")',
      'relative clauses in the nominative, accusative and dative',
      'Konjunktiv II for wishes and unreal conditions ("Wenn ich könnte, würde ich …", "wäre", "hätte")',
      'passive in the present and simple past ("wird gebaut")',
      'future with werden',
      'infinitive with zu; "um … zu", "ohne … zu"',
      'genitive for possession; wegen, während, trotz',
      'past perfect ("hatte gesehen")',
      'obwohl, damit, bevor, nachdem, bis, während, seit',
      'verbs with a fixed preposition, and da-/wo- words ("darauf", "worüber")',
      'adjective endings without an article; n-declension ("den Jungen")',
      'pairs such as "je … desto", "nicht nur … sondern auch"',
    ],
    verbs: ['less concrete verbs: entscheiden, erinnern, verändern, träumen, hoffen, verzeihen, aufgeben, sich gewöhnen'],
    topics: ['relationships, dreams and plans, memories, environment, media, opinions, society'],
  },
  B2: {
    grammar: [
      'Konjunktiv II in the past ("hätte gesagt", "wäre gekommen"), also with modal verbs ("hätte sagen sollen")',
      'passive with modal verbs, in the perfect, or with sein; "sich lassen" and "sein … zu" instead of the passive',
      'relative clauses with a genitive (dessen, deren), or with was and wo',
      'participles as adjectives ("das brennende Haus", "der verlorene Sohn")',
      'unreal comparisons with "als ob" or "als" + verb ("als wäre nichts")',
      'conditions without wenn ("Hätte ich Zeit, …")',
      'indem, sodass, falls, sobald, solange, anstatt … zu',
      'reported speech with Konjunktiv I ("er sei krank")',
      'modal verbs for a guess ("Er muss krank sein")',
      'noun-verb phrases ("in Frage stellen", "Abschied nehmen")',
    ],
    verbs: ['precise or figurative verbs: verschwinden, zerbrechen, bereuen, verdrängen, flüstern, sich sehnen, scheitern, ertragen'],
    topics: ['politics, conflict, abstract feelings, irony, common idioms, everyday slang'],
  },
  C1: {
    grammar: [
      'long participle phrases before a noun ("der von allen vergessene Garten")',
      'nested clauses, or a sentence that leaves out needed parts',
      'genitive objects and formal prepositions ("sich seiner erinnern", "angesichts", "mangels")',
      'Konjunktiv I for wishes ("Es lebe …", "möge")',
      'subjective modal verbs ("Er will nichts gewusst haben", "Sie soll reich sein")',
      'old forms ("ward", "ich hab\' dein gedacht") and genitive before the noun ("des Vaters Haus")',
      'formal connectors: sofern, zumal, wenngleich, es sei denn',
      'poetic word order that hides who does what',
    ],
    verbs: ['rare, literary, old or regional verbs: harren, entrinnen, gebühren, sich entsinnen, verglimmen, trachten'],
    topics: ['philosophy, history, literary images, wordplay, rare idioms, dialect, strong slang'],
  },
};

const list = (items: string[]) => items.join('; ');

// The rules as the model reads them.
export const levelPrompt = (): string => [
  'Also give each line its level: the lowest CEFR level at which a learner understands it without help. Judge the German line, not your translation.',
  ...CEFR.map((l) => `${l}\n- Grammar: ${list(LEVEL_RULES[l].grammar)}.\n- Verbs: ${list(LEVEL_RULES[l].verbs)}.\n- Topics and words: ${list(LEVEL_RULES[l].topics)}.`),
  `How to choose the level:
- Find the hardest grammar in the line, and the level of its rarest verb: how unusual the verb is, in the sense it has here. The higher of the two is the level.
- A common verb used figuratively or in an idiom counts at the level of that meaning, not of the plain verb.
- Hard nouns, adjectives or topics raise the level by one step at most. Names and English words don't count.
- Judge each line by what stands in it. If a sentence runs over several lines, a line gets only the grammar it shows itself.
- A line without a verb is judged by its words and grammar; single easy words or sounds are A1.
- Dropped letters ("hab'", "geh'n") and small changes of word order for the rhyme don't raise the level.
- Length alone doesn't raise the level. Use the whole range from A1 to C1; C1 also covers anything harder.

For each line, also give the "reason" for its level: the one to three things that decided it, hardest first, joined with " + ", in 10 words at most.
- Name the grammar or the kind of word: "Dativ + Perfekt + separable verb", "Relativsatz + rare verb", "Präsens + everyday words".
- Use the German names for cases, tenses, moods and clauses (Dativ, Perfekt, Konjunktiv II, Passiv, Nebensatz), and simple English for the rest.
- Never quote or translate words from the line: write "Nebensatz + figurative verb", not which conjunction or verb it is.`,
].join('\n\n');

// A song's level: the mean over its different lines, with A1 = 1 and C1 = 5.
// Lines without a level don't count; null if there are none.
export function averageLevel(levels: (Cefr | '')[]): { mean: number; level: Cefr; counts: Record<Cefr, number> } | null {
  const known = levels.filter(isCefr);
  if (!known.length) return null;
  const mean = known.reduce((sum, l) => sum + CEFR.indexOf(l) + 1, 0) / known.length;
  const counts = Object.fromEntries(CEFR.map((c) => [c, known.filter((l) => l === c).length])) as Record<Cefr, number>;
  return { mean, level: CEFR[Math.round(mean) - 1], counts };
}
