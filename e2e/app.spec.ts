import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { expect, test, type Route } from '@playwright/test';

// Invented lyrics only (see CLAUDE.md): LRCLIB is mocked with this text.
const INVENTED_LRC = '[00:01.00]Ich gehe heute in den Park.\n[00:04.00]Kommst du heute mit?\n[00:07.00]Wo wohnst du?';

// Never write test lyrics to the real public/lyrics/.
test.beforeEach(({ context }) => context.route('**/api/own-lyrics*', (route) => route.fulfill({ json: {} })));

test('public-domain song: line by line, translation, table', async ({ page }) => {
  await page.goto('/#/play');
  await expect(page.getByText('Gedanken', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Thoughts are free,')).toBeVisible();
  await page.getByRole('radio', { name: 'Full lyrics' }).click();
  await expect(page.getByText('who does it')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Grammar' }).click();
  await expect(page.getByText('who does it')).toBeVisible();
  await expect(page.getByText('thoughts are free.').first()).toBeVisible();
});

test('saved words survive a reload', async ({ page }) => {
  await page.goto('/#/play');
  await page.getByText('Gedanken', { exact: true }).first().hover();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('tab', { name: /Saved · 1/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('tab', { name: /Saved · 1/ })).toBeVisible();
});

test('fetched lyrics load from the device cache when the source is down', async ({ page }) => {
  let sourceUp = true;
  await page.route('https://lrclib.net/**', (route) => sourceUp
    ? route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } })
    : route.abort());
  await page.addInitScript(() => {
    if (!localStorage.getItem('lernenstein-settings')) {
      localStorage.setItem('lernenstein-settings', JSON.stringify({ state: { slug: 'du-hast' }, version: 0 }));
    }
  });

  await page.goto('/#/play');
  await expect(page.getByText('gehe', { exact: true })).toBeVisible();

  sourceUp = false;
  await page.reload();
  await expect(page.getByText('gehe', { exact: true })).toBeVisible();
  await expect(page.getByText(/source is unavailable/)).toHaveCount(0);
});

test('W-question chip appears on a question line', async ({ page }) => {
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } }));
  await page.addInitScript(() => localStorage.setItem('lernenstein-settings', JSON.stringify({ state: { slug: 'du-hast' }, version: 0 })));
  await page.goto('/#/play');
  await expect(page.getByText('gehe', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Grammar' }).click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText(/W-Frage · question word, then verb/)).toBeVisible();
});

test('write mode: marks a wrong word, fixes it from the overlay, helps with words and lines', async ({ page }) => {
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } }));
  await page.addInitScript(() => localStorage.setItem('lernenstein-settings', JSON.stringify({ state: { slug: 'du-hast' }, version: 0 })));
  await page.goto('/#/play');
  await page.getByRole('radio', { name: 'Write' }).click();
  const field = page.getByRole('textbox');
  await field.pressSequentially('ich gehe huete in ');
  const wrong = page.locator('[data-issue=wrong]');
  await expect(wrong).toHaveText('huete');
  await expect(wrong.locator('[data-letters=wrong]')).toHaveText('ue');
  await expect(page.getByText(/Starts with h, 5 letters/)).toBeVisible();
  await page.getByRole('button', { name: 'Fix it' }).click();
  await expect(field).toHaveValue('ich gehe heute in ');
  await page.getByRole('button', { name: 'Help: next word' }).click();
  await page.keyboard.type('Park');
  await expect(page.getByText('Ich gehe heute in den Park.')).toBeVisible();
  await expect(field).toHaveValue('');
  await page.getByRole('button', { name: 'Help: next line' }).click();
  await page.getByRole('button', { name: 'Share score' }).click();
  await expect(page.getByRole('img', { name: /Rammstein: 0 of 3 lines right/ })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Save image' }).click();
  expect((await download).suggestedFilename()).toBe('lernenstein-score.png');
  await page.keyboard.press('Escape');
  await expect(field).toBeFocused();
  await page.keyboard.type('wo ?');
  await expect(field).toHaveValue('wo w');
  await expect(page.getByText(/Starts with w, 6 letters/)).toBeVisible();
  await page.keyboard.type('ohnst du');
  await expect(page.getByText('Not counted: 2 with help, 1 shown')).toBeVisible();
});

test('permalinks: modes, back button, a line, and fallbacks', async ({ page }) => {
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } }));
  await page.goto('/songs/du-hast/write?line=2');
  await expect(page.getByRole('textbox', { name: 'Write line 2' })).toBeVisible();
  await expect(page).toHaveTitle(/^Du Hast · Write/);
  await page.getByRole('radio', { name: 'Quiz' }).click();
  await expect(page).toHaveURL(/\/songs\/du-hast\/quiz$/);
  await page.goBack();
  await expect(page.getByRole('radio', { name: 'Write' })).toBeChecked();

  await page.goto('/songs/du-hast/quiz/repeat'); // an old link, from when the quiz had styles
  await expect(page).toHaveURL(/\/songs\/du-hast\/quiz$/);
  await page.getByRole('link', { name: 'Lernenstein' }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await page.goto('/songs/du-hast/nonsense');
  await expect(page).toHaveURL(/\/songs\/du-hast$/);
  await page.goto('/songs/no-such-song');
  await expect(page).toHaveURL(/:\d+\/$/);
  await page.getByRole('link', { name: 'Play Du Hast' }).click();
  await expect(page).toHaveURL(/\/songs\/du-hast$/);
});

// 0.0.0.0 reaches the same server, but the app doesn't count it as "this machine".
const PUBLISHED = 'http://0.0.0.0:5174';

test('share a song from the Studio; the receiver saves it and finds it in the library', async ({ page, browser }) => {
  const mock = (route: import('@playwright/test').Route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } });
  await page.route('https://lrclib.net/**', mock);
  await page.goto(PUBLISHED);
  await page.getByRole('button', { name: 'Add song' }).click();
  await page.getByLabel('Title', { exact: true }).fill('Im Park');
  await page.getByLabel('Artist').fill('Erfundene Band');
  await page.getByRole('button', { name: /^Share/ }).click();
  await expect(page.getByText(/Add a lyrics URL/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByLabel('Lyrics URL', { exact: true }).fill('https://lrclib.net/api/get/123');
  await page.getByRole('button', { name: /^Share/ }).click();
  await page.getByLabel(/Your name or X handle/).fill('@demo_user');
  const url = await page.getByRole('textbox', { name: 'Link', exact: true }).inputValue();

  const other = await (await browser.newContext()).newPage();
  await other.route('https://lrclib.net/**', mock);
  await other.goto(url);
  await expect(other.getByRole('heading', { name: 'Im Park' })).toBeVisible();
  await expect(other.getByRole('link', { name: '@demo_user' })).toHaveAttribute('href', 'https://x.com/demo_user');
  await expect(other.getByText('Lyrics found: 3 lines, timed to the song.')).toBeVisible();
  await other.getByRole('button', { name: 'Save and play' }).click();
  await expect(other).toHaveURL(/\/songs\/im-park$/);
  await expect(other.getByText('gehe', { exact: true })).toBeVisible();

  await other.goto(PUBLISHED);
  await other.getByRole('button', { name: /Only on this device · 1/ }).click();
  await expect(other.getByRole('listitem').filter({ hasText: 'Shared by: @demo_user' })).toHaveCount(1);
  await expect(other.getByRole('link', { name: /^Play / })).toHaveCount(1);
  await other.getByRole('button', { name: 'Share Im Park' }).click();
  await expect(other.getByRole('textbox', { name: 'Link', exact: true })).toHaveValue(/\/shared#[\w-]+$/);
  await other.keyboard.press('Escape');
  await other.goto(url);
  await expect(other.getByText('already in your library')).toBeVisible();
  await other.goto(`${PUBLISHED}/shared#broken`);
  await expect(other.getByText("This link doesn't open a song")).toBeVisible();
});

test('published site: built-in songs are read-only, own songs can be added, edited and deleted', async ({ page }) => {
  await page.goto(PUBLISHED);
  await expect(page.getByRole('link', { name: 'Play Du Hast' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Edit / })).toHaveCount(0);
  await page.goto(`${PUBLISHED}/studio/du-hast`);
  await expect(page.getByText(/no songs of your own yet/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Export/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Song', exact: true }).click();
  await page.getByLabel('Title', { exact: true }).fill('Im Park');
  await page.getByLabel('Slug', { exact: true }).fill('du-hast');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/belongs to a built-in song/)).toBeVisible();
  await page.reload();
  await page.getByLabel('Slug', { exact: true }).fill('im-park');
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Play Du Hast' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: /^Edit / })).toHaveCount(1);
  await page.getByRole('link', { name: 'Edit Im Park' }).click();
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText(/no songs of your own yet/)).toBeVisible();
});

test('on localhost, built-in songs copy a permalink and the share box has a link and the export', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('button', { name: 'Copy a link to Du Hast' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/songs\/du-hast$/);

  await page.getByRole('button', { name: 'Add song' }).click();
  await page.getByLabel('Title', { exact: true }).fill('Im Park');
  await page.getByLabel('Lyrics URL', { exact: true }).fill('https://lrclib.net/api/get/123');
  for (const where of ['studio', 'library']) {
    if (where === 'library') await page.getByRole('link', { name: 'Library', exact: true }).click();
    await page.getByRole('button', { name: 'Share Im Park' }).click();
    await expect(page.getByRole('textbox', { name: 'Link', exact: true })).toHaveValue(/^http:\/\/localhost:5174\/shared#[\w-]+$/);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export library.json' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('library.json');
    const { songs } = JSON.parse(readFileSync(await file.path(), 'utf8'));
    expect(songs.at(-1).title).toBe('Im Park');
    expect(songs.length).toBeGreaterThan(1);
    await page.keyboard.press('Escape');
  }
});

test('quiz: the score is shared as its own picture', async ({ page }) => {
  await page.goto('/songs/die-gedanken-sind-frei/quiz');
  await page.getByRole('button', { name: 'Share score' }).click();
  await expect(page.getByRole('img', { name: /^Die Gedanken sind frei, .*: 0 points in the quiz/ })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Save image' }).click();
  expect((await download).suggestedFilename()).toBe('lernenstein-quiz.png');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Share score' })).toBeFocused();
});

test('favourites: from the song page to the top of the library, until the song is deleted', async ({ page }) => {
  await page.goto('/songs/die-gedanken-sind-frei');
  await page.getByRole('button', { name: 'Favourite Die Gedanken sind frei' }).click();
  await page.goto('/');
  const top = page.getByRole('region', { name: 'Favourites' });
  await expect(top.getByRole('listitem')).toHaveCount(1);

  await page.getByRole('button', { name: 'Add song' }).click();
  await page.getByLabel('Title', { exact: true }).fill('Im Park');
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'Favourite Im Park' }).click();
  await expect(top.getByRole('listitem')).toHaveCount(2);
  await top.getByRole('link', { name: 'Edit Im Park' }).click();
  await page.getByLabel('Slug', { exact: true }).fill('im-park');
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(top.getByRole('listitem')).toHaveCount(2);
  await top.getByRole('link', { name: 'Edit Im Park' }).click();
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(top.getByRole('listitem')).toHaveCount(1);
});

test('quiz: the listen and hint buttons never cover an answer', async ({ page }) => {
  for (const width of [800, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/songs/die-gedanken-sind-frei/quiz');
    const box = async (name: RegExp) => (await page.getByRole('button', { name }).boundingBox())!;
    const answers = (await page.getByRole('group', { name: 'Pick the hidden word' }).boundingBox())!;
    const [listen, hint] = [await box(/^Play verses/), await box(/^Show a hint/)];
    expect(listen.x + listen.width).toBeLessThanOrEqual(answers.x);
    expect(hint.x).toBeGreaterThanOrEqual(answers.x + answers.width);
    for (const b of await page.getByRole('group', { name: 'Pick the hidden word' }).getByRole('button').all()) {
      const a = (await b.boundingBox())!;
      expect(a.x).toBeGreaterThanOrEqual(answers.x - 1);
      expect(a.x + a.width).toBeLessThanOrEqual(answers.x + answers.width + 1);
    }
  }
});

test('Studio: AI meanings are saved in the project and the song then needs no dictionary', async ({ page }) => {
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } }));
  let dictionary = 0;
  await page.route('**/dict/de-en.json*', (route) => { dictionary++; return route.abort(); });
  let translationsWork = false;
  const events = (result: object) => (route: Route) => route.fulfill({ contentType: 'application/x-ndjson', body: [
    { type: 'request', round: 1, total: 13, effort: route.request().postDataJSON().effort ?? 'low', schema: true, messages: [{ role: 'user', content: 'the prompt' }] },
    { type: 'progress', thinking: 40, done: 13 },
    { type: 'answer', raw: '{"from":"the model"}', usage: { prompt: 900, completion: 400, reasoning: 20, cost: 0 } },
    { type: 'done', result },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n' });
  const words = [
    ['Ich', 'ich', 'I', 'pron'], ['gehe', 'gehen', 'stroll', 'verb'], ['heute', 'heute', 'today', 'adv'], ['in', 'in', 'to', 'prep'], ['den', 'der', 'the', 'det'], ['Park', 'Park', 'park', 'noun'],
    ['Kommst', 'mitkommen', 'come along', 'verb'], ['du', 'du', 'you', 'pron'], ['heute', 'heute', 'today', 'adv'], ['mit', 'mit', 'along', 'particle'],
    ['Wo', 'wo', 'where', 'adv'], ['wohnst', 'wohnen', 'live', 'verb'], ['du', 'du', 'you', 'pron'],
  ].map(([word, base, meaning, type], i) => ({ id: i + 1, word, base, type, meaning }));
  let file: string | null = null; // what would be in public/glosses/
  await page.route('**/glosses/du-hast.json', (route) => (file ? route.fulfill({ contentType: 'application/json', body: file }) : route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })));
  await page.route('**/api/ai-glosses', (route) => (route.request().method() === 'PUT'
    ? (file = route.request().postData(), route.fulfill({ json: { path: 'public/glosses/du-hast.json' } }))
    : route.request().method() === 'GET'
    ? route.fulfill({ json: { ready: true, preferred: 'test/model', models: [{ id: 'test/cheaper', price: '$0.01 / $0.02', efforts: [] }, { id: 'test/model', price: '$0.10 / $0.50', efforts: ['low', 'high'] }] } })
    : route.request().postDataJSON().task === 'translations'
      ? (translationsWork ? events({ missing: [], translations: ['I am going to the park today.', 'Are you coming along?', 'Where do you live?'], levels: ['A1', 'A2', 'C1'], reasons: ['Präsens + everyday words', 'separable verb', ''] })(route) : route.fulfill({ status: 502, json: { error: 'busy' } }))
      : events({ missing: [], words })(route)));

  await page.goto('/studio/du-hast');
  await expect(page.getByLabel('Model', { exact: true })).toHaveValue('test/model');
  await page.getByRole('button', { name: 'Get meanings' }).click();
  await expect(page.getByText('Saved 13 of 13 words to public/glosses/du-hast.json. The line translations failed.')).toBeVisible();
  const call = page.getByRole('region', { name: 'Word meanings' });
  await expect(call).toContainText('13 of 13 words');
  await expect(call).toContainText('Effort: low · Strict format · Tokens: 900 in, 400 out (20 thinking) · Free');
  await call.getByText('Raw answer').click();
  await expect(call).toContainText('"from": "the model"');
  await expect(page.getByRole('region', { name: 'Line translations' })).toContainText('busy');
  await expect(page.getByRole('row', { name: 'gehe stroll gehen verb' })).toBeVisible();
  translationsWork = true;
  await page.getByLabel('Thinking effort').selectOption('high');
  await page.getByRole('button', { name: 'Get again' }).click();
  await expect(page.getByText('Saved 13 of 13 words and the line translations to public/glosses/du-hast.json.')).toBeVisible();
  await expect(call).toContainText('Effort: high');
  await expect(page.getByTestId('song-level')).toContainText('Average 2.7 of 5 · Lines: A1 1, A2 1, B1 0, B2 0, C1 1');
  await expect(page.getByText('Präsens + everyday words')).toBeVisible(); // written out here, a tooltip in the song
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('du-hast.json');
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual(JSON.parse(file!));

  await page.goto('/songs/du-hast');
  await expect(page.getByText('stroll', { exact: true })).toBeVisible();
  await expect(page.getByText('I am going to the park today.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Level A1' })).toHaveAttribute('title', 'Level A1: Präsens + everyday words');
  await page.goto('/songs/du-hast/table');
  await expect(page.getByRole('img', { name: 'Level C1' })).toBeVisible();
  expect(dictionary).toBe(0);

  // One line more: the translations no longer fit, and the Studio says so at once.
  await page.goto('/studio/du-hast');
  const box = page.getByRole('textbox', { name: 'Lyrics text' });
  await expect(box).toHaveValue(/Park/);
  await expect(page.getByRole('button', { name: 'Get again' })).toBeVisible();
  const warning = page.getByText('The lyrics have changed since (now 4 different lines, 3 translations)');
  await expect(warning).toHaveCount(0);
  await box.fill(`${await box.inputValue()}\n[00:10.00] Ich komme gern.`);
  await expect(warning).toBeVisible();
});

test('Studio: the whole library is downloaded with lyrics and AI meanings, and restored', async ({ page, browser }) => {
  const gloss = { slug: 'du-hast', model: 'test/model', words: [{ word: 'park', base: 'Park', type: 'noun', meaning: 'park' }] };
  const mock = (p: typeof page, files: object | null, saved: unknown[] = []) => Promise.all([
    p.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } })),
    p.route('**/glosses/*.json', (route) => (files && route.request().url().includes('du-hast') ? route.fulfill({ json: files }) : route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))),
    p.route('**/api/ai-glosses', (route) => {
      if (route.request().method() === 'PUT') saved.push(route.request().postDataJSON());
      return route.fulfill({ json: { ready: false, models: [], preferred: '', path: '' } });
    }),
  ]);
  await mock(page, gloss);
  await page.goto('/songs/du-hast/table');
  await expect(page.getByText('Kommst').first()).toBeVisible();
  await page.goto('/studio/du-hast');
  await page.getByLabel('Title', { exact: true }).fill('My own title');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download all' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^lernenstein-backup-\d{4}-\d\d-\d\d\.json$/);
  const text = await readFile(await download.path(), 'utf8');
  const backup = JSON.parse(text);
  expect(backup.texts.map((t: { slug: string }) => t.slug)).toContain('du-hast');
  expect(backup.glosses).toEqual([gloss]);

  const context = await browser.newContext(); // another browser, with nothing in it
  const fresh = await context.newPage();
  const saved: unknown[] = [];
  await mock(fresh, null, saved);
  await fresh.goto('/studio/du-hast');
  await expect(fresh.getByLabel('Title', { exact: true })).toHaveValue('Du Hast');
  const pick = (name: string, body: string) => fresh.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(body) });
  await pick('bad.json', JSON.stringify({ ...backup, texts: [{}] }));
  await expect(fresh.getByText('Not restored: This backup is damaged')).toBeVisible();
  fresh.on('dialog', (d) => d.accept());
  await pick('backup.json', text);
  await expect(fresh.getByText(/^Restored \d+ entries$/)).toBeVisible();
  expect(saved).toEqual([gloss]);
  await fresh.goto('/studio/du-hast');
  await expect(fresh.getByLabel('Title', { exact: true })).toHaveValue('My own title');
  await fresh.unroute('https://lrclib.net/**');
  await fresh.route('https://lrclib.net/**', (route) => route.abort()); // the lyrics come from the backup
  await fresh.goto('/songs/du-hast/table');
  await expect(fresh.getByText('Kommst').first()).toBeVisible();
  await context.close();
});

test('Studio: edits are saved to the project, and a refused save keeps them', async ({ page }) => {
  let sent: { library: { songs: { slug: string; title: string }[] }; base: { songs: { slug: string; title: string }[] } } | undefined;
  let refuse = true;
  await page.route('**/api/library', (route) => { // never the real file
    sent = route.request().postDataJSON();
    return refuse ? route.fulfill({ status: 409, json: { error: 'has changed' } }) : route.fulfill({ json: { path: 'data/library.json' } });
  });
  const title = (list: { slug: string; title: string }[]) => list.find((s) => s.slug === 'du-hast')?.title;
  await page.goto('/studio/du-hast');
  const save = page.getByRole('button', { name: 'Save to project' });
  await expect(save).toBeDisabled();
  await page.getByLabel('Title', { exact: true }).fill('My own title');
  let said = '';
  page.on('dialog', (d) => { said = d.message(); return d.accept(); });
  await save.click();
  await expect.poll(() => said).toBe('Not saved: has changed');
  await expect(save).toBeEnabled();
  refuse = false;
  await save.click();
  await expect(page.getByText('Saved to data/library.json')).toBeVisible();
  await expect(save).toBeDisabled();
  expect([title(sent!.base.songs), title(sent!.library.songs)]).toEqual(['Du Hast', 'My own title']);
  await page.getByLabel('Title', { exact: true }).fill('Another one'); // the next save starts from the last one
  await save.click();
  await expect.poll(() => title(sent!.library.songs)).toBe('Another one');
  expect(title(sent!.base.songs)).toBe('My own title');
});

test('Studio: a song fetched from YouTube gets its slug from the title', async ({ page }) => {
  await page.route('https://www.youtube.com/oembed*', (route) => route.fulfill({ json: { title: 'Erfundene Band - Grüße aus dem Park (Official Video)', author_name: 'x' } }));
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: route.request().url().includes('/search')
    ? [{ id: 5, trackName: 'Grüße aus dem Park', artistName: 'Erfundene Band', duration: 100, syncedLyrics: '[00:01.00]Hallo' }] : { syncedLyrics: INVENTED_LRC, plainLyrics: null } }));
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Song', exact: true }).click();
  await expect(page.getByLabel('Slug', { exact: true })).toHaveValue(/^new-song-\d+$/);
  await page.getByLabel('YouTube link or song name').fill('https://youtu.be/abcdefghi_-');
  await page.getByRole('button', { name: 'Fetch everything' }).click();
  await expect(page.getByLabel('Slug', { exact: true })).toHaveValue('gruesse-aus-dem-park');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Grüße aus dem Park');
  await expect(page.getByLabel('Lyrics URL', { exact: true })).toHaveValue('https://lrclib.net/api/get/5');
});

test('Studio: other lyrics are searched on LRCLIB, and fetched again', async ({ page }) => {
  await page.route(/youtube\.com\/iframe_api/, (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE }));
  let text = 'Ich gehe heute in den Park.';
  const searches: (string | null)[] = [];
  await page.route('https://lrclib.net/**', (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.endsWith('/search')) return route.fulfill({ json: { syncedLyrics: null, plainLyrics: url.pathname.endsWith('/5') ? 'Wo wohnst du?' : url.pathname.endsWith('/6') ? 'Heute kommst du.' : text } });
    searches.push(url.searchParams.get('q'));
    return route.fulfill({ json: [{ id: 5, trackName: 'Im Park', artistName: 'Erfundene Band', duration: 100, syncedLyrics: null }, { id: 6, trackName: 'Im Garten', artistName: 'Erfundene Band', duration: 101, syncedLyrics: null }] });
  });
  await page.goto('/studio/du-hast');
  const box = page.getByRole('textbox', { name: 'Lyrics text' });
  const search = page.getByRole('search', { name: 'Lyrics on LRCLIB' });
  await expect(box).toHaveValue(text);
  const first = await page.getByLabel('Lyrics URL', { exact: true }).inputValue();
  text = 'Kommst du heute mit?';
  await search.getByRole('button', { name: 'Fetch again' }).click();
  await expect(box).toHaveValue(text);

  await expect(search.getByLabel('Song to search for')).toHaveValue('Du Hast');
  await expect(search.getByLabel('Singer to search for')).toHaveValue('Rammstein');
  await search.getByRole('button', { name: 'Search LRCLIB' }).click();
  await expect(search.getByRole('button', { name: 'Im Park' })).toBeVisible();
  await search.getByLabel('Song to search for').fill('Im Park');
  await search.getByLabel('Singer to search for').fill('');
  await search.getByLabel('Singer to search for').press('Enter');
  await expect.poll(() => searches).toEqual(['Rammstein Du Hast', 'Im Park']);
  await search.getByRole('button', { name: 'Im Park' }).click();
  await expect(box).toHaveValue('Wo wohnst du?');
  await expect(page.getByLabel('Lyrics URL', { exact: true })).toHaveValue('https://lrclib.net/api/get/5');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Du Hast'); // only the search was changed

  // Another version is one click away, also with the video open, and so is the first one.
  await page.getByRole('button', { name: 'Time to video' }).click();
  await search.getByRole('button', { name: 'Im Garten' }).click();
  await expect(page.getByRole('list', { name: 'Lines to time' })).toContainText('Heute kommst du.');
  await search.getByRole('button', { name: 'Back to the first lyrics' }).click();
  await expect(page.getByLabel('Lyrics URL', { exact: true })).toHaveValue(first);
  await expect(page.getByRole('list', { name: 'Lines to time' })).toContainText(text);
  await expect(search.getByRole('button', { name: 'Back to the first lyrics' })).toHaveCount(0);
});

// Stands in for YouTube's player: a clock that runs while "playing".
const FAKE_YOUTUBE = `window.YT = { PlayerState: {}, Player: class {
  constructor(el, o) { el = typeof el === 'string' ? document.getElementById(el) : el; this.f = document.createElement('iframe'); el.replaceWith(this.f); this.el = el; this.o = o; this.at = 0; window.fakePlayer = this; setTimeout(() => o.events.onReady({ target: this })); }
  getIframe() { return this.f; } getCurrentTime() { return this.at; } getDuration() { return 100; } seekTo(t) { this.at = t; } setPlaybackRate() {} destroy() { this.f.replaceWith(this.el); }
  playVideo() { this.o.events.onStateChange({ target: this, data: 1 }); } pauseVideo() { this.o.events.onStateChange({ target: this, data: 2 }); }
  cueVideoById() {} addEventListener() {} removeEventListener() {}
} }; window.onYouTubeIframeAPIReady?.();`;

test('Studio: your own lyrics, typed in and timed', async ({ page }) => {
  await page.route(/youtube\.com\/iframe_api/, (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE }));
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: null, plainLyrics: 'Ich gehe heute in den Park.' } }));
  await page.goto('/studio/du-hast');
  const box = page.getByRole('textbox', { name: 'Lyrics text' });
  await expect(box).toHaveValue('Ich gehe heute in den Park.'); // starts from the lyrics it had
  await expect(page.getByText('1 lines, not timed yet · from LRCLIB')).toBeVisible();
  await box.fill('');
  await box.pressSequentially('Ich gehe heute in den Park.\nKommst du heute mit?\nWo wohnst du?'); // typing goes on while it becomes an own copy
  await expect(page.getByText('3 lines, not timed yet · your own')).toBeVisible();
  await page.getByRole('button', { name: 'Time to video' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const at = (t: number) => page.evaluate((s) => { (window as unknown as { fakePlayer: { at: number } }).fakePlayer.at = s; }, t);
  const rows = page.getByRole('list', { name: 'Lines to time' }).getByRole('listitem');
  for (const [i, t] of [2.15, 5.15, 8.15].entries()) {
    await at(t);
    await page.keyboard.press('s');
    await expect(rows.nth(i)).toContainText(`00:0${Math.floor(t)}.00`);
  }
  await expect(page.getByRole('button', { name: 'Select a line to sync it' })).toBeDisabled();
  await page.keyboard.press('Control+z');
  await expect(rows.nth(2)).toContainText('–');
  // Paused: the selected line gets exactly the video's time, and selecting doesn't move the video.
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await at(9);
  const now = () => page.evaluate(() => (window as unknown as { fakePlayer: { at: number } }).fakePlayer.at);
  await page.keyboard.press('ArrowRight');
  await expect.poll(now).toBe(11);
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(now).toBe(10.5);
  await at(9);
  await page.getByRole('button', { name: 'Wo wohnst du?' }).click();
  await expect(page.getByRole('button', { name: 'Selected line starts at 00:09.00' })).toBeEnabled(); // says what it will do
  await page.keyboard.press('s');
  await expect(rows.nth(2)).toContainText('00:09.00');
  // Play a line: the video starts at its exact time.
  await page.getByRole('button', { name: 'Play line 2 from its exact time' }).click();
  expect(await now()).toBe(5);
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  // The line the video is on is marked, and the selected one stays.
  await at(2.5);
  await expect(rows.nth(0)).toHaveAttribute('data-current', 'true');
  await at(9);
  await expect(rows.nth(2)).toHaveAttribute('data-current', 'true');
  await expect(rows.nth(0)).not.toHaveAttribute('data-current');
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
  // Remove one, remove all, and take both back.
  await page.getByRole('button', { name: 'Remove the time of line 2' }).click();
  await expect(rows.nth(1)).toContainText('–');
  await page.getByRole('button', { name: 'Remove all' }).click();
  await expect(rows.nth(0)).toContainText('–');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows.nth(1)).toContainText('00:05.00');
  await page.getByRole('button', { name: 'Line 1 later' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(box).toHaveValue('[00:02.10] Ich gehe heute in den Park.\n[00:05.00] Kommst du heute mit?\n[00:09.00] Wo wohnst du?');
  await page.getByLabel('Slug', { exact: true }).fill('my-own-song'); // a new slug keeps the lyrics
  await page.keyboard.press('Enter');
  const draft = await page.evaluate(() => JSON.stringify(localStorage));
  expect(draft).toContain('own:');
  expect(draft).not.toContain('Kommst du heute');
  await page.goto('/songs/my-own-song/table');
  await expect(page.getByText('Kommst').first()).toBeVisible();
  await expect(page.getByText('untimed')).toHaveCount(0);
  await page.goto('/studio/my-own-song');
  await expect(box).toHaveValue(/00:09\.00/);
  page.once('dialog', (d) => d.dismiss());
  await page.getByRole('combobox', { name: 'Source' }).selectOption('lrclib');
  await expect(box).toHaveValue(/00:09\.00/); // said no: still there
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'back to LRCLIB' }).click();
  await expect(box).toHaveValue('Ich gehe heute in den Park.');
});

test('Studio: an own copy without changes goes back to the original by itself', async ({ page }) => {
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } }));
  const box = page.getByRole('textbox', { name: 'Lyrics text' });
  const source = page.getByRole('combobox', { name: 'Source' });
  await page.goto('/studio/du-hast');
  await expect(box).toHaveValue(/gehe/);
  const before = await box.inputValue();
  await box.click();
  await box.press('Control+End');
  await box.press('Space');
  await page.waitForTimeout(600); // longer than the box waits before it saves
  await expect(source).toHaveValue('lrclib'); // a space is no change
  await box.press('Backspace');
  await box.press('x');
  await expect(source).toHaveValue('own');
  await box.press('Backspace');
  await expect(source).toHaveValue('lrclib');
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(before);
  await box.press('x');
  await expect(source).toHaveValue('own');
  // A copy as older versions made it: no changes, and no note of where it came from.
  await page.waitForTimeout(600);
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const open = indexedDB.open('lernenstein');
    open.onsuccess = () => {
      const texts = open.result.transaction('texts', 'readwrite').objectStore('texts');
      const all = texts.getAll();
      all.onsuccess = () => {
        const own = all.result.find((t) => t.source === 'own');
        const { from: _, ...old } = own;
        const put = texts.put({ ...old, lines: all.result.find((t) => t.slug === 'du-hast').lines });
        put.onsuccess = () => { open.result.close(); done(); };
      };
    };
    open.onerror = () => fail(open.error);
  }));
  await page.reload();
  await expect(source).toHaveValue('lrclib');
  await expect(box).toHaveValue(before);
  await expect(page.getByText('· not saved')).toHaveCount(0);
});

test('Studio: mistimed fetched lyrics are corrected with sync points', async ({ page }) => {
  await page.route(/youtube\.com\/iframe_api/, (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE }));
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } }));
  await page.goto('/studio/du-hast');
  await page.getByRole('button', { name: 'Time to video' }).click();
  const rows = page.getByRole('list', { name: 'Lines to time' }).getByRole('listitem');
  await expect(rows.nth(2)).toContainText('~00:07.00');
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeEnabled();
  await play.click();
  await page.evaluate(() => { (window as unknown as { fakePlayer: { at: number } }).fakePlayer.at = 11.15; });
  await expect(rows.nth(2)).toHaveAttribute('data-current', 'true');
  await page.keyboard.press('s');
  await expect(rows.nth(0)).toContainText('00:11.00');
  await expect(rows.nth(0)).toHaveAttribute('data-current', 'true'); // the marker follows the new times at once
  await expect(rows.nth(2)).not.toHaveAttribute('data-current');
  await expect(rows.nth(2)).toContainText('~00:17.00'); // the rest moves along
  await page.getByRole('button', { name: 'Remove the time of line 1' }).click();
  await expect(rows.nth(2)).toContainText('~00:07.00'); // as fetched again
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows.nth(2)).toContainText('~00:17.00');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('3 lines, all timed · from LRCLIB')).toBeVisible();
  await page.getByText('Sync points · 1').click();
  await expect(page.getByLabel('line time of point 1')).toHaveValue('1');
  await expect(page.getByLabel('video time of point 1')).toHaveValue('11');
  await page.goto('/songs/du-hast');
  await expect(page.getByRole('row', { name: '1.00s 11.00s' })).toBeVisible(); // the player uses it
});

test('Studio: the list shows an icon for each kind of problem', async ({ page }) => {
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Song', exact: true }).click();
  const entry = page.getByRole('navigation', { name: 'Library entries' }).locator('[aria-current=page]');
  await expect(entry.getByRole('img')).toHaveCount(3);
  await expect(entry.getByRole('img', { name: /^Lyrics missing: No lyrics yet/ })).toBeVisible();
  await expect(entry.getByRole('img', { name: 'Video missing: No YouTube video yet' })).toBeVisible();
  await page.getByLabel('Title', { exact: true }).fill('');
  await page.getByLabel('YouTube id or link').fill('https://youtu.be/abcdefghi_-');
  await expect(entry.getByRole('img', { name: 'Title missing: Title is empty' })).toBeVisible();
  await expect(entry.getByRole('img', { name: /^Video/ })).toHaveCount(0); // solved
  await expect(page.getByText('Title is empty (fix this before saving)')).toBeVisible();
  // What is only in this browser: the entry, its lyrics and its sync points.
  await expect(entry.getByRole('img', { name: /^Not saved to the project/ })).toBeVisible();
  await page.getByRole('textbox', { name: 'Lyrics text' }).fill('Ich gehe heute in den Park.');
  await expect(entry.getByRole('img', { name: /^Lyrics missing/ })).toHaveCount(0);
  await expect(entry.getByRole('img', { name: /^Lyrics not saved to the project folder/ })).toHaveCount(0); // written by itself
  await page.route('**/api/own-lyrics', (route) => route.fulfill({ status: 400, json: { error: 'disk full' } }));
  await page.getByRole('textbox', { name: 'Lyrics text' }).fill('Kommst du mit?');
  await expect(entry.getByRole('img', { name: /^Lyrics not saved to the project folder/ })).toBeVisible();
});

test('Studio: sync points set in the app are saved with the song, and then nothing is left to save', async ({ page }) => {
  await page.route('**/api/library', (route) => route.fulfill({ json: { path: 'data/library.json' } })); // never the real file
  await page.addInitScript(() => {
    if (!localStorage.getItem('lernenstein-settings')) localStorage.setItem('lernenstein-settings', JSON.stringify({ state: { syncs: { 'du-hast': [{ line: 1, video: 3 }] } }, version: 4 }));
  });
  await page.goto('/studio');
  const icon = page.locator('a[href="/studio/du-hast"]').getByRole('img', { name: /^Not saved to the project/ });
  await expect(icon).toBeVisible();
  await expect(page.getByRole('list', { name: 'What the icons mean' })).toContainText('Not saved to the project');
  const sent = page.waitForRequest('**/api/library');
  await page.getByRole('button', { name: 'Save to project' }).click();
  const { library } = (await sent).postDataJSON() as { library: { songs: { slug: string; sync?: unknown }[] } };
  expect(library.songs.find((s) => s.slug === 'du-hast')?.sync).toEqual([{ line: 1, video: 3 }]);
  await expect(icon).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save to project' })).toBeDisabled();
});

test('Studio: genre and level are chosen from a list', async ({ page }) => {
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } }));
  await page.goto('/studio/du-hast');
  await expect(page.getByText('· not saved')).toHaveCount(0); // the tidied genres are no edit
  await expect(page.getByLabel('Genre')).toHaveValue('Metal');
  await page.getByLabel('Genre').selectOption('Rock');
  await page.getByLabel('Level').selectOption('B1 · Beginner / Intermediate');
  await page.reload();
  await expect(page.getByLabel('Genre')).toHaveValue('Rock');
  await expect(page.getByLabel('Level')).toHaveValue('Beginner / Intermediate');
});

test('Studio: the address names the open entry', async ({ page }) => {
  await page.route('https://lrclib.net/**', (route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } }));
  const slug = page.getByLabel('Slug', { exact: true });
  const entries = page.getByRole('navigation', { name: 'Library entries' });
  await page.goto('/studio');
  await expect(page.getByRole('heading', { name: 'Choose a song to edit' })).toBeVisible();
  await expect(slug).toHaveCount(0); // nothing is opened by itself
  await entries.locator('a[href="/studio/du-hast"]').click();
  await expect(page).toHaveURL(/\/studio\/du-hast$/);
  await entries.locator('a[href="/studio/komet"]').click();
  await expect(slug).toHaveValue('komet');
  await page.reload();
  await expect(slug).toHaveValue('komet');
  await page.goBack();
  await expect(slug).toHaveValue('du-hast');
  await page.goForward();
  await expect(slug).toHaveValue('komet');
  // A rename goes along, and doesn't fill the history or lose the cursor.
  await slug.fill('');
  await expect(slug).toBeFocused(); // still in the editor
  await slug.press('Enter');
  await expect(page.getByRole('alert')).toContainText('at least one letter');
  await slug.fill('du-hast'); // another entry's
  await slug.press('Enter');
  await expect(page.getByRole('alert')).toContainText('already used');
  await expect(page).toHaveURL(/\/studio\/komet$/);
  await slug.fill('');
  await slug.pressSequentially('Demo #Song');
  await slug.press('Enter');
  await expect(slug).toBeFocused();
  await expect(page).toHaveURL(/\/studio\/demo-song$/);
  await page.reload();
  await expect(slug).toHaveValue('demo-song');
  await page.goBack();
  await expect(slug).toHaveValue('du-hast');
  await page.getByRole('button', { name: 'Song', exact: true }).click();
  await expect(page).toHaveURL(/\/studio\/new-song/);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByRole('heading', { name: 'Choose a song to edit' })).toBeVisible();
  await page.goto('/studio/no-such-song');
  await expect(page.getByText('There is no entry “no-such-song”')).toBeVisible();
  await expect(page).toHaveURL(/no-such-song$/);
});

test('Studio: an entry saved with a bad slug opens and can be repaired', async ({ page }) => {
  const bad = { slug: 'Demo lied#eins', title: 'Demo', artist: 'Nobody', youtubeId: null, lyricsUrl: null, source: 'link', rights: 'copyrighted', level: 'Beginner', why_it_works: '' };
  await page.goto('/studio');
  await page.evaluate((e) => localStorage.setItem('lernenstein-studio-draft', JSON.stringify({ songs: [e], poems: [] })), bad);
  await page.goto('/studio/Demo%20lied%23eins');
  const slug = page.getByLabel('Slug', { exact: true });
  await expect(slug).toHaveValue('Demo lied#eins');
  await expect(page.getByRole('button', { name: 'Save to project' })).toBeDisabled();
  await slug.press('Enter');
  await expect(page).toHaveURL(/\/studio\/demo-lied-eins$/);
  await expect(slug).toHaveValue('demo-lied-eins');
  await expect(page.getByRole('button', { name: 'Save to project' })).toBeEnabled();
});

test('published site: a song whose lyrics are only in the Studio has its video, and copyright can be reported', async ({ page }) => {
  await page.route('**/data/library.json*', async (route) => { // Du Hast as if its lyrics were typed in
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace(/(du-hast[\s\S]*?source\W+)lrclib/, '$1own') });
  });
  await page.goto(`${PUBLISHED}/songs/du-hast`);
  await expect(page.getByText(/lyrics of this song can't be shown here yet/)).toBeVisible();
  await expect(page.getByText(/uploaded by the artist or the licence holder/)).toBeVisible();
  const report = page.getByRole('link', { name: 'Report a copyright violation' });
  const url = new URL((await report.getAttribute('href'))!);
  expect(url.origin + url.pathname).toBe('https://github.com/mfouad/lernenstein/issues/new');
  expect(url.searchParams.get('body')).toContain('/songs/du-hast');
});

test('Studio: own lyrics are published on LRCLIB after a confirmation, and then used from there', async ({ page }) => {
  await page.route(/youtube\.com\/iframe_api/, (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE }));
  let published = false;
  await page.route('https://lrclib.net/**', (route) => { // never the real one
    const url = route.request().url();
    if (url.endsWith('/api/get/77')) return route.fulfill({ json: { syncedLyrics: '[00:02.00] Ich gehe heute.', plainLyrics: 'Ich gehe heute.' } });
    if (url.includes('/api/get?')) return route.fulfill({ status: 404, json: {} });
    return route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } });
  });
  await page.route('**/api/lrclib', (route) => { published = true; return route.fulfill({ json: { id: 77 } }); });
  await page.goto('/studio/du-hast');
  const box = page.getByRole('textbox', { name: 'Lyrics text' });
  await expect(box).toHaveValue(/gehe/);
  await expect(page.getByText('Publish on LRCLIB')).toHaveCount(0); // only for own lyrics
  await box.fill('Ich gehe heute.');
  await page.getByText('Publish on LRCLIB').click();
  await expect(page.getByLabel('Length')).toHaveValue('1:40'); // from YouTube, without playing
  await expect(page.locator('iframe')).toHaveCount(0); // the player was only needed for that
  await page.getByRole('button', { name: 'Time to video' }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.evaluate(() => { (window as unknown as { fakePlayer: { at: number } }).fakePlayer.at = 2.15; });
  await page.keyboard.press('s');
  const button = page.getByRole('button', { name: 'Publish', exact: true });
  let asked = '';
  page.once('dialog', (d) => { asked = d.message(); return d.dismiss(); });
  await button.click();
  await expect.poll(() => asked).toContain('Only publish lyrics you are allowed to publish');
  await expect(button).toBeEnabled();
  expect(published).toBe(false); // said no
  page.once('dialog', (d) => d.accept());
  const request = page.waitForRequest('**/api/lrclib');
  await button.click();
  expect((await request).postDataJSON()).toEqual({ trackName: 'Du Hast', artistName: 'Rammstein', albumName: 'Du Hast', duration: 100, plainLyrics: 'Ich gehe heute.', syncedLyrics: '[00:02.00] Ich gehe heute.' });
  await expect(page.getByLabel('Lyrics URL', { exact: true })).toHaveValue('https://lrclib.net/api/get/77');
  await expect(page.getByRole('combobox', { name: 'Source' })).toHaveValue('lrclib');
  await expect(box).toHaveValue('[00:02.00] Ich gehe heute.');
});

test('Studio: own lyrics are written to the project folder, and read from there in another browser', async ({ page, browser }) => {
  const files: Record<string, { id: string; title: string; text: string }> = {};
  const lrclib = (route: Route) => route.fulfill({ json: { syncedLyrics: INVENTED_LRC, plainLyrics: null } });
  await page.route('https://lrclib.net/**', lrclib);
  await page.route('**/api/own-lyrics', (route) => { const f = route.request().postDataJSON(); files[f.id] = f; return route.fulfill({ json: {} }); });
  await page.goto('/studio/du-hast');
  await page.getByRole('textbox', { name: 'Lyrics text' }).fill('[00:02.00] Ich gehe heute.');
  await expect.poll(() => Object.values(files)[0]).toMatchObject({ title: 'Du Hast', text: '[00:02.00] Ich gehe heute.', from: { source: 'lrclib' } });
  const id = Object.keys(files)[0];

  const other = await browser.newContext();
  const fresh = await other.newPage();
  await fresh.route('https://lrclib.net/**', lrclib);
  await fresh.route('**/api/own-lyrics*', (route) => route.fulfill({ json: files[new URL(route.request().url()).searchParams.get('id') ?? ''] ?? null }));
  await fresh.route('**/data/library.json*', async (route) => { // saved with the link to these lyrics
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace(/https:\/\/lrclib\.net\/api\/get\/\d+/g, `own:${id}`).replace(/(\\?")lrclib\1/g, '$1own$1') });
  });
  await fresh.goto('/studio/du-hast');
  await expect(fresh.getByRole('textbox', { name: 'Lyrics text' })).toHaveValue('[00:02.00] Ich gehe heute.');
  await other.close();
});

test('line translation: in both views, with its own switch', async ({ page }) => {
  await page.goto('/songs/die-gedanken-sind-frei');
  const lines = page.getByTestId('line-translation');
  await expect(lines).toHaveText('Thoughts are free,');
  const toggle = page.getByRole('switch', { name: 'Line translation' });
  await toggle.click();
  await expect(lines).toHaveCount(0);
  await expect(page.getByText('thoughts', { exact: true }).first()).toBeVisible(); // the words keep their meanings
  await page.getByRole('radio', { name: 'Full lyrics' }).click();
  await expect(lines).toHaveCount(0);
  await toggle.click();
  await expect(lines).toHaveCount(33);
  // Beside the line on a wide screen, below it on a phone.
  const words = page.getByText('Gedanken', { exact: true }).first();
  const place = async () => { const [w, l] = [(await words.boundingBox())!, (await lines.first().boundingBox())!]; return l.x > w.x + w.width ? 'beside' : l.y > w.y + w.height ? 'below' : 'over'; };
  expect(await place()).toBe('beside');
});
