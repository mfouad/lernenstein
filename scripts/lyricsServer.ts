import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { fromStudio, readBody, sendJson } from './devHttp.ts';

interface LyricsFile { id: string; title: string; savedAt: string; from?: unknown; text: string }

// The id becomes a file name.
const isId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);

export function checkLyrics(raw: LyricsFile): LyricsFile {
  if (!isId(raw?.id)) throw new Error('Not a valid id');
  if (![raw.title, raw.savedAt, raw.text].every((v) => typeof v === 'string') || !raw.text.trim()) throw new Error('No lyrics');
  return { id: raw.id, title: raw.title, savedAt: raw.savedAt, ...(raw.from ? { from: raw.from } : {}), text: raw.text };
}

// Lets the Studio keep your own lyrics in public/lyrics/ while `npm run dev`
// runs. The folder is git-ignored and is taken out of the build: it is for this
// machine only, because the lyrics are usually someone else's work.
export function ownLyricsFiles(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'own-lyrics-files',
    configResolved(c) { config = c; },
    configureServer(server) {
      const folder = join(server.config.root, 'public/lyrics');
      server.middlewares.use('/api/own-lyrics', async (req, res) => {
        if (!fromStudio(req)) return sendJson(res, 403, { error: 'Only for the Studio on this machine' });
        if (req.method === 'GET') { // Vite itself only finds a new file after a moment
          const id = new URL(req.url ?? '', 'http://localhost').searchParams.get('id') ?? '';
          const text = isId(id) ? await readFile(join(folder, `${id}.json`), 'utf8').catch(() => null) : null;
          return sendJson(res, 200, text && JSON.parse(text));
        }
        if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Use GET or PUT' });
        try {
          const file = checkLyrics(JSON.parse(await readBody(req, 200_000)));
          await mkdir(folder, { recursive: true });
          await writeFile(join(folder, `${file.id}.json`), `${JSON.stringify(file, null, 2)}\n`);
          return sendJson(res, 200, { path: `public/lyrics/${file.id}.json` });
        } catch (err) {
          return sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
        }
      });
    },
    async closeBundle() {
      if (config.command === 'build') await rm(join(resolve(config.root, config.build.outDir), 'lyrics'), { recursive: true, force: true });
    },
  };
}
