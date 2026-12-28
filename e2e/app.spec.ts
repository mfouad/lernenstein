import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Invented lyrics only (see CLAUDE.md): LRCLIB is mocked with this text.
const INVENTED_LRC = '[00:01.00]Ich gehe heute in den Park.\n[00:04.00]Kommst du heute mit?\n[00:07.00]Wo wohnst du?';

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
      localStorage.setItem('lernenstein-settings', JSON.stringify({ state: { slug: '99-luftballons' }, version: 0 }));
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
  await page.keyboard.type('wo wohnst du');
  await expect(page.getByText('Not counted: 1 with help, 1 shown')).toBeVisible();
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
  await page.getByLabel('Lyrics URL').fill('https://lrclib.net/api/get/123');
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
  await page.getByLabel('Slug').fill('du-hast');
  await expect(page.getByText(/belongs to a built-in song/)).toBeVisible();
  await page.reload();
  await page.getByLabel('Slug').fill('im-park');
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
  await page.getByLabel('Lyrics URL').fill('https://lrclib.net/api/get/123');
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
  await page.getByLabel('Slug').fill('im-park');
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
