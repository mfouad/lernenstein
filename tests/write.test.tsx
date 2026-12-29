import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WriteMode } from '../src/components/WriteMode.tsx';
import { addNextLetter, addNextWord, addApostrophe, askedAt, checkLine, fixIssue, leftovers, misspelling, standIns, versesRange, writeScore } from '../src/lib/write.ts';
import { fullForms } from '../src/lib/colloquial.ts';
import { QUIZ_RESET, usePlayback } from '../src/store/playback.ts';
import type { AnalyzedSong, LibraryItem } from '../src/types.ts';

// Invented lines only (see CLAUDE.md).
const LINE = 'Ich gehe heute in den Park.';
const kinds = (text: string, final = false) => checkLine(LINE, text, final).issues.map((i) => `${i.kind}:${text.slice(i.start, i.end).trim()}`);

describe('checkLine', () => {
  it('accepts the line without case, punctuation or umlauts', () => {
    expect(checkLine(LINE, 'ich gehe heute in den park').done).toBe(true);
    expect(checkLine('Die Tür heißt groß', 'die tuer heisst gross').done).toBe(true);
    expect(checkLine('Die Tür', 'die tur').done).toBe(true);
    expect(checkLine('Der Bär grüßt', 'der bar grusst').done).toBe(true);
    expect(checkLine('Es ist schon spät', 'es ist schön spat').done).toBe(false); // not the other way round
  });
  it('judges the word being typed from the first letter that cannot be right', () => {
    expect(kinds('Ich gehe heu')).toEqual([]);
    expect(kinds('Ich gehe hu')).toEqual(['wrong:hu']);
    expect(kinds('Ich gehe x')).toEqual(['wrong:x']);
    expect(kinds('Ich gehe i')).toEqual(['missing:']); // "in", the word after
    expect(kinds('Ich gehe in')).toEqual(['missing:']);
    expect(checkLine('Die Tür', 'die tu').issues).toEqual([]);
    expect(checkLine('Die Türen', 'die tur').issues).toEqual([]);
  });
  it('notes a missing umlaut or ß, apart from real mistakes', () => {
    const found = (line: string, text: string) => checkLine(line, text).issues.map((i) => `${i.kind}:${text.slice(i.start, i.end)}`);
    expect(found('Die große Tür ist zu', 'die grosse tur ist ')).toEqual(['umlaut:grosse', 'umlaut:tur']);
    expect(found('Die große Tür ist zu', 'die große tuer ixt ')).toEqual(['umlaut:tuer', 'wrong:ixt']);
    expect(found('Die große Tür ist zu', 'Die große Tür ist ')).toEqual([]);
    expect(found('Die Tür ist zu', 'die turr ')).toEqual(['wrong:turr']);
    expect(fixIssue('die tur ', checkLine('Die Tür ist zu', 'die tur ').issues[0])).toBe('die Tür ');
  });
  it('takes a word as finished after a space or Enter', () => {
    expect(kinds('Ich ge')).toEqual([]);
    expect(kinds('Ich ge ')).toEqual(['wrong:ge']);
    expect(kinds('Ich ge', true)).toEqual(['wrong:ge']);
  });
  it('marks only the word that is wrong, missing or extra', () => {
    expect(kinds('Ich gehe huete in den ')).toEqual(['wrong:huete']);
    expect(kinds('Ich gehe in den ')).toEqual(['missing:']);
    expect(kinds('Ich gehe dann heute in den ')).toEqual(['extra:dann']);
    expect(kinds('Ich in den ')).toEqual(['missing:']); // two words, one gap
  });
  it('fixes each kind', () => {
    const fix = (t: string) => fixIssue(t, checkLine(LINE, t).issues[0]);
    expect(fix('Ich gehe huete in ')).toBe('Ich gehe heute in ');
    expect(fix('Ich gehe in den ')).toBe('Ich gehe heute in den ');
    expect(fix('Ich gehe dann heute in ')).toBe('Ich gehe heute in ');
    expect(fix('gehe heute ')).toBe('Ich gehe heute ');
  });
});

it('misspelling finds just the wrong letters', () => {
  const marks = (a: string, b: string) => misspelling(a, b)?.map((r) => (r.kind === 'ok' ? r.text : r.kind === 'gap' ? '^' : `[${r.text}]`)).join('');
  expect(marks('Hauz', 'Haus')).toBe('Hau[z]');
  expect(marks('komst', 'kommst')).toMatch(/^ko(\^m|m\^)st$/);
  expect(marks('Gartten', 'Garten')).toMatch(/^Gar(\[t\]t|t\[t\])en$/);
  expect(marks('gros', 'groß')).toMatch(/^gro(\^s|s\^)$/);
  expect(marks('Tuxr', 'Tür')).toBe('Tu[x]r'); // the u isn't wrong
  expect(marks('Tüxr', 'Tür')).toBe('Tü[x]r');
  expect(marks('schön', 'schon')).toBe('sch[ö]n');
  expect(marks('Hund', 'Katze')).toBeUndefined();
  const typing = misspelling('hu', 'heute', true);
  expect(typing).toEqual([{ text: 'h', kind: 'ok' }, { text: 'u', kind: 'wrong' }]); // the rest isn't missing yet
});

it('standIns finds the letters typed for ä, ö, ü and ß', () => {
  const marks = (a: string, b: string) => standIns(a, b).map((p) => (p.exact ? p.text : `[${p.text}]`)).join('');
  expect(marks('Tur', 'Tür')).toBe('T[u]r');
  expect(marks('Tuer', 'Tür')).toBe('T[ue]r');
  expect(marks('Grosse', 'Größe')).toBe('Gr[o][ss]e');
});

it('a wrong half-typed word can be replaced, or get the word before it', () => {
  expect(addNextWord(LINE, 'Ich gehe hu')).toBe('Ich gehe heute ');
  const { issues } = checkLine(LINE, 'Ich gehe i');
  expect(fixIssue('Ich gehe i', issues[0])).toBe('Ich gehe heute i');
});

it('addNextWord adds a word, replaces a half-typed one, then fixes mistakes', () => {
  expect(addNextWord(LINE, '')).toBe('Ich ');
  expect(addNextWord(LINE, 'Ich ge')).toBe('Ich gehe ');
  expect(addNextWord(LINE, 'Ich gehe')).toBe('Ich gehe heute ');
  expect(addNextWord(LINE, 'Ich gehe huete in den Park')).toBe('Ich gehe heute in den Park');
});

describe('shortened words', () => {
  it.each([
    ["wär'", 'wäre'], ["war'n", 'waren'], ['geh’n', 'gehen'], ['gehn', 'gehen'], ["geht's", 'geht es'], ["hab's", 'habe es'], ['hab', 'habe'], ["ew'ge", 'ewige'],
    ["uns're", 'unsere'], ["d'rauf", 'darauf'], ["nich'", 'nicht'], ["un'", 'und'], ["auf'm", 'auf dem'], ["so'n", 'so ein'], ["mein'", 'meinen'], ["hab'n's", 'haben es'],
    ['ne', 'eine'], ['nix', 'nichts'], ['rein', 'herein'], ['drüber', 'darüber'], ["s'ist", 'es ist'],
  ])('%s may be written as %s', (short, full) => {
    expect(fullForms(short)).toContain(full);
    const line = `Ja ${short} Garten`;
    for (const way of [short, full]) expect(checkLine(line, `ja ${way} garten`)).toMatchObject({ done: true, issues: [] });
  });

  it('leaves ordinary words alone', () => {
    for (const w of ['zehn', 'Garten', 'nein', 'ohne', 'schön']) expect(fullForms(w)).toEqual([]);
    expect(checkLine("Wir war'n hier", 'wir waren da ').issues.map((i) => i.kind)).toEqual(['wrong']);
    expect(checkLine('Der Garten', 'der gartene ').done).toBe(false);
  });

  it('accepts the full form letter by letter, with the right help on the way', () => {
    const line = "Wie geht's dir, wenn wir war'n?";
    const full = 'wie geht es dir wenn wir waren';
    for (let n = 1; n < full.length; n++) expect([full.slice(0, n), checkLine(line, full.slice(0, n)).issues]).toEqual([full.slice(0, n), []]);
    expect(checkLine(line, full).done).toBe(true);
    expect(addNextWord(line, 'wie geht ')).toBe('wie geht es ');
    expect(addNextWord(line, 'wie ')).toBe("wie geht's ");
    expect(addNextLetter(line, 'wie geht ')?.text).toBe('wie geht e');
    expect(checkLine(line, 'wie geht es dir wenn wir warem ').issues.map((i) => i.kind)).toEqual(['wrong']);
  });

  it('fills in the apostrophe, and the full form still works after it', () => {
    const line = "Wir war'n müd' und wie geht's dir";
    expect(addApostrophe(line, 'wir war')).toBe("wir war'");
    for (const done of ["wir war'", 'wir wa', 'wir war ', "wir war'n", 'wir waren', 'wir wax']) expect(addApostrophe(line, done)).toBe(done);
    expect(addApostrophe(line, 'wir waren mud')).toBe("wir waren mud'");
    for (const text of ["wir war'n müd' und wie geht's dir", "wir war'en müd'e und wie geht'es dir", "wir war'en müd'e und wie geht' es dir"]) expect([text, checkLine(line, text).done]).toEqual([text, true]);
    expect(addApostrophe('Der Garten', 'der garten')).toBe('der garten');
  });

  it('knows what may still be typed when a line ends early', () => {
    expect(leftovers("Wenn ich wär'", 'wenn ich wär')).toContain('e');
    expect(leftovers("Wenn ich wär'", 'wenn ich wäre')).not.toContain('e');
    expect(leftovers('Der Garten', 'der garten')).toEqual([]);
  });
});

it('addNextLetter goes on from what is right so far', () => {
  const next = (text: string, line = LINE) => addNextLetter(line, text)?.text;
  expect(addNextLetter(LINE, '')).toEqual({ text: 'I', index: 0 });
  expect(addNextLetter(LINE, 'ich gehe ')).toEqual({ text: 'ich gehe h', index: 2 });
  expect(next('ich')).toBe('ich g');
  expect(next('ich gehe he')).toBe('ich gehe heu');
  expect(next('ich gehe hux')).toBe('ich gehe he');
  expect(next('x')).toBe('I');
  expect(next('die tu', 'Die Tür')).toBe('die tur');
  expect(next('die tue', 'Die Tür')).toBe('die tuer');
  expect(next('gros', 'groß ist')).toBe('groß');
  expect(next('wie geht', "Wie geht's dir")).toBe("wie geht's");
  expect(next('ich gehe heute in den park x')).toBeUndefined();
});

it('askedAt tells asking for help from the question mark of the line', () => {
  expect(askedAt(LINE, 'ich ge?')).toBe(6);
  expect(askedAt(LINE, '?')).toBe(0);
  expect(askedAt(LINE, 'ich gehe')).toBe(-1);
  expect(askedAt('Kommst du? Ich gehe', 'kommst du?')).toBe(-1);
  expect(askedAt('Kommst du? Ich gehe', 'kommst du? ?')).toBe(11);
  expect(askedAt('Kommst du? Ich gehe', 'kommst?')).toBe(6);
});

it('versesRange covers the line before, this one and the next', () => {
  const lines = [1, 4, 7, 10].map((time) => ({ time, text: 'x' }));
  expect(versesRange(lines, 1)).toEqual({ from: 1, to: 10 });
  expect(versesRange(lines, 0)).toEqual({ from: 1, to: 7 });
  expect(versesRange(lines, 3)).toEqual({ from: 7, to: 18 });
  expect(versesRange([{ time: null, text: 'x' }], 0)).toBeNull();
});

describe('WriteMode', () => {
  const song: AnalyzedSong = { slug: 'demo', engine: 'local', lines: [LINE, 'Kommst du mit?'].map((text, i) => ({ time: i * 3, text, tokens: [], question: null })) };
  const item: LibraryItem = { slug: 'demo', kind: 'song', title: 'Demo', by: 'Nobody', youtubeId: 'x', lyricsUrl: null, source: 'static', rights: 'pd', level: 'Beginner', why_it_works: '' };
  const field = () => screen.getByRole('textbox') as HTMLTextAreaElement;
  const type = (value: string) => fireEvent.change(field(), { target: { value } });
  beforeEach(() => usePlayback.setState({ active: 0, seekTo: null, playUntil: null, ...QUIZ_RESET }));
  afterEach(cleanup);

  it('moves on after a right line and ends with a score', () => {
    render(<WriteMode song={song} item={item} />);
    type('ich gehe heute in den park');
    expect(usePlayback.getState().active).toBe(1);
    expect(field().value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Share score' }));
    expect(screen.getByRole('img', { name: 'Demo, Nobody: 1 of 2 lines right, 6 words written from memory' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Score' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(field());
    type('.');
    expect(field().value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Help: next line' }));
    expect(screen.getByText('Not counted: 1 shown')).toBeTruthy();
  });

  it('shows the hint below the field as soon as a word is wrong', () => {
    render(<WriteMode song={song} item={item} />);
    const hint = () => screen.getByRole('status').textContent;
    type('ich gehe h');
    expect(hint()).toBe('');
    type('ich gehe hu');
    expect(hint()).toContain('“hu” · Check the spelling');
    type('ich gehe huete ');
    expect(hint()).toContain('“huete” · Check the spelling');
    expect(hint()).toContain('Starts with h, 5 letters');
    type('ich gehe huete im ');
    expect(hint()).toContain('“im” · Check the spelling');
    fireEvent.click(screen.getByRole('button', { name: 'Fix it' }));
    expect(field().value).toBe('ich gehe huete in ');
    type('ich gehe heute in ');
    expect(hint()).toBe('');
  });

  it('takes a line without its umlauts, notes it softly, and shows it with them', () => {
    const lines = ['Die Tür ist grün.', 'Kommst du mit?'].map((text, i) => ({ ...song.lines[i], text }));
    render(<WriteMode song={{ ...song, lines }} item={item} />);
    type('die tur ');
    expect(screen.getByRole('status').textContent).toContain("OK, it's spelled Tür");
    expect(field().getAttribute('aria-invalid')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Fix it' }));
    expect(field().value).toBe('die Tür ');
    type('die Tür ist grun');
    expect(screen.getByText('Die Tür ist grün.')).toBeTruthy();
    expect(usePlayback.getState().written).toEqual({ 0: 'own' }); // fixing an umlaut isn't help
  });

  it('shows and hides the line in English', () => {
    const lines = song.lines.map((l, i) => (i === 0 ? { ...l, translation: 'I am going to the park today.' } : l));
    render(<WriteMode song={{ ...song, lines }} item={item} />);
    const toggle = () => fireEvent.click(screen.getByRole('button', { name: 'Line translation' }));
    expect(screen.queryByTestId('line-english')).toBeNull();
    toggle();
    expect(screen.getByTestId('line-english').textContent).toMatch(/going to the park/);
    toggle();
    expect(screen.queryByTestId('line-english')).toBeNull();
  });

  it('shows and hides the word meanings, apart from the line translation', () => {
    const tokens = [['Ich', 'I', 'PRON'], ['gehe', 'to walk / to go', 'V']].map(([text, gloss, pos]) => ({ text, lemma: text, gloss, pos, slot: 0, clause: 0, clauseType: 'main', forms: [] })) as AnalyzedSong['lines'][0]['tokens'];
    render(<WriteMode song={{ ...song, lines: song.lines.map((l) => ({ ...l, tokens, translation: undefined })) }} item={item} />);
    const toggle = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    toggle('Word meanings');
    expect(screen.getByTestId('line-glosses').textContent).toBe('I · walk');
    expect(screen.queryByTestId('line-english')).toBeNull();
    toggle('Line translation');
    expect(screen.getByTestId('line-english').textContent).toBe('No translation for this line'); // not the meanings twice
    toggle('Word meanings');
    expect(screen.queryByTestId('line-glosses')).toBeNull();
    expect(screen.getByTestId('line-english').textContent).toBe('I · walk');
    toggle('Line translation');
  });

  it('turns ? into the next letter and shows the hint, which counts as help', () => {
    render(<WriteMode song={song} item={item} />);
    const hint = () => screen.getByRole('status').textContent;
    type('ich ?');
    expect(field().value).toBe('ich g');
    expect(hint()).toContain('Starts with g, 4 letters');
    type('ich g?');
    expect(field().value).toBe('ich ge');
    type('ich gehe h');
    expect(hint()).toBe('');
    type('ich gehe hx?');
    expect(field().value).toBe('ich gehe he');
    type('ich gehe heute in den par?');
    expect(usePlayback.getState()).toMatchObject({ active: 1, written: { 0: 'helped' } });
  });

  it('does not take the question mark at the end of a line for asking', () => {
    const lines = ['Kommst du mit?', LINE].map((text, i) => ({ ...song.lines[i], text }));
    render(<WriteMode song={{ ...song, lines }} item={item} />);
    type('kommst du mit');
    type('?');
    expect(field().value).toBe('');
    type('?');
    expect(field().value).toBe('I');
    expect(usePlayback.getState().written).toEqual({ 0: 'own' });
  });

  it('jumps over the apostrophe while typing, and lets it be deleted', () => {
    render(<WriteMode song={{ ...song, lines: song.lines.map((l) => ({ ...l, text: "Wir war'n im Garten" })) }} item={item} />);
    type('wir war');
    expect(field().value).toBe("wir war'");
    type('wir war');
    expect(field().value).toBe('wir war');
    type("wir war'en ");
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('takes the rest of a full form after the line is done, but not the start of the next line', () => {
    const lines = ["Wenn ich wär'", LINE, "Wenn ich wär'", 'Es ist schon spät'].map((text, i) => ({ ...song.lines[0], time: i, text }));
    render(<WriteMode song={{ ...song, lines }} item={item} />);
    type('wenn ich wär');
    type('e');
    expect(field().value).toBe('');
    type('i');
    expect(field().value).toBe('i');
    type(LINE);
    type('wenn ich wär');
    type('e');
    expect(field().value).toBe('e');
    expect(usePlayback.getState()).toMatchObject({ active: 3, written: { 0: 'own', 2: 'own' } });
  });

  it('shows how hard the line is, and L? goes on to the next', () => {
    render(<WriteMode song={{ ...song, lines: song.lines.map((l, i) => ({ ...l, level: i ? 'A2' : 'C1' })) }} item={item} />);
    expect(screen.getByRole('img', { name: 'Level C1' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Help: next line' }));
    expect(screen.getByRole('img', { name: 'Level A2' })).toBeTruthy();
  });

  it('counts the lines written without help, with a streak', () => {
    const lines = Array.from({ length: 5 }, (_, i) => ({ time: i, text: 'x' }));
    expect(writeScore(lines, { 0: 'helped', 1: 'own', 2: 'own', 3: 'own' }, 4)).toEqual({ total: 3, streak: 3 });
    expect(writeScore(lines, { 0: 'own', 1: 'own', 2: 'shown' }, 3)).toEqual({ total: 2, streak: 0 });
    render(<WriteMode song={song} item={item} />);
    expect(screen.getByTestId('score').textContent).toBe('0');
    type('ich gehe heute in den park');
    expect(screen.getByTestId('score').textContent).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Help: next line' }));
    expect(screen.getByTestId('score').textContent).toBe('1');
  });

  it('has a progress bar that opens another line', () => {
    render(<WriteMode song={song} item={item} />);
    expect(screen.getByRole('group', { name: 'Song progress, line 1 of 2' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Go to line 2' }));
    expect(screen.getByRole('textbox', { name: 'Write line 2' })).toBeTruthy();
  });

  it('play verses asks the player for the lines around this one', () => {
    render(<WriteMode song={song} item={item} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play verses' }));
    expect(usePlayback.getState()).toMatchObject({ seekTo: 0, restart: true, playUntil: 11 });
  });
});
