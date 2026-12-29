// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { checkTrack, publish, solve } from '../scripts/lrclibServer.ts';
import { clock, seconds } from '../src/studio/publishTrack.ts';

const track = { trackName: 'Demo', artistName: 'Nobody', albumName: 'Demo', duration: 100, plainLyrics: 'Ich gehe heute', syncedLyrics: '[00:01.00] Ich gehe heute' };
const EASY = `000F${'F'.repeat(60)}`;
const answer = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });
afterEach(() => vi.unstubAllGlobals());

it('finds a number whose hash is not above the target', async () => {
  const nonce = await solve('abc', EASY);
  expect(createHash('sha256').update(`abc${nonce}`).digest('hex') <= EASY.toLowerCase()).toBe(true);
});

it('stops when asked', async () => {
  const stop = new AbortController();
  const answered = solve('abc', '0'.repeat(64), stop.signal);
  stop.abort();
  await expect(answered).rejects.toThrow('Stopped');
});

it('publishes with the solved token and finds the new id, not older lyrics', async () => {
  const sent: { url: string; init?: RequestInit }[] = [];
  let looked = 0;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    sent.push({ url, init });
    if (url.endsWith('request-challenge')) return answer(200, { prefix: 'abc', target: EASY });
    if (url.endsWith('publish')) return answer(201, null);
    return answer(200, looked++ ? { id: 7, syncedLyrics: track.syncedLyrics } : { id: 3, syncedLyrics: '[00:09.00] Alt' });
  });
  expect(await publish(track, undefined, 1)).toBe(7);
  const post = sent[1].init!;
  const token = (post.headers as Record<string, string>)['X-Publish-Token'];
  expect(token).toMatch(/^abc:\d+$/);
  expect(createHash('sha256').update(token.replace(':', '')).digest('hex') <= EASY.toLowerCase()).toBe(true);
  expect(JSON.parse(post.body as string)).toEqual(track);
});

it('says why LRCLIB refused, and never sends a song without lyrics', async () => {
  vi.stubGlobal('fetch', async (url: string) => (url.endsWith('request-challenge') ? answer(200, { prefix: 'abc', target: EASY }) : answer(400, { message: 'incorrect token' })));
  await expect(publish(track, undefined, 1)).rejects.toThrow('incorrect token');
  expect(() => checkTrack({ ...track, plainLyrics: ' ' })).toThrow();
});

it('reads the length of a video', () => {
  expect(['3:45', '225', '0:09', '3:75', 'x', ''].map(seconds)).toEqual([225, 225, 9, null, null, null]);
  expect(clock(225.4)).toBe('3:45');
});
