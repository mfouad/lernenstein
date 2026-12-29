import { mkdir, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { loadEnv, type Plugin } from 'vite';
import type { AiEvent, AiTask } from '../../src/ai/events.ts';
import { checkFile, fileText } from '../../src/ai/glosses.ts';
import { isSlug } from '../../src/lib/slug.ts';
import { fromStudio, readBody, sendJson } from '../devHttp.ts';
import { askTranslations, askWords, describeModels, MODELS } from './openrouter.ts';

export const AI_PATH = '/api/ai-glosses';
const MAX_BODY = 200_000;

// Lets the Studio ask OpenRouter and save the result in public/glosses/ while
// `npm run dev` runs. The key stays in this process, and the published site has neither the key nor this address.
export function aiGlosses(): Plugin {
  return {
    name: 'ai-glosses',
    apply: 'serve',
    configureServer(server) {
      const key = loadEnv(server.config.mode, server.config.root, '').OPENROUTER_API_KEY;
      const folder = join(server.config.root, 'public/glosses');
      server.middlewares.use(AI_PATH, async (req: IncomingMessage, res: ServerResponse) => {
        const send = (status: number, data: unknown) => sendJson(res, status, data);
        if (!fromStudio(req)) return send(403, { error: 'Only for the Studio on this machine' });
        if (req.method === 'GET') return send(200, { ready: !!key, models: await describeModels(), preferred: MODELS[0] });
        if (req.method === 'PUT') {
          try {
            const file = checkFile(JSON.parse(await readBody(req, MAX_BODY)));
            await mkdir(folder, { recursive: true });
            await writeFile(join(folder, `${file.slug}.json`), fileText(file));
            return send(200, { path: `public/glosses/${file.slug}.json` });
          } catch (err) {
            return send(400, { error: err instanceof Error ? err.message : String(err) });
          }
        }
        if (req.method === 'DELETE') {
          const slug = new URL(req.url ?? '', 'http://localhost').searchParams.get('slug');
          if (!isSlug(slug)) return send(400, { error: 'Unknown song' });
          await rm(join(folder, `${slug}.json`), { force: true });
          return send(200, {});
        }
        if (req.method !== 'POST') return send(405, { error: 'Use GET, POST, PUT or DELETE' });
        if (!key) return send(400, { error: 'Add OPENROUTER_API_KEY to .env and restart npm run dev' });
        let ask: { task: AiTask; model: string; effort?: string; lines: string[] };
        try { ask = JSON.parse(await readBody(req, MAX_BODY)); } catch { return send(400, { error: 'Not a valid request' }); }
        const { task, model, effort, lines } = ask;
        if (!MODELS.includes(model) || !Array.isArray(lines) || !lines.every((l) => typeof l === 'string')) return send(400, { error: 'Unknown model or no text' });

        // One event per line, as they happen. Stop in the Studio closes the
        // connection, which stops the model too.
        const stop = new AbortController();
        res.on('close', () => stop.abort());
        res.setHeader('Content-Type', 'application/x-ndjson');
        res.setHeader('Cache-Control', 'no-store');
        const onEvent = (event: AiEvent) => { if (!res.writableEnded && !stop.signal.aborted) res.write(`${JSON.stringify(event)}\n`); };
        try {
          const result = await (task === 'translations' ? askTranslations : askWords)(key, model, lines, { effort, signal: stop.signal, onEvent });
          onEvent({ type: 'done', result });
        } catch (err) {
          onEvent({ type: 'error', error: err instanceof Error ? err.message : String(err) });
        }
        res.end();
      });
    },
  };
}
