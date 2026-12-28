import { describe, expect, it } from 'vitest';
import { legacyPath, lineParam, parsePath, songPath } from '../src/lib/route.ts';
import type { Mode } from '../src/store/settings.ts';

const at = (mode: Mode) => ({ slug: 'demo-song', mode });

describe('song paths', () => {
  it('has one for every mode, and reads it back', () => {
    const paths: [Mode, string][] = [
      ['line', '/songs/demo-song'], ['table', '/songs/demo-song/table'], ['quiz', '/songs/demo-song/quiz'], ['write', '/songs/demo-song/write'],
    ];
    for (const [mode, path] of paths) {
      expect(songPath(at(mode))).toBe(path);
      expect(parsePath(path)).toEqual({ page: 'song', slug: 'demo-song', mode });
    }
  });
  it('counts lines from 1', () => {
    expect(songPath(at('write'), 11)).toBe('/songs/demo-song/write?line=12');
    expect(songPath(at('write'), 0)).toBe('/songs/demo-song/write');
    expect(lineParam('line=12')).toBe(11);
    for (const bad of ['', 'line=0', 'line=x', 'line=1.5']) expect(lineParam(bad)).toBeNull();
  });
  it('falls back for what it does not know', () => {
    expect(parsePath('/songs/demo-song/nonsense')).toMatchObject({ mode: 'line' });
    expect(parsePath('/songs/demo-song/quiz/flow')).toMatchObject({ mode: 'quiz' }); // the quiz once had styles
    expect(parsePath('/songs')).toEqual({ page: 'library' });
    expect(parsePath('/elsewhere')).toEqual({ page: 'library' });
  });
});

it('old # links map to paths', () => {
  expect(legacyPath('#/play', at('table'))).toBe('/songs/demo-song/table');
  expect(legacyPath('#/studio/demo-song', at('line'))).toBe('/studio/demo-song');
  expect(legacyPath('#/library', at('line'))).toBe('/');
  expect(legacyPath('', at('line'))).toBeNull();
});
