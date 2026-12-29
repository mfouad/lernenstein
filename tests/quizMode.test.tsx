import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FullLine } from '../src/components/FullLine.tsx';
import { buildQuiz } from '../src/lib/quiz.ts';
import { barHeights, quizCheer, quizText } from '../src/lib/quizImage.ts';
import { QUIZ_RESET, usePlayback } from '../src/store/playback.ts';
import { useSettings } from '../src/store/settings.ts';
import type { AnalyzedSong, LibraryItem, Pos, Token } from '../src/types.ts';

// Invented words only (see CLAUDE.md). Lines 1 and 3 have no word to ask for.
const tok = (spec: string): Token => {
  const [text, pos] = spec.split(':');
  return { text, lemma: text.toLowerCase(), pos: pos as Pos, slot: 3, clause: 0, clauseType: 'main', forms: [], gloss: 'x' };
};
const song: AnalyzedSong = {
  slug: 'demo', engine: 'local',
  lines: ['schön:ADJ sehr:ADV', 'Hund:N Katze:N laufen:V', 'sehr:ADV gut:ADJ', 'Baum:N Haus:N singen:V']
    .map((l, i) => ({ time: i * 3, text: l, tokens: l.split(' ').map(tok), question: null })),
};
const item: LibraryItem = { slug: 'demo', kind: 'song', title: 'Demo', by: 'Nobody', youtubeId: 'x', lyricsUrl: null, source: 'static', rights: 'pd', level: 'Beginner', why_it_works: '' };
const active = () => usePlayback.getState().active;
const answer = () => fireEvent.click(screen.getByRole('button', { name: new RegExp(`${buildQuiz(song)[active()]!.answer}$`) }));

describe('quiz mode', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    useSettings.setState({ mode: 'quiz' });
    usePlayback.setState({ active: 0, seekTo: null, playUntil: null, ...QUIZ_RESET });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); useSettings.setState({ mode: 'line' }); });

  it('goes from question to question as they are answered, then sums up', async () => {
    render(<FullLine song={song} item={item} />);
    expect(active()).toBe(1);
    answer();
    await waitFor(() => expect(active()).toBe(3), { timeout: 2000 });
    expect(usePlayback.getState().seekTo).toBeNull();
    answer();
    expect(await screen.findByRole('dialog', { name: 'Quiz summary' }, { timeout: 2000 })).toBeTruthy();
    fireEvent.click(screen.getByText('Share my score'));
    expect(screen.getByRole('img', { name: /^Demo, Nobody: 22 points in the quiz, 2 of 2 right on the first try, best streak 2$/ })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Score' }), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(active()).toBe(1);
  });

  it('shows how hard the line is', () => {
    render(<FullLine song={{ ...song, lines: song.lines.map((l) => ({ ...l, level: 'B2' })) }} item={item} />);
    expect(screen.getByRole('img', { name: 'Level B2' })).toBeTruthy();
  });

  it('skips a line without a question when stepping back too', async () => {
    usePlayback.setState({ active: 3 });
    render(<FullLine song={song} item={item} />);
    usePlayback.getState().goTo(2, null);
    await waitFor(() => expect(active()).toBe(1));
  });

  it('plays the lines around this one, and stops listening when the mode is left', () => {
    const { unmount } = render(<FullLine song={song} item={item} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play verses' }));
    expect(usePlayback.getState()).toMatchObject({ active: 1, seekTo: 0, restart: true, playUntil: 9 });
    unmount();
    expect(usePlayback.getState().playUntil).toBeNull();
  });
});

it('the quiz poster: bars climb with a streak and drop after a wrong pick', () => {
  const [a, b, wrong, c, open] = barHeights(['first', 'first', 'later', 'first', 'open']);
  expect(b).toBeGreaterThan(a);
  expect(wrong).toBeLessThan(a);
  expect(c).toBe(a);
  expect(open).toBe(0);
  const score = { title: 'Demo', by: '', points: 1, best: 1, answers: ['first', 'open'] as const };
  expect(quizText({ ...score, answers: [...score.answers] })).toBe('Demo: 1 point in the quiz, 1 of 2 right on the first try, best streak 1');
  expect(quizCheer({ ...score, answers: ['first'] })).toBe('Quizmeister!');
  expect(quizCheer({ ...score, answers: [] })).toBe("Los geht's!");
});
