// npm run ai:compare [-- <model> …]
//   Asks every model the same invented sentences (eval.json) and prints how
//   many meanings fit, how complete the answers are, the time and the cost.
// npm run ai:pd -- <slug|all> <model>
//   Saves word meanings, line translations and line levels for public-domain songs in scripts/pd-glosses/ (these
//   are committed). Then run `npm run build:pd` to put them on the site. It only
//   knows the songs in public/pd/, so nothing copyrighted can end up in the repo.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { applyGlosses, wordsToAsk, type SongGlosses } from '../../src/ai/glosses.ts';
import { analyzeLocal } from '../../src/analysis/local/analyze.ts';
import { askTranslations, askWords, MODELS } from './openrouter.ts';

const root = new URL('../../', import.meta.url);
const read = async (p: string) => JSON.parse(await readFile(new URL(p, root), 'utf8'));
try { process.loadEnvFile(new URL('.env', root)); } catch { /* the key can also come from the shell */ }
const key = process.env.OPENROUTER_API_KEY ?? '';
if (!key) {
  console.error('Add OPENROUTER_API_KEY to .env (see .env.example)');
  process.exit(1);
}
const [command, ...args] = process.argv.slice(2);
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function compare(models: string[]) {
  const { cases } = await read('scripts/ai/eval.json') as { cases: { line: string; word: string; nth?: number; ok: string[] }[] };
  const lines = cases.map((c) => c.line);
  const words = wordsToAsk(lines).length;
  const rows = await Promise.all(models.map(async (model) => {
    try {
      const answer = await askWords(key, model, lines);
      const song = applyGlosses(analyzeLocal('', lines.map((text) => ({ time: null, text })), {}), { slug: '', model, words: answer.words });
      const wrong = cases.flatMap(({ line, word, nth = 1, ok }, i) => {
        const got = song.lines[i].tokens.filter((t) => t.text === word)[nth - 1]?.gloss;
        const fits = got && ok.some((o) => ` ${got.toLowerCase()} `.includes(` ${o} `));
        return fits ? [] : [`${word}: ${got ? `"${got}"` : 'no answer'}, wanted ${ok[0]} (${line})`];
      });
      return { model, wrong, fits: cases.length - wrong.length, answer };
    } catch (err) {
      return { model, failed: message(err) };
    }
  }));
  rows.sort((a, b) => (b.fits ?? -1) - (a.fits ?? -1));
  console.table(rows.map((r) => (r.answer
    ? { model: r.model, right: `${r.fits}/${cases.length}`, 'words answered': `${words - r.answer.missing.length}/${words}`, seconds: r.answer.seconds.toFixed(1), tokens: r.answer.tokens, 'cost ($)': r.answer.cost.toFixed(5) }
    : { model: r.model, right: 'failed' })));
  for (const r of rows) {
    if (r.failed) console.log(`\n${r.model}\n  failed: ${r.failed}`);
    else if (r.wrong?.length) console.log(`\n${r.model}\n  ${r.wrong.join('\n  ')}`);
  }
}

async function publicDomain(which: string, model: string) {
  const known = (await readdir(new URL('public/pd/', root))).map((f) => f.replace(/\.json$/, ''));
  const slugs = which === 'all' ? known : known.filter((s) => s === which);
  if (!slugs.length) throw new Error(`"${which}" is not a public-domain song. Known: ${known.join(', ')}`);
  await mkdir(new URL('scripts/pd-glosses/', root), { recursive: true });
  for (const slug of slugs) {
    try {
      const { song } = await read(`public/pd/${slug}.json`) as { song: { lines: { text: string }[] } };
      const lines = song.lines.map((l) => l.text);
      const [answer, extra] = await Promise.all([
        askWords(key, model, lines),
        askTranslations(key, model, lines).catch((err) => { console.log(`      ${slug}: no translations: ${message(err)}`); return null; }),
      ]);
      const glosses: SongGlosses = { slug, model, words: answer.words, ...(extra && { translations: extra.translations, levels: extra.levels, reasons: extra.reasons }) };
      await writeFile(new URL(`scripts/pd-glosses/${slug}.json`, root), JSON.stringify(glosses, null, 1) + '\n');
      const all = wordsToAsk(lines).length;
      console.log(`ok    ${slug}: ${all - answer.missing.length}/${all} words, ${extra ? 'with' : 'WITHOUT'} translations, $${(answer.cost + (extra?.cost ?? 0)).toFixed(5)}`);
    } catch (err) {
      console.log(`fail  ${slug}: ${message(err)}`);
      process.exitCode = 1;
    }
  }
  console.log('Check the files in scripts/pd-glosses/, then run: npm run build:pd');
}

if (command === 'compare') await compare(args.length ? args : MODELS);
else if (command === 'pd' && args[0]) await publicDomain(args[0], args[1] ?? MODELS[0]);
else console.log('Usage: npm run ai:compare [-- <model> …]   or   npm run ai:pd -- <slug|all> [model]');
