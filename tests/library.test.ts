import { describe, expect, it } from 'vitest';
import raw from '../data/library.json';
import { loadLibrary, serializeLibrary, type RawLibrary } from '../src/data/library.ts';
import { parseYoutubeId, typedSlug, validate } from '../src/studio/draft.ts';

describe('library round trip', () => {
  it('serialises the shipped library back to the same JSON', () => {
    expect(serializeLibrary(loadLibrary(raw as RawLibrary))).toEqual(raw);
  });

  it('keeps sync points ordered and drops empty ones', () => {
    const [a, b] = loadLibrary(raw as RawLibrary);
    const out = serializeLibrary([
      { ...a, sync: [{ line: 20, video: 25 }, { line: 5, video: 8 }] },
      { ...b, sync: [] },
    ]);
    expect(out.songs[0].sync).toEqual([{ line: 5, video: 8 }, { line: 20, video: 25 }]);
    expect(out.songs[1]).not.toHaveProperty('sync');
  });
});

describe('studio helpers', () => {
  it('extracts a YouTube id from links', () => {
    expect(parseYoutubeId('https://www.youtube.com/watch?v=Fpu5a0Bl8eY&t=3')).toBe('Fpu5a0Bl8eY');
    expect(parseYoutubeId('https://youtu.be/Fpu5a0Bl8eY')).toBe('Fpu5a0Bl8eY');
    expect(parseYoutubeId('')).toBeNull();
  });

  it('flags duplicate slugs as fatal', () => {
    const a = loadLibrary(raw as RawLibrary).find((i) => i.slug === 'du-hast')!;
    expect(validate([a, a]).some((p) => p.fatal)).toBe(true);
    expect(validate([a])).toEqual([]);
  });

  it('makes a working slug of what was typed, and refuses one that is taken or empty', () => {
    const [a, b] = loadLibrary(raw as RawLibrary);
    expect(typedSlug(a, ' Demo lied#Grün ', [a, b])).toEqual({ slug: 'demo-lied-gruen' });
    expect(typedSlug(a, a.slug, [a, b])).toEqual({ slug: a.slug });
    expect(typedSlug(a, b.slug, [a, b])).toHaveProperty('error');
    expect(typedSlug(a, '#', [a, b])).toHaveProperty('error');
    expect(validate([{ ...a, slug: 'Demo lied#eins' }]).some((p) => p.kind === 'slug' && p.fatal)).toBe(true);
  });
});

describe('routes', () => {
  it('parses the pages', async () => {
    const { parsePath, studioHref } = await import('../src/lib/route.ts');
    expect(parsePath('/')).toEqual({ page: 'library' });
    expect(parsePath('/studio')).toEqual({ page: 'studio', slug: undefined });
    expect(parsePath(studioHref('demo-song'))).toEqual({ page: 'studio', slug: 'demo-song' });
  });
});

describe('youtube name guessing', () => {
  it('splits "Artist - Title" and strips video noise', async () => {
    const { guessNames } = await import('../src/studio/lookup.ts');
    expect(guessNames({ title: 'Nena - 99 Luftballons (Official Video)', channel: 'NenaVEVO' })).toEqual({ by: 'Nena', title: '99 Luftballons' });
    expect(guessNames({ title: 'Mutter [Official 4K Video]', channel: 'Rammstein Official' })).toEqual({ by: 'Rammstein', title: 'Mutter' });
  });
});

describe('youtube name guessing, other separators', () => {
  it('handles pipes and year tags', async () => {
    const { guessNames } = await import('../src/studio/lookup.ts');
    expect(guessNames({ title: 'NENA | 99 Luftballons [1983]', channel: 'NENA' })).toEqual({ by: 'NENA', title: '99 Luftballons' });
  });
});
