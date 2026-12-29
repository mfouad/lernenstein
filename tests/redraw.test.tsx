import { act, cleanup, render } from '@testing-library/react';
import { Profiler, type ReactNode } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { analyzeLocal } from '../src/analysis/local/analyze.ts';
import { FullLine } from '../src/components/FullLine.tsx';
import { LyricsTable } from '../src/components/LyricsTable.tsx';
import { ScoreBar } from '../src/components/ScoreBar.tsx';
import { usePlayback } from '../src/store/playback.ts';
import type { LibraryItem } from '../src/types.ts';

const song = analyzeLocal('test', [
  { time: 0, text: 'Ich gehe heute in den Park' },
  { time: 5, text: 'Der Hund schläft im Garten' },
], {});
const item = { slug: 'test', title: 'Test', by: 'Test', source: 'static' } as LibraryItem;

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

const views: [string, ReactNode][] = [
  ['the line', <FullLine song={song} item={item} />],
  ['the full lyrics', <LyricsTable song={song} />],
  ['the score', <ScoreBar song={song} item={item} mode="quiz" />],
];

it.each(views)('%s redraws when the line changes, not when the clock runs', (_, view) => {
  usePlayback.getState().set({ active: 0, time: 0 });
  const onRender = vi.fn();
  render(<Profiler id="view" onRender={onRender}>{view}</Profiler>);
  onRender.mockClear();
  for (let i = 1; i <= 10; i++) act(() => usePlayback.getState().set({ time: i / 5 }));
  expect(onRender).not.toHaveBeenCalled();
  act(() => usePlayback.getState().set({ active: 1 }));
  expect(onRender).toHaveBeenCalled();
});
