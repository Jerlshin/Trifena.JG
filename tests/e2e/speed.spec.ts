import { type BrowserContext, test as base, expect, type Page } from '@playwright/test';
import { summon } from './look';
import { life, offlineRates, settle, zone } from './seed';

/**
 * The sandbox answers as if the server were 350 ms away. Every number is taken inside the page, on
 * the frame that drew the result, so the test runner itself adds nothing to it.
 */
const far = 350;
const walk = '[aria-label="Check Morning walk"]';
type State = Awaited<ReturnType<BrowserContext['storageState']>>;
/** A full account whose last visit left its usual traces. Set up once, then copied to every test. */
const test = base.extend<object, { traces: State }>({
  traces: [
    async ({ browser }, use, info) => {
      const context = await browser.newContext({
        baseURL: info.project.use.baseURL,
        timezoneId: zone,
        locale: 'en-GB',
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      await offlineRates(page);
      await settle(page, life());
      await page.goto('/');
      await expect(page.locator(walk).first()).toBeVisible();
      await expect(page.locator('.skeleton')).toHaveCount(0);
      // Rows reach the device's storage a moment after they are drawn.
      await page.waitForTimeout(900);
      const state = await context.storageState({ indexedDB: true });
      await context.close();
      await use(state);
    },
    { scope: 'worker', timeout: 60_000 },
  ],
  storageState: async ({ traces }, use) => use(traces),
});
test.use({ timezoneId: zone, locale: 'en-GB' });

declare global {
  interface Window {
    /** Everything seen while the page opened. */
    opening: { ready: number; texts: string[] };
    billed: number;
    until: (act: string, done: string) => Promise<{ ms: number; placeholder: boolean }>;
  }
}
async function prepare(page: Page) {
  await page.addInitScript((walk) => {
    const trip = localStorage.getItem('test.latency');
    if (trip) Reflect.set(window, 'trifenaLatency', Number(trip));
    if (localStorage.getItem('test.stalled')) {
      // Device storage that accepts a request and then never answers it.
      IDBFactory.prototype.open = () => new EventTarget() as IDBOpenDBRequest;
      IDBFactory.prototype.deleteDatabase = () => new EventTarget() as IDBOpenDBRequest;
    }
    window.opening = { ready: 0, texts: [] };
    const look = () => {
      const text = document.body?.textContent ?? '';
      for (const words of ['Opening your space', 'Something went wrong', 'Preparing Trifena'])
        if (text.includes(words) && !window.opening.texts.includes(words))
          window.opening.texts.push(words);
      if (!window.opening.ready && document.querySelector(`.tiles ${walk}:not(:disabled)`))
        window.opening.ready = performance.now();
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    // The sandbox copies every record it hands out, so copies are what Firestore would bill.
    const copy = window.structuredClone;
    window.billed = 0;
    window.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
      window.billed += Array.isArray(value) ? Math.max(1, value.length) : 1;
      return copy(value, options);
    }) as typeof window.structuredClone;
    window.until = (act, done) =>
      new Promise((resolve) => {
        const holds = new Function(`return ${done}`) as () => boolean;
        const from = performance.now();
        let placeholder = false;
        const target = document.querySelector<HTMLElement>(act);
        if (!target) throw Error(`Nothing to press at ${act}`);
        target.click();
        const poll = () => {
          placeholder ||= !!document.querySelector('.skeleton');
          const ms = performance.now() - from;
          if (holds() || ms > 5000) resolve({ ms: Math.round(ms), placeholder });
          else requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      });
  }, walk);
}
/** Opens the app once from a nearby server, then moves the server away. */
async function returning(page: Page, trip: number | string = far) {
  await prepare(page);
  await offlineRates(page);
  await visit(page);
  await page.evaluate((ms) => localStorage.setItem('test.latency', String(ms)), trip);
}
async function visit(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForFunction(() => window.opening.ready > 0);
  return page.evaluate(() => window.opening);
}
const note = (name: string, value: unknown) => {
  test.info().annotations.push({ type: name, description: JSON.stringify(value) });
  console.log(name, JSON.stringify(value));
};

test('a returning person sees a usable dashboard within half a second', async ({ page }) => {
  await returning(page);
  const visits = [];
  for (let i = 0; i < 3; i++) visits.push(await visit(page));
  note('return visits', visits);
  for (const { ready, texts } of visits) {
    expect(ready).toBeLessThan(500);
    expect(texts).toEqual([]);
  }
});
test('a server that never answers holds nobody up', async ({ page }) => {
  await returning(page, 'Infinity');
  const { ready, texts } = await visit(page);
  note('unreachable server', ready);
  expect(ready).toBeLessThan(500);
  expect(texts).toEqual([]);
  const was = await page.locator(walk).first().getAttribute('aria-pressed');
  await page.locator(walk).first().click();
  await expect(page.locator(walk).first()).not.toHaveAttribute('aria-pressed', String(was));
  // What was ticked is on the device, not in the memory of a page that may close.
  const kept = () =>
    page.evaluate(
      () => Object.keys(localStorage).filter((k) => k.startsWith('trifena.outbox.')).length,
    );
  expect(await kept()).toBeGreaterThan(0);
  await page.evaluate(() => localStorage.setItem('test.latency', '20'));
  await visit(page);
  await expect(page.locator(walk).first()).not.toHaveAttribute('aria-pressed', String(was));
  await expect.poll(kept).toBe(0);
});
test('device storage that hangs is left behind', async ({ page }) => {
  await returning(page);
  await page.evaluate(() => localStorage.setItem('test.stalled', '1'));
  await page.goto('/');
  await expect(page.locator('.desk')).toBeVisible({ timeout: 1_500 });
  await page.waitForFunction(() => window.opening.ready > 0, undefined, { timeout: 5_000 });
  const { ready } = await page.evaluate(() => window.opening);
  note('stalled storage', ready);
  expect(ready).toBeLessThan(3_500);
  await page.locator(walk).first().click();
});
test('everyday actions answer within a frame or two', async ({ page }) => {
  await returning(page);
  await visit(page);
  const pressed = `document.querySelector('${walk}')?.getAttribute('aria-pressed')`;
  const press = async () => {
    const was = await page.locator(walk).first().getAttribute('aria-pressed');
    return page.evaluate(([act, done]) => window.until(act, done), [
      walk,
      `${pressed} !== '${was}'`,
    ] as const);
  };
  const took: Record<string, number> = {};
  took['tick a habit'] = (await press()).ms;
  // Undone before the server heard of the first one.
  took['untick it at once'] = (await press()).ms;

  await page.getByRole('button', { name: 'Scenes', exact: true }).click();
  await page.getByRole('button', { name: /Deep Work/ }).click();
  await expect(page.getByRole('button', { name: 'Deep Work', exact: true })).toBeVisible();
  const scene = async (name: string, current: string) => {
    await page.getByRole('button', { name: current, exact: true }).click();
    const choice = page.locator('.chips .action', { hasText: name });
    await choice.evaluate((e) => e.setAttribute('data-test', 'scene'));
    const hasHabits = `!!document.querySelector('.tiles ${walk}')`;
    const { ms } = await page.evaluate(([act, done]) => window.until(act, done), [
      '[data-test="scene"]',
      `!document.querySelector('.veil') && ${name === 'All widgets' ? '' : '!'}${hasHabits}`,
    ] as const);
    return ms;
  };
  took['switch to all widgets'] = await scene('All widgets', 'Deep Work');
  took['switch the scene'] = await scene('Deep Work', 'Scenes');

  await page.goto('/p/tasks');
  const seeds = page.getByRole('button', { name: 'Complete Order seeds for the balcony' });
  await expect(seeds).toBeVisible();
  await expect(page.locator('.skeleton')).toHaveCount(0);
  await seeds.evaluate((e) => e.setAttribute('data-test', 'seeds'));
  took['complete a task'] = (
    await page.evaluate(() =>
      window.until(
        '[data-test="seeds"]',
        `(() => {
          const now = document.querySelector('[aria-label="Complete Order seeds for the balcony"]');
          return !now || now.getAttribute('aria-pressed') === 'true';
        })()`,
      ),
    )
  ).ms;
  await page.keyboard.press('n');
  await page.getByLabel('Universal quick capture').fill('Water the fig tree today');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.evaluate((e) => e.setAttribute('data-test', 'save'));
  took['capture a thought'] = (
    await page.evaluate(() =>
      window.until(
        '[data-test="save"]',
        `!document.querySelector('.veil') &&
          [...document.querySelectorAll('main *')].some((e) => /Water the fig tree/.test(e.textContent))`,
      ),
    )
  ).ms;
  note('milliseconds to answer', took);
  for (const [name, ms] of Object.entries(took)) expect([name, ms < 100]).toEqual([name, true]);

  // Fast is only worth something when it is also true: a second look asks the server.
  await page.waitForTimeout(far * 3);
  const stored = await page.evaluate(() => localStorage.getItem('trifena.sandbox.documents') ?? '');
  expect(stored).toContain('Water the fig tree');
  await expect(page.getByRole('status', { name: 'Synced' })).toBeVisible();
});
test('a tick survives closing the page in the same breath', async ({ page }) => {
  await returning(page);
  await visit(page);
  const was = await page.locator(walk).first().getAttribute('aria-pressed');
  await page.evaluate((walk) => {
    document.querySelector<HTMLElement>(walk)?.click();
    location.reload();
  }, walk);
  await expect(page.locator(walk).first()).not.toHaveAttribute('aria-pressed', String(was));
  // Not only on screen: the server has it once the next visit has settled.
  await page.waitForTimeout(far * 3);
  await page.evaluate(() => {
    localStorage.removeItem('test.latency');
    indexedDB.deleteDatabase('trifena_rows_v1_local-sandbox-owner');
  });
  await page.reload();
  await expect(page.locator(walk).first()).not.toHaveAttribute('aria-pressed', String(was));
});
test('open modules come back at once, without a placeholder or a second read', async ({ page }) => {
  await returning(page);
  await visit(page);
  const places = [
    ['Tasks', /./],
    ['Notes', /./],
    ['Habits', /./],
    ['Money', /./],
    ['Home', /Welcome back/],
  ] as const;
  const go = async (name: string, heading: RegExp) => {
    const link = `.dock [aria-label="${name}"]`;
    return page.evaluate(([act, done]) => window.until(act, done), [
      link,
      `document.querySelector('${link}').getAttribute('aria-current') === 'page' &&
          ${heading}.test(document.querySelector('main h1')?.textContent ?? '') &&
          !document.querySelector('.skeleton')`,
    ] as const);
  };
  for (const [name, heading] of places) {
    await go(name, heading);
    await page.waitForTimeout(far * 2);
    // Net worth is noted once for each month that ended, when the page is idle. That is not a return.
    if (name === 'Money')
      await page.waitForFunction(() =>
        Object.keys(localStorage).some((key) => key.startsWith('trifena.money.worth.')),
      );
  }
  const before = await page.evaluate(() => window.billed);
  const took: Record<string, number> = {};
  for (const [name, heading] of places) {
    const { ms, placeholder } = await go(name, heading);
    took[name] = ms;
    expect([name, placeholder]).toEqual([name, false]);
    await page.waitForTimeout(200);
  }
  note('milliseconds to switch', took);
  for (const [name, ms] of Object.entries(took)) expect([name, ms < 100]).toEqual([name, true]);
  expect(await page.evaluate(() => window.billed)).toBe(before);
});

test.describe('code that is no longer there', () => {
  // The worker would answer from what it kept. These are about the network.
  test.use({ serviceWorkers: 'block' });
  const chunk = /assets\/plugin-money-Money-/;
  test('one missing part mends itself without a word', async ({ page }) => {
    await returning(page);
    let gone = true;
    let loads = 0;
    page.on('request', (request) => {
      // The reload brings the page of the current release, whose parts all exist.
      if (request.isNavigationRequest() && ++loads > 1) gone = false;
    });
    await page.route(chunk, (route) =>
      gone ? route.fulfill({ status: 404, body: 'Not found' }) : route.continue(),
    );
    await page.goto('/p/money');
    await expect(page.getByRole('button', { name: 'New entry' })).toBeVisible();
    expect(loads).toBe(2);
    expect((await page.evaluate(() => window.opening)).texts).not.toContain('Something went wrong');
  });
  test('a part that stays missing gets a humane page and never a reload loop', async ({ page }) => {
    await returning(page);
    let loads = 0;
    page.on('request', (request) => {
      if (request.isNavigationRequest()) loads++;
    });
    // What the live host used to send: the page itself, under the name of a script.
    await page.route(chunk, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' }),
    );
    await page.goto('/p/money');
    const notice = page.getByRole('alert').filter({ hasText: /Couldn’t open/ });
    await expect(notice).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(loads).toBe(2);
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
    await expect(notice.getByRole('button', { name: 'Reload Trifena' })).toBeVisible();
    await expect(notice.getByRole('button', { name: /Clear local cache/ })).toBeVisible();
    await notice.getByText('Technical details').click();
    await expect(notice.locator('pre')).toContainText('module');
    // The rest of the place still works.
    await summon(page);
    await page.getByRole('button', { name: 'Tasks', exact: true }).first().click();
    await expect(
      page.getByRole('button', { name: 'Complete Order seeds for the balcony' }),
    ).toBeVisible();
    // Once the part is back, one press is enough and nothing was lost.
    await page.unroute(chunk);
    await summon(page);
    await page.getByRole('button', { name: 'Money', exact: true }).first().click();
    if (await notice.isVisible())
      await notice.getByRole('button', { name: /Clear local cache/ }).click();
    await expect(page.getByRole('button', { name: 'New entry' })).toBeVisible();
  });
});
test('opens offline with everything it knew', async ({ page, context }) => {
  await returning(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await visit(page);
  await context.setOffline(true);
  const { ready, texts } = await visit(page);
  note('offline visit', ready);
  expect(ready).toBeLessThan(1_000);
  expect(texts).toEqual([]);
  await expect(page.getByRole('status', { name: 'Offline' })).toBeVisible();
});
