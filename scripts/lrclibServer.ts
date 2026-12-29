import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Plugin } from 'vite';
import { PUBLISH_API, type Track } from '../src/studio/publishTrack.ts';
import { fromStudio, readBody, sendJson } from './devHttp.ts';

const LRCLIB = 'https://lrclib.net';
const HEADERS = { 'Content-Type': 'application/json', 'User-Agent': 'lyrics-studio/1.0' };

// Tries every STEP-th number from START.
const WORKER = `
const { hash } = require('node:crypto');
const { parentPort, workerData: { prefix, target, start, step } } = require('node:worker_threads');
let nonce = start;
while (hash('sha256', prefix + nonce, 'hex') > target) nonce += step;
parentPort.postMessage(String(nonce));
`;

// LRCLIB's protection against spam: find a number that, written after the
// prefix, has a SHA-256 hash not above the target. That takes some 17 million
// tries, so several threads share them. LRCLIB needs only one hash to check it.
export async function solve(prefix: string, target: string, signal?: AbortSignal, threads = Math.min(4, Math.max(1, availableParallelism() - 1))): Promise<string> {
  signal?.throwIfAborted();
  const workers = Array.from({ length: threads }, (_, start) => new Worker(WORKER, { eval: true, workerData: { prefix, target: target.toLowerCase(), start, step: threads } }));
  try {
    return await new Promise<string>((done, fail) => {
      for (const w of workers) { w.once('message', done); w.once('error', fail); }
      signal?.addEventListener('abort', () => fail(new Error('Stopped')), { once: true });
    });
  } finally {
    for (const w of workers) void w.terminate();
  }
}

async function call(path: string, init?: RequestInit) {
  const res = await fetch(LRCLIB + path, { ...init, headers: { ...HEADERS, ...init?.headers } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`LRCLIB answered: ${data?.message ?? `error ${res.status}`}`);
  return data;
}

const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

// Publishes the track and returns its LRCLIB id, or null while LRCLIB doesn't show it yet.
export async function publish(track: Track, signal?: AbortSignal, wait = 2000): Promise<number | null> {
  const { prefix, target } = await call('/api/request-challenge', { method: 'POST', signal });
  const nonce = await solve(prefix, target, signal);
  await call('/api/publish', { method: 'POST', headers: { 'X-Publish-Token': `${prefix}:${nonce}` }, body: JSON.stringify(track), signal });
  const query = new URLSearchParams({ track_name: track.trackName, artist_name: track.artistName, album_name: track.albumName, duration: String(track.duration) });
  const [kind, text] = track.syncedLyrics ? ['syncedLyrics', track.syncedLyrics] : ['plainLyrics', track.plainLyrics];
  for (let n = 0; n < 5; n++) { // the answer to "publish" has no id
    const found = await call(`/api/get?${query}`).catch(() => null);
    if (found && tidy(found[kind]) === tidy(text)) return found.id;
    await new Promise((r) => { setTimeout(r, wait); });
  }
  return null;
}

export function checkTrack(t: Track): Track {
  const text = [t?.trackName, t?.artistName, t?.albumName];
  // Without lyrics LRCLIB would mark the song as instrumental.
  if (!text.every((v) => typeof v === 'string' && v.trim()) || !(t.duration >= 1 && t.duration <= 3600) || typeof t.plainLyrics !== 'string' || !t.plainLyrics.trim() || typeof t.syncedLyrics !== 'string') throw new Error('Title, artist, album, length and lyrics are needed');
  return { trackName: t.trackName.trim(), artistName: t.artistName.trim(), albumName: t.albumName.trim(), duration: t.duration, plainLyrics: t.plainLyrics, syncedLyrics: t.syncedLyrics };
}

// Lets the Studio publish lyrics on LRCLIB while `npm run dev` runs.
export function lrclibPublisher(): Plugin {
  return {
    name: 'lrclib-publisher',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(PUBLISH_API, async (req, res) => {
        if (!fromStudio(req)) return sendJson(res, 403, { error: 'Only for the Studio on this machine' });
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Use POST' });
        const stop = new AbortController();
        res.on('close', () => stop.abort());
        try {
          const id = await publish(checkTrack(JSON.parse(await readBody(req, 200_000))), stop.signal);
          return sendJson(res, 200, { id });
        } catch (err) {
          return sendJson(res, 502, { error: err instanceof Error ? err.message : String(err) });
        }
      });
    },
  };
}
