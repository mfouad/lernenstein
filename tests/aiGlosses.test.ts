// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyGlosses, buildMessages, checkFile, covers, fileText, fromFile, lexiconFromGlosses, readReply, readTranslations, toFile, wordsToAsk, type SongGlosses } from '../src/ai/glosses.ts';
import { averageLevel, LEVEL_RULES } from '../src/ai/levels.ts';
import type { AiEvent } from '../src/ai/events.ts';
import { analyzeLocal } from '../src/analysis/local/analyze.ts';

// Invented lines only (see CLAUDE.md).
const LOCK = 'Der Schlüssel passt nicht in das Schloss';
const CASTLE = "Wie geht's dir im Schloss?";
const LINES = [LOCK, CASTLE, LOCK, '♪'];
const MEANINGS = ['the', 'key', 'fits', 'not', 'into', 'the', 'lock', 'how', 'goes it', 'you', 'in the', 'castle'];
const ALL = wordsToAsk(LINES).map((w, i) => ({ id: w.id, word: w.text, base: w.text, type: /^\p{Lu}/u.test(w.text) ? 'noun' : 'verb', meaning: MEANINGS[i] }));
const reply = (words: unknown[]) => JSON.stringify({ words });

describe('reading an answer', () => {
  it('numbers every word, with repeated lines once', () => {
    expect(ALL).toHaveLength(12);
    expect(buildMessages(LINES)[1].content).toContain('1 Der | 2 Schlüssel | 3 passt');
    expect(buildMessages(LINES)[1].content).toContain("8 Wie | 9 geht's | 10 dir");
    expect(buildMessages(LINES, ['9'])[1].content).toContain('Answer only for these numbers: 9.');
  });

  it('reads plain JSON, fenced JSON, a bare list and any order', () => {
    const mixed = [...ALL].reverse();
    for (const raw of [reply(ALL), `Here you go:\n\`\`\`json\n${reply(mixed)}\n\`\`\``, JSON.stringify(mixed)]) {
      const read = readReply(raw, LINES);
      expect(read.missing).toEqual([]);
      expect([read.found[7].meaning, read.found[12].meaning]).toEqual(['lock', 'castle']);
    }
  });

  it('refuses entries whose number and word do not belong together', () => {
    const shifted = ALL.map((w) => ({ ...w, id: w.id + 1 }));
    expect(readReply(reply(shifted), LINES).found).toEqual({});
    const read = readReply(reply([...ALL.slice(2), { ...ALL[0], meaning: ' ' }, null, { id: 99, word: 'Hund', meaning: 'dog' }]), LINES);
    expect(read.missing).toEqual(['1', '2']);
  });

  it('keeps one meaning per entry and accepts a word without its apostrophe', () => {
    const read = readReply(reply([{ ...ALL[6], meaning: 'lock / castle' }, { ...ALL[8], word: 'gehts' }]), LINES);
    expect(read.found[7].meaning).toBe('lock');
    expect(read.found[9].meaning).toBe('goes it');
  });

  it('says so when there is no usable JSON', () => {
    expect(() => readReply('Sorry, I cannot help.', LINES)).toThrow('did not answer with JSON');
    expect(() => readReply('{"words":[{"word":1,}', LINES)).toThrow('broken JSON');
  });
});

describe('using the meanings', () => {
  const glosses: SongGlosses = { slug: 's', model: 'm', words: Object.values(readReply(reply(ALL), LINES).found) };
  const raw = LINES.map((text, i) => ({ time: i, text }));

  it('saves the answer as the model gave it', () => {
    expect(glosses.words).toEqual(ALL);
  });

  it('publishes the words alphabetically, with places only for a less usual meaning', () => {
    const file = toFile({ ...glosses, translations: ['a', 'b', 'c'] });
    const words = file.words.map((w) => w.word);
    expect(words).toEqual([...words].sort());
    expect(file.words.filter((w) => w.at)).toEqual([{ word: 'schloss', base: 'Schloss', type: 'noun', meaning: 'castle', at: [12] }]);
    for (const line of LINES) expect(fileText(file)).not.toContain(line);
    expect(JSON.parse(fileText(file))).toEqual(file);
  });

  it('puts every meaning of a file back in its place', () => {
    const back = fromFile(toFile(glosses), LINES);
    expect(back.words.map((w) => [w.id, w.word, w.meaning])).toEqual(ALL.map((w) => [w.id, w.word, w.meaning]));
    expect(covers(back, LINES)).toBe(true);
  });

  it('writes only the known fields, in alphabetical order, under a plain slug', () => {
    const file = toFile(glosses);
    const loose = { ...file, lyrics: LINES, words: [...file.words].reverse().map((w) => ({ ...w, line: 'x' })) };
    expect(checkFile(loose).words.map((w) => w.word)).toEqual(file.words.map((w) => w.word));
    expect(JSON.stringify(checkFile(loose))).not.toMatch(/lyrics|"line"/);
    for (const bad of [null, {}, { ...file, slug: '../x' }, { ...file, words: [] }, { ...file, words: [null] }]) expect(() => checkFile(bad)).toThrow('Not a translation file');
  });

  it('falls back to the word itself when the text has changed and the places moved', () => {
    const changed = [{ time: 0, text: 'Heute passt der Schlüssel' }];
    const [line] = applyGlosses(analyzeLocal('s', changed, {}), glosses).lines;
    expect(line.tokens.slice(1).map((t) => t.gloss)).toEqual(['fits', 'the', 'key']);
  });

  it('tells an article from a pronoun in the same line', () => {
    const lines = ['Die Frau, die singt'];
    const types = [['det', 'the'], ['noun', 'woman'], ['pron', 'who'], ['verb', 'sings']];
    const words = wordsToAsk(lines).map((w, i) => ({ id: w.id, word: w.text, base: 'x', type: types[i][0], meaning: types[i][1] }));
    const g = { slug: 's', model: 'm', words };
    const [line] = applyGlosses(analyzeLocal('s', [{ time: 0, text: lines[0] }], lexiconFromGlosses(g, lines)), g).lines;
    expect(line.tokens.map((t) => [t.gloss, t.pos])).toEqual([['the', 'DET'], ['woman', 'N'], ['who', 'PRON'], ['sings', 'V']]);
  });

  it('gives the same word another meaning in another line, without the dictionary', () => {
    expect(covers(glosses, LINES)).toBe(true);
    const song = applyGlosses(analyzeLocal('s', raw, lexiconFromGlosses(glosses, LINES)), glosses);
    expect(song.lines.map((l) => l.tokens.at(-1)?.gloss)).toEqual(['lock', 'castle', 'lock', undefined]);
    expect(song.lines[1].tokens[1].gloss).toBe('goes it');
    expect(song.lines[0].tokens[1].pos).toBe('N');
  });

  it('adds line translations, also to repeated lines, but keeps those the song has', () => {
    const { found, missing } = readTranslations(JSON.stringify({ lines: [{ line: 2, translation: 'How are you in the castle?', level: 'a2', reason: 'Dativ + question' }, { line: 7, translation: 'x' }, { line: 1, translation: '' }] }), LINES);
    expect(found).toEqual({ 2: { translation: 'How are you in the castle?', level: 'A2', reason: 'Dativ + question' } });
    expect(missing).toEqual(['1']);
    const base = analyzeLocal('s', raw, {});
    base.lines[1].translation = 'by hand';
    const song = applyGlosses(base, { ...glosses, translations: ['The key does not fit', 'other'] });
    expect(song.lines.map((l) => l.translation)).toEqual(['The key does not fit', 'by hand', 'The key does not fit', undefined]);
    // Another version of the text: the line numbers no longer fit.
    expect(applyGlosses(analyzeLocal('s', raw, {}), { ...glosses, translations: ['only one'] }).lines[0].translation).toBeUndefined();
  });

  it('gives each line its level, and saves the levels in the file', () => {
    const g: SongGlosses = { ...glosses, translations: ['one', 'two'], levels: ['A2', ''] };
    const file = toFile(g);
    expect(JSON.parse(fileText(file))).toEqual(file);
    expect(checkFile(file).levels).toEqual(['A2', '']);
    expect(() => checkFile({ ...file, levels: ['D1'] })).toThrow('Not a translation file');
    const levels = (levels: SongGlosses['levels']) => applyGlosses(analyzeLocal('s', raw, {}), { ...fromFile(file, LINES), levels }).lines.map((l) => l.level);
    expect(levels(file.levels)).toEqual(['A2', undefined, 'A2', undefined]);
    expect(levels(['A2'])).toEqual([undefined, undefined, undefined, undefined]); // another version of the text
  });

  it('saves the reason for each level, and shows it only for the same text', () => {
    const g: SongGlosses = { ...glosses, levels: ['A2', 'B1'], reasons: ['Akkusativ + everyday verb', ''] };
    const file = toFile(g);
    expect(JSON.parse(fileText(file))).toEqual(file);
    expect(checkFile(file)).toEqual(file);
    for (const reasons of ['x', [1], ['x'.repeat(200)]]) expect(() => checkFile({ ...file, reasons })).toThrow('Not a translation file');
    const shown = (reasons?: string[]) => applyGlosses(analyzeLocal('s', raw, {}), { ...fromFile(file, LINES), reasons }).lines.map((l) => l.levelReason);
    expect(shown(file.reasons)).toEqual(['Akkusativ + everyday verb', undefined, 'Akkusativ + everyday verb', undefined]);
    expect(shown(['only one'])).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('drops a reason that repeats words of the line, and asks for it again', () => {
    const read = (reason?: string) => readTranslations(JSON.stringify({ lines: [{ line: 1, translation: 'x', level: 'A2', reason }] }), LINES, ['1']);
    expect(read('Akkusativ in a main clause')).toMatchObject({ found: { 1: { reason: 'Akkusativ in a main clause' } }, missing: [] });
    for (const bad of ['verb "passt" + Akkusativ', 'SCHLOSS is a rare noun', undefined]) {
      expect(read(bad)).toEqual({ found: { 1: { translation: 'x', level: 'A2', reason: '' } }, missing: ['1'] });
    }
  });

  it('keeps a translation without a usable level, but asks for the line again', () => {
    const { found, missing } = readTranslations(JSON.stringify({ lines: [{ line: 1, translation: 'x', level: 'hard', reason: 'Dativ' }, { line: 2, translation: 'y', level: 'C1', reason: 'Genitiv' }] }), LINES);
    expect(found[1]).toEqual({ translation: 'x', level: '', reason: 'Dativ' });
    expect(missing).toEqual(['1']);
  });

  it('averages the levels of a song, without the lines that have none', () => {
    expect(averageLevel(['A1', 'B1', 'C1', 'C1', ''])).toEqual({ mean: 3.5, level: 'B2', counts: { A1: 1, A2: 0, B1: 1, B2: 0, C1: 2 } });
    expect(averageLevel(['', ''])).toBeNull();
  });

  it('leaves words it does not know alone', () => {
    const more = [...raw, { time: 9, text: 'Ich gehe heute' }];
    expect(covers(glosses, more.map((l) => l.text))).toBe(false);
    const before = analyzeLocal('s', more, {});
    expect(applyGlosses(before, glosses).lines[4]).toEqual(before.lines[4]);
  });
});

describe('calling OpenRouter', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  const info = (id: string, extra = {}) => ({ id, supported_parameters: ['structured_outputs'], reasoning: { mandatory: false, supported_efforts: ['high', 'none'] }, ...extra });
  async function client(...answers: { status?: number; body: unknown }[]) {
    const bodies: Record<string, any>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/models')) return Response.json({ data: [info('a/strict'), info('b/plain', { supported_parameters: [], reasoning: null }), info('c/thinks', { reasoning: { mandatory: true, supported_efforts: ['max', 'high', 'low'] } })] });
      bodies.push(JSON.parse(String(init?.body)));
      const { status = 200, body } = answers[bodies.length - 1];
      return Response.json(body, { status });
    }));
    return { bodies, ...(await import('../scripts/ai/openrouter.ts')) };
  }
  const says = (content: string, cost = 0.001) => ({ body: { choices: [{ message: { content }, finish_reason: 'stop' }], usage: { cost, prompt_tokens: 10, completion_tokens: 5 } } });
  const full = reply(ALL);

  it('uses the schema and no reasoning where a model supports that, and the prompt alone where not', async () => {
    const { askWords, bodies } = await client(says(full), says(full), says(full));
    for (const model of ['a/strict', 'b/plain', 'c/thinks']) expect((await askWords('key', model, LINES)).missing).toEqual([]);
    expect(bodies[0]).toMatchObject({ reasoning: { effort: 'none' }, response_format: { type: 'json_schema' }, provider: { require_parameters: true } });
    expect(bodies[1].response_format).toBeUndefined();
    expect(bodies[1].reasoning).toBeUndefined();
    expect(bodies[2].reasoning).toEqual({ effort: 'low' });
  });

  it('asks again only for the words that were left out', async () => {
    const { askWords, bodies } = await client(says(reply(ALL.slice(0, 11))), says(reply(ALL.slice(11))));
    const answer = await askWords('key', 'a/strict', LINES);
    expect(bodies[1].messages[1].content).toContain('Answer only for these numbers: 12.');
    expect(answer).toMatchObject({ missing: [], cost: 0.002 });
  });

  it('reports effort, progress and the raw answer while it streams', async () => {
    const sse = [
      ': OPENROUTER PROCESSING', '',
      `data: ${JSON.stringify({ choices: [{ delta: { reasoning: 'Hmm, Schloß…' } }] })}`, '',
      ...[full.slice(0, 300), full.slice(300)].flatMap((content) => [`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}`, '']),
      `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { cost: 0.002, prompt_tokens: 10, completion_tokens: 50, completion_tokens_details: { reasoning_tokens: 7 } } })}`, '', 'data: [DONE]', '',
    ].join('\n');
    const { askWords } = await client();
    const models = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (url.endsWith('/models')) return models(url, init);
      const bytes = new TextEncoder().encode(sse);
      return Promise.resolve(new Response(new ReadableStream({ start(c) { // cut anywhere, also inside a letter
        for (let i = 0; i < bytes.length; i += 37) c.enqueue(bytes.slice(i, i + 37));
        c.close();
      } }), { headers: { 'content-type': 'text/event-stream' } }));
    });
    const events: AiEvent[] = [];
    const answer = await askWords('key', 'c/thinks', LINES, { effort: 'high', onEvent: (e) => events.push(e) });
    expect(answer).toMatchObject({ missing: [], cost: 0.002 });
    expect(events[0]).toMatchObject({ type: 'request', round: 1, total: 12, effort: 'high', schema: true });
    expect(events.filter((e) => e.type === 'progress').at(-1)).toEqual({ type: 'progress', thinking: 12, done: 12 });
    expect(events.at(-1)).toEqual({ type: 'answer', raw: full, usage: { prompt: 10, completion: 50, reasoning: 7, cost: 0.002 } });
  });

  it('uses the lowest effort when a model does not have the one asked for', async () => {
    const { askWords, bodies } = await client(says(full));
    await askWords('key', 'c/thinks', LINES, { effort: 'minimal' });
    expect(bodies[0].reasoning).toEqual({ effort: 'low' });
  });

  it('asks for translations in a request of its own', async () => {
    const line = (n: number, translation: string) => ({ line: n, translation, level: 'B1', reason: 'Relativsatz' });
    const { askTranslations, bodies } = await client(says(JSON.stringify({ lines: [line(1, 'one')] })), says(JSON.stringify({ lines: [line(2, 'two')] })));
    expect(await askTranslations('key', 'a/strict', LINES)).toMatchObject({ translations: ['one', 'two'], levels: ['B1', 'B1'], reasons: ['Relativsatz', 'Relativsatz'] });
    expect(bodies[0].messages[0].content).toContain(LEVEL_RULES.B2.grammar[0]);
    expect(bodies[0].response_format.json_schema.name).toBe('line_translations');
    expect(bodies[1].messages[1].content).toContain('Translate only these lines: 2.');
  });

  it('keeps the good words when the second try fails', async () => {
    const { askWords } = await client(says(reply(ALL.slice(0, 11))), { status: 429, body: { error: { message: 'slow down' } } });
    expect((await askWords('key', 'a/strict', LINES)).missing).toEqual(['12']);
  });

  it('reports errors, also those sent with status 200', async () => {
    const cases: [{ status?: number; body: unknown }, string][] = [
      [{ status: 401, body: { error: { message: 'no' } } }, 'OPENROUTER_API_KEY'],
      [{ status: 429, body: { error: { message: 'slow down' } } }, 'Too many requests'],
      [{ body: { error: { code: 502, message: 'provider down' } } }, 'provider down'],
      [{ body: { choices: [{ finish_reason: 'error', error: { message: 'broke off' } }] } }, 'broke off'],
      [{ body: { choices: [{ finish_reason: 'length', message: { content: '{"words":[' } }] } }, 'cut off'],
    ];
    for (const [answer, text] of cases) {
      const { askWords } = await client(answer);
      await expect(askWords('key', 'a/strict', LINES)).rejects.toThrow(text);
      vi.resetModules();
    }
  });
});
