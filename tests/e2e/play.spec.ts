import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';

/** A player in their own browser, with console errors collected. */
async function player(browser: Browser, phone = false, options: BrowserContextOptions = {}) {
  const context = await browser.newContext({ ...(phone && { viewport: { width: 375, height: 812 }, hasTouch: true }), ...options });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return { page, errors };
}

const finished = (page: Page) => page.getByRole('button', { name: 'Rematch' });

/** Makes whatever move is on offer. */
async function move(page: Page) {
  const quick = { timeout: 1000 };
  for (const name of ['Heads', 'Bat first', 'Lock in this over', 'Pick for me', 'Appeal', 'Left card', 'Start second innings']) {
    const b = page.getByRole('button', { name, exact: true });
    if (await b.isVisible()) return b.click(quick).catch(() => {});
  }
  const card = page.locator('.hand button[aria-disabled="false"]').first();
  if (await card.isVisible()) return card.click(quick).catch(() => {});
}

async function playOn(pages: Page[], done: () => Promise<boolean>) {
  const end = Date.now() + 100_000;
  while (!(await done())) {
    if (Date.now() > end) throw new Error('The match did not finish');
    await Promise.all(pages.map(move));
    await pages[0]!.waitForTimeout(40);
  }
}

test('two browsers finish a private match, with a refresh mid-over and a rematch', async ({ browser }) => {
  const [a, b] = await Promise.all([player(browser), player(browser, true)]);
  await a.page.goto('/');
  await a.page.getByLabel('Your name').fill('Asha');
  await a.page.getByRole('button', { name: 'Play a friend' }).click();
  const link = await a.page.getByLabel('Invite link').inputValue();

  await b.page.goto(link);
  await b.page.getByLabel('Your name').fill('Ben');
  await b.page.getByRole('button', { name: 'Join match' }).click();
  const pages = [a.page, b.page];
  await expect(a.page.locator('.match')).toBeVisible();
  await expect(b.page.locator('.match')).toBeVisible();

  // Part-way into the first over, refresh one side.
  const marks = b.page.locator('.current .ink');
  await playOn(pages, async () => (await marks.count()) >= 2);
  const before = await marks.allTextContents();
  await b.page.reload();
  await expect(b.page.locator('.match')).toBeVisible();
  expect((await marks.allTextContents()).slice(0, before.length)).toEqual(before);
  await expect(b.page.locator('main')).toContainText('Asha');

  await playOn(pages, async () => (await finished(a.page).isVisible()) && (await finished(b.page).isVisible()));
  await finished(a.page).click();
  await expect(b.page.getByText('Asha wants a rematch.')).toBeVisible();
  await finished(b.page).click();
  await expect(a.page.locator('.phase-toss, .phase-choice')).toBeVisible();
  expect([...a.errors, ...b.errors]).toEqual([]);
});

test('quick match pairs two players, and leaving hands over the win', async ({ browser }) => {
  const [a, b] = await Promise.all([player(browser), player(browser)]);
  for (const [p, name] of [[a, 'Asha'], [b, 'Ben']] as const) {
    await p.page.goto('/');
    await p.page.getByLabel('Your name').fill(name);
    await p.page.getByRole('button', { name: 'Quick match' }).click();
    if (p === a) await expect(a.page.getByText('Looking for an opponent')).toBeVisible();
  }
  await expect(a.page.locator('.match')).toBeVisible();
  await b.page.getByRole('button', { name: 'Leave' }).click();
  await b.page.getByRole('button', { name: 'Leave and lose' }).click();
  await expect(b.page.getByRole('button', { name: 'Quick match' })).toBeVisible();
  await expect(a.page.getByText('You win. Ben left the match')).toBeVisible();
  expect([...a.errors, ...b.errors]).toEqual([]);
});

test('a full match against the computer', async ({ browser }) => {
  const { page, errors } = await player(browser, true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Play the computer' }).click();
  await expect(page.locator('.match')).toBeVisible();
  await playOn([page], () => finished(page).isVisible());
  await expect(page.locator('.scorebook')).toHaveCount(2);
  // Nothing may push the page sideways on a phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  expect(errors).toEqual([]);
});

/** Counts the big-moment effects that have been drawn since the page last loaded. */
const watchEffects = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { effects: number };
  w.effects = 0;
  new MutationObserver((changes) => {
    for (const c of changes) for (const n of c.addedNodes) {
      if (n instanceof HTMLElement && n.matches('.effects') && getComputedStyle(n).display !== 'none') w.effects++;
    }
  }).observe(document, { childList: true, subtree: true });
});
const effects = (page: Page) => page.evaluate(() => (window as unknown as { effects: number }).effects);

test('reduced motion plays a full match without effects', async ({ browser }) => {
  const { page, errors } = await player(browser, true, { reducedMotion: 'reduce' });
  await watchEffects(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Play the computer' }).click();
  await playOn([page], () => finished(page).isVisible());
  expect(await effects(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('a refresh does not replay the last ball', async ({ browser }) => {
  const { page, errors } = await player(browser);
  await watchEffects(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Play the computer' }).click();
  await expect(page.locator('.match')).toBeVisible();
  // One move at a time, so nothing else is on its way when the effect shows.
  await expect(async () => {
    await move(page);
    await expect.poll(() => effects(page), { timeout: 1200, intervals: [50] }).toBeGreaterThan(0);
  }).toPass({ timeout: 90_000, intervals: [0] });
  await page.reload();
  await expect(page.locator('.match')).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await effects(page)).toBe(0);
  await expect(page.locator('.turn, .stamped, .dealt')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a card can be played with the number keys', async ({ browser }) => {
  const { page } = await player(browser);
  await page.goto('/');
  await page.getByRole('button', { name: 'Play the computer' }).click();
  await playOn([page], () => page.locator('.phase-ball .hand').isVisible());
  await page.keyboard.press('1');
  await expect(page.locator('.current .ink')).toHaveCount(1);
});

test('a dropped connection comes back by itself', async ({ browser }) => {
  const [a, b] = await Promise.all([player(browser), player(browser)]);
  let sockets = 0;
  let cut = async () => {};
  await b.page.routeWebSocket(/\/ws$/, (ws) => {
    sockets++;
    const server = ws.connectToServer();
    cut = async () => { await server.close(); await ws.close(); };
  });
  await a.page.goto('/');
  await a.page.getByRole('button', { name: 'Play a friend' }).click();
  await b.page.goto(await a.page.getByLabel('Invite link').inputValue());
  await b.page.getByRole('button', { name: 'Join match' }).click();
  await playOn([a.page, b.page], async () => (await b.page.locator('.hand').isVisible()));
  await cut();
  await expect.poll(() => sockets).toBe(2);
  await playOn([a.page, b.page], async () => (await b.page.locator('.current .ink').count()) >= 2);
  expect(b.errors).toEqual([]);
});

test('a match lost to a server restart is explained', async ({ browser }) => {
  const { page } = await player(browser);
  await page.goto('/');
  await page.evaluate(() => sessionStorage.setItem('pocket-cricket.seat', JSON.stringify({ token: 'old', code: 'ABC234', kind: 'bot' })));
  await page.reload();
  await expect(page.getByRole('alert')).toHaveText('That match has ended. Start a new one below.');
  await expect(page.getByRole('button', { name: 'Play a friend' })).toBeEnabled();
});

/** Asha and Ben in a private match, stopped at the toss. */
async function friends(browser: Browser, phone = false) {
  const [a, b] = await Promise.all([player(browser), player(browser, phone)]);
  await b.page.addInitScript(() => {
    // Counts scripted movement on the table since the page last loaded.
    const w = window as unknown as { arrivals: number };
    w.arrivals = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (this.closest('.table')) w.arrivals++;
      return animate.apply(this, args);
    };
  });
  await a.page.goto('/');
  await a.page.getByLabel('Your name').fill('Asha');
  await a.page.getByRole('button', { name: 'Play a friend' }).click();
  await b.page.goto(await a.page.getByLabel('Invite link').inputValue());
  await b.page.getByLabel('Your name').fill('Ben');
  await b.page.getByRole('button', { name: 'Join match' }).click();
  await expect(a.page.locator('.match')).toBeVisible();
  await expect(b.page.locator('.match')).toBeVisible();
  return { a, b };
}
const arrivals = (page: Page) => page.evaluate(() => (window as unknown as { arrivals: number }).arrivals);

/** Makes one move at a time, so the match stops exactly where it is wanted. */
async function stepTo(pages: Page[], there: (page: Page) => Promise<boolean>) {
  const end = Date.now() + 100_000;
  for (let i = 0; ; i++) {
    if ((await Promise.all(pages.map(there))).every(Boolean)) return;
    if (Date.now() > end) throw new Error('The match did not get there');
    await move(pages[i % pages.length]!);
    await pages[0]!.waitForTimeout(100);
  }
}
const canPlay = (page: Page) => page.locator('.hand button[aria-disabled="false"]');
const faceDown = (page: Page) => page.locator('.table').getByRole('img', { name: 'Face-down card' });

test("the opponent's card shows face down as soon as they play, and flips for both", async ({ browser }) => {
  const { a, b } = await friends(browser, true);
  await stepTo([a.page, b.page], async (p) => (await canPlay(p).count()) === 5);
  await expect(faceDown(b.page)).toHaveCount(0);

  await canPlay(a.page).first().click();
  // Ben does nothing. The last result has its moment, then Asha's card is there.
  await expect(faceDown(b.page)).toBeVisible({ timeout: 2500 });
  await expect(b.page.locator('.table')).toContainText('Asha has played');
  await expect(b.page.locator('.table')).toContainText('Ball 2');
  await expect(b.page.locator('.table')).toContainText('Last ball:');
  expect(await arrivals(b.page)).toBeGreaterThan(0);
  // Nothing on the table says what the card is.
  await expect(b.page.locator('.table').getByRole('img')).toHaveCount(1);
  await expect(b.page.locator('.table .card.bat, .table .card.bowl')).toHaveCount(0);

  await canPlay(b.page).first().click();
  for (const p of [a.page, b.page]) {
    await expect(faceDown(p)).toHaveCount(0);
    await expect(p.locator('.table .card.bat')).toHaveCount(1);
    await expect(p.locator('.table .card.bowl')).toHaveCount(1);
    await expect(p.locator('.verdict')).not.toHaveText('Ball 2');
  }
  expect(await a.page.locator('.verdict').textContent()).toBe(await b.page.locator('.verdict').textContent());
  expect([...a.errors, ...b.errors]).toEqual([]);
});

test('a refresh shows a waiting face-down card without playing its arrival again', async ({ browser }) => {
  const { a, b } = await friends(browser);
  await stepTo([a.page, b.page], async (p) => (await canPlay(p).count()) === 5);
  await canPlay(a.page).first().click();
  await expect(a.page.locator('.hand button')).toHaveCount(4);
  await b.page.reload();
  await expect(faceDown(b.page)).toBeVisible();
  await b.page.waitForTimeout(800);
  expect(await arrivals(b.page)).toBe(0);
});

test('locking in an over and being ready for the second innings show to the other player', async ({ browser }) => {
  const { a, b } = await friends(browser);
  const lock = (p: Page) => p.getByRole('button', { name: 'Lock in this over' });
  await stepTo([a.page, b.page], (p) => p.locator('.chooser').isVisible());
  await expect(b.page.getByText('Asha has locked in their over')).toHaveCount(0);
  await a.page.getByRole('button', { name: 'Pick for me' }).click();
  await lock(a.page).click();
  await expect(b.page.getByText('Asha has locked in their over')).toBeVisible();

  const ready = (p: Page) => p.getByRole('button', { name: 'Start second innings' });
  await stepTo([a.page, b.page], (p) => p.locator('.phase-break').isVisible());
  await ready(a.page).click();
  await expect(b.page.getByText('Asha is ready')).toBeVisible();
  await expect(ready(b.page)).toBeVisible();
});

test('How to Play lists both sets of 18 cards and fits a phone', async ({ browser }) => {
  const { page, errors } = await player(browser, true);
  await page.goto('/');
  await page.getByRole('button', { name: 'How to play' }).click();
  const help = page.getByRole('dialog', { name: 'How to play' });
  const video = help.getByLabel('How to play, a one-minute video');
  await expect(video).toBeVisible();
  // Nothing is fetched until it is played. The server must then send it in parts.
  expect(await video.evaluate((v: HTMLVideoElement) => v.networkState)).not.toBe(2);
  expect(await video.evaluate(async (v: HTMLVideoElement) => {
    const { type, status } = await fetch(v.src, { headers: { Range: 'bytes=0-1' } }).then((r) => ({ type: r.headers.get('content-type'), status: r.status }));
    return { type, status };
  })).toEqual({ type: 'video/mp4', status: 206 });
  for (const [who, kinds] of [['batter', 6], ['bowler', 7]] as const) {
    const items = help.getByRole('list', { name: `The ${who}'s 18 cards` }).getByRole('listitem');
    await expect(items).toHaveCount(kinds);
    const counts = await items.locator('.times').allTextContents();
    expect(counts.reduce((n, t) => n + Number(t.replace('×', '')), 0)).toBe(18);
  }
  await help.getByRole('button', { name: 'Third umpire' }).click();
  await expect(help.getByRole('heading', { name: 'Third umpire' })).toBeInViewport();
  // Neither the page nor the sheet may scroll sideways.
  expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] *')]
    .filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible' && !el.closest('.card, .sr-only')).length)).toBe(0);
  await help.getByRole('button', { name: 'Close' }).click();
  await expect(help).toBeHidden();
  expect(errors).toEqual([]);
});

test('the start screen fits a very small phone', async ({ browser }) => {
  const { page } = await player(browser, true, { viewport: { width: 320, height: 568 } });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play a friend' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('files are sent the way the page needs them', async ({ request }) => {
  const page = await request.get('/');
  expect(page.headers()['content-security-policy']).toContain("default-src 'self'");
  const html = await page.text();
  const invited = await request.get('/r/ABC234');
  expect(await invited.text()).toBe(html);
  expect(invited.headers()['referrer-policy']).toBe('no-referrer');
  expect((await request.get('/nothing-here')).status()).toBe(404);
  expect(await (await request.get('/healthz')).text()).toBe('ok');

  const script = await (await request.get(/src="([^"]+\.js)"/.exec(html)![1]!)).text();
  const video = /\/assets\/how-to-play-[^"'`]+\.mp4/.exec(script)![0];
  const whole = await request.get(video);
  expect(whole.status()).toBe(200);
  expect(whole.headers()['content-type']).toBe('video/mp4');
  expect(whole.headers()['cache-control']).toContain('immutable');
  const body = await whole.body();
  const part = await request.get(video, { headers: { Range: 'bytes=100-299' } });
  expect(part.status()).toBe(206);
  expect(part.headers()['content-range']).toBe(`bytes 100-299/${body.length}`);
  expect((await part.body()).equals(body.subarray(100, 300))).toBe(true);
  expect((await request.get(video, { headers: { Range: `bytes=${body.length}-` } })).status()).toBe(416);
});
