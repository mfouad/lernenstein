import { describe, expect, it } from 'vitest';
import { ownText, parseOwn, stamp, timeLine } from '../src/sources/ownLyrics.ts';

describe('typed-in lyrics', () => {
  it('reads plain text without headings and empty lines', () => {
    expect(parseOwn('[Refrain]\n Ich gehe heute \n\nKommst du mit?')).toEqual([{ time: null, text: 'Ich gehe heute' }, { time: null, text: 'Kommst du mit?' }]);
  });
  it('reads LRC, also a line that comes twice', () => {
    expect(parseOwn('[ar:Band]\n[00:01.50][00:09.00]Ich gehe\n[00:05]Kommst du?').map((l) => [l.time, l.text])).toEqual([[1.5, 'Ich gehe'], [5, 'Kommst du?'], [9, 'Ich gehe']]);
  });
  it('keeps the order while only some lines have a time, and survives a round trip', () => {
    const text = '[01:02.50] Ich gehe\nKommst du mit?';
    expect(ownText(parseOwn(text))).toBe(text);
    expect([stamp(59.999), stamp(3.07)]).toEqual(['01:00.00', '00:03.07']);
  });
  it('drops the times a new one puts out of order', () => {
    const lines = [1, 2, 3, 9].map((time) => ({ time, text: 'x' }));
    expect(timeLine(lines, 1, 5).map((l) => l.time)).toEqual([1, 5, null, 9]);
    expect(timeLine(lines, 2, 1.5).map((l) => l.time)).toEqual([1, null, 1.5, 9]);
  });
});
