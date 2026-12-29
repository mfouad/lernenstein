import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { PlayerCard } from '../src/components/PlayerCard.tsx';
import { Header } from '../src/components/Header.tsx';
import { useSettings } from '../src/store/settings.ts';
import type { LibraryItem } from '../src/types.ts';

const item: LibraryItem = {
  slug: 'demo', kind: 'song', title: 'Demo', by: 'Nobody', youtubeId: null, lyricsUrl: null,
  source: 'static', rights: 'pd', level: 'Beginner', why_it_works: '',
};

beforeEach(() => {
  localStorage.clear();
  useSettings.setState({ repeat: 0, mode: 'line', hideTranslation: false, showLines: true });
});

describe('repeat button', () => {
  it('cycles off → 1 → 2 → 3 → off with a badge, never an "×"', () => {
    render(<PlayerCard item={item} song={undefined} />);
    const labels: string[] = [];
    for (let i = 0; i < 4; i++) {
      const btn = screen.getByRole('button', { name: /repeat each line/i });
      labels.push(btn.getAttribute('aria-label')!);
      expect(btn.textContent).not.toContain('×');
      fireEvent.click(btn);
    }
    expect(labels).toEqual([
      'Repeat each line: off',
      'Repeat each line 1 more time',
      'Repeat each line 2 more times',
      'Repeat each line 3 more times',
    ]);
    expect(useSettings.getState().repeat).toBe(0);
  });
});

describe('translation switch', () => {
  it('sits in the header: one for the words, one for the lines', () => {
    render(<Header library={[item]} item={item} />);
    const toggle = screen.getByRole('switch', { name: 'Word meanings' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    expect(useSettings.getState()).toMatchObject({ hideTranslation: true, showLines: true });
    const lines = screen.getByRole('switch', { name: 'Line translation' });
    expect(lines.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(lines);
    expect(useSettings.getState().showLines).toBe(false);
  });
});

it('settings from before: only the grammar style is kept, unless grammar was hidden', async () => {
  const load = async (state: object) => {
    localStorage.setItem('lernenstein-settings', JSON.stringify({ state, version: 3 }));
    await useSettings.persist.rehydrate();
    return useSettings.getState().gstyle;
  };
  expect(await load({ gstyle: 'color' })).toBe('plain');
  expect(await load({ gstyle: 'underline' })).toBe('plain');
  expect(await load({ gstyle: 'grammar' })).toBe('grammar');
  expect(await load({ gstyle: 'grammar', hideGrammar: true })).toBe('plain');
});

it('settings from before: whoever hid the English does not suddenly see the lines', async () => {
  for (const hideTranslation of [true, false]) {
    localStorage.setItem('lernenstein-settings', JSON.stringify({ state: { hideTranslation }, version: 4 }));
    await useSettings.persist.rehydrate();
    expect(useSettings.getState().showLines).toBe(!hideTranslation);
  }
});
