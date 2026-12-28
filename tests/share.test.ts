import { beforeEach, describe, expect, it } from 'vitest';
import { cleanName, parseShared, sharePath, slugify, xProfile } from '../src/lib/share.ts';
import { blankItem, findShared, isLocalOnly, loadDraft, mergeShipped, saveDraft, saveShared, shipped, toJson } from '../src/studio/draft.ts';
import type { LibraryItem } from '../src/types.ts';

const demo: LibraryItem = {
  slug: 'new-song-1', kind: 'song', title: 'Grüße aus dem Park 🎵', by: 'Erfundene Band', youtubeId: 'abcdefghi_-',
  lyricsUrl: 'https://lrclib.net/api/get/123', source: 'lrclib', rights: 'copyrighted', genre: 'Pop', level: 'Beginner',
  why_it_works: 'Kurze Sätze', sync: [{ line: 1, video: 2.5 }],
};
const hashOf = (path: string) => path.slice(path.indexOf('#'));
const forge = (patch: object) => parseShared('#' + btoa(JSON.stringify({ v: 1, title: 'Demo', source: 'lrclib', lyricsUrl: demo.lyricsUrl, ...patch })));

describe('share links', () => {
  it('carry the entry and the name, and nothing but URL-safe characters', () => {
    const path = sharePath({ item: demo, sharedBy: ' @demo_user ' });
    expect(path).toMatch(/^\/shared#[\w-]+$/);
    expect(parseShared(hashOf(path))).toEqual({ item: { ...demo, slug: 'gruesse-aus-dem-park' }, sharedBy: '@demo_user' });
    expect(parseShared(hashOf(sharePath({ item: demo })))!.sharedBy).toBeUndefined();
  });
  it('reject damaged links and unsafe or unusable sources', () => {
    const path = hashOf(sharePath({ item: demo }));
    for (const bad of ['', '#', '#%%%', path.slice(0, 40)]) expect(parseShared(bad)).toBeNull();
    expect(forge({})).not.toBeNull();
    expect(forge({ v: 2 })).toBeNull();
    expect(forge({ title: ' ' })).toBeNull();
    expect(forge({ source: 'nonsense' })).toBeNull();
    for (const lyricsUrl of ['javascript:alert(1)', 'https://evil.example/lrclib.net/api/get/1', null, 5]) expect(forge({ lyricsUrl })).toBeNull();
    expect(forge({ source: 'link', lyricsUrl: 'javascript:alert(1)' })).toBeNull();
    expect(forge({ source: 'wikisource', lyricsUrl: 'https://de.wikisource.org/wiki/%zz' })).toBeNull();
  });
  it('drop fields that make no sense', () => {
    const { item } = forge({ youtubeId: '"><script>', sync: [[1, 2], ['x', 1], [-1, 0], null], slug: '../x' })!;
    expect(item).toMatchObject({ youtubeId: null, sync: [{ line: 1, video: 2 }], slug: 'x' });
  });
});

it('names: plain, X handles and profile links', () => {
  expect(cleanName('  Demo   Person ')).toBe('Demo Person');
  expect(cleanName('https://x.com/demo_user?s=21')).toBe('@demo_user');
  expect(cleanName('a'.repeat(99))).toHaveLength(40);
  expect(xProfile('@demo_user')).toBe('https://x.com/demo_user');
  expect(xProfile('Demo')).toBeNull();
  expect(slugify('Über Straße!')).toBe('ueber-strasse');
});

describe('the library in this browser', () => {
  beforeEach(() => localStorage.clear());

  it('saves a shared song under a free slug and finds it again', () => {
    const taken = shipped()[0].slug;
    const entry = saveShared({ item: { ...demo, slug: taken }, sharedBy: 'Demo' })!;
    expect(entry.slug).toBe(`${taken}-2`);
    expect(loadDraft().find((i) => i.slug === entry.slug)).toEqual(entry);
    expect(loadDraft().filter(isLocalOnly)).toEqual([entry]);
    expect(findShared(demo, loadDraft())).toEqual(entry);
    expect(toJson(loadDraft())).not.toContain('sharedBy');
  });
  it('never names a new entry like a built-in one', () => {
    for (const kind of ['song', 'poem'] as const) expect(isLocalOnly(blankItem(kind, new Set()))).toBe(true);
  });
  it('stores nothing when nothing was changed', () => {
    saveDraft(shipped());
    expect(localStorage).toHaveLength(0);
  });
  it('follows the shipped library except where it was edited', () => {
    const e = (slug: string, title = slug) => ({ ...demo, slug, title });
    const base = [e('same'), e('edited'), e('deleted'), e('dropped')];
    const draft = [e('same'), e('edited', 'Mine'), e('dropped'), e('added')];
    const now = [e('same', 'Fixed'), e('edited', 'Theirs'), e('deleted'), e('new')];
    expect(mergeShipped(draft, base, now).map((i) => `${i.slug}:${i.title}`)).toEqual(['same:Fixed', 'edited:Mine', 'added:added', 'new:new']);
  });
});
