import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { libraryText, loadLibrary, type RawLibrary } from '../src/data/library.ts';
import { isSlug } from '../src/lib/slug.ts';
import { fromStudio, readBody, sendJson } from './devHttp.ts';

const MAX_BODY = 5_000_000;

// The library in the exact form of data/library.json, or an error if it isn't one.
function check(raw: RawLibrary): string {
  const items = loadLibrary(raw);
  const slugs = new Set(items.map((i) => i.slug));
  if (!items.length || slugs.size !== items.length || !items.every((i) => i.slug && i.title && typeof i.slug === 'string' && typeof i.title === 'string')) throw new Error('Not a valid library');
  return libraryText(items);
}

// Lets the Studio save data/library.json while `npm run dev` runs.
export function libraryFile(): Plugin {
  let path = '';
  let written = '';
  return {
    name: 'library-file',
    apply: 'serve',
    configureServer(server) {
      path = join(server.config.root, 'data/library.json');
      server.middlewares.use('/api/library', async (req, res) => {
        if (!fromStudio(req)) return sendJson(res, 403, { error: 'Only for the Studio on this machine' });
        if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Use PUT' });
        try {
          const { library, base } = JSON.parse(await readBody(req, MAX_BODY)) as { library: RawLibrary; base: RawLibrary };
          const text = check(library);
          const bad = loadLibrary(library).find((i) => !isSlug(i.slug));
          if (bad) throw new Error(`The slug "${bad.slug}" can only have the letters a-z, digits and single dashes`);
          // The Studio says which version it started from: a newer file (another tab,
          // an editor, git) must not be overwritten.
          if (check(JSON.parse(await readFile(path, 'utf8'))) !== check(base)) {
            return sendJson(res, 409, { error: 'data/library.json has changed since this page was opened. Reload the page (your edits are kept), then save again' });
          }
          written = text;
          await writeFile(path, text);
          return sendJson(res, 200, { path: 'data/library.json' });
        } catch (err) {
          return sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
        }
      });
    },
    // The Studio already has what it just saved. After any other change (an
    // editor, git) the page has to start again: updated in place, it would keep
    // its old list and save that over the new file.
    async hotUpdate({ file, read }) {
      if (file !== path) return;
      if (this.environment.name === 'client' && await read() !== written) this.environment.hot.send({ type: 'full-reload' });
      return [];
    },
  };
}
