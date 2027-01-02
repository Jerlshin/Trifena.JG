import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { test as base, expect, type Page } from '@playwright/test';
import { createServerApp } from '../../server/app';
import { onboard } from './seed';

/**
 * What a release does to people who are in the middle of something. The built app is served twice,
 * the second time with every file under a new name and none of the old ones left. That is harsher than
 * the live host, which keeps the files of earlier releases for weeks.
 */
type Host = { address: string; release: (n: 1 | 2) => void; asked: string[] };
const dist = path.resolve('dist/client');
const test = base.extend<{ host: Host }, { second: string }>({
  second: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the names a fixture asks for.
    async ({}, use) => {
      const copy = await mkdtemp(path.join(tmpdir(), 'trifena-release-'));
      await mkdir(`${copy}/assets`);
      await symlink(`${dist}/art`, `${copy}/art`);
      for (const part of ['fonts', 'icons', 'favicon.svg', 'manifest.webmanifest'])
        await cp(`${dist}/${part}`, `${copy}/${part}`, { recursive: true });
      const names = new Map<string, string>();
      for (const name of await readdir(`${dist}/assets`))
        names.set(name, name.replace(/-([\w-]{7})([\w-])\.(js|css)$/, '-$2$1.$3'));
      const rename = (text: string) =>
        text.replace(/[\w.-]+-[\w-]{8}\.(?:js|css)/g, (name) => names.get(name) ?? name);
      for (const [name, next] of names)
        await writeFile(
          `${copy}/assets/${next}`,
          rename(await readFile(`${dist}/assets/${name}`, 'utf8')),
        );
      const html = rename(await readFile(`${dist}/index.html`, 'utf8'));
      await writeFile(
        `${copy}/index.html`,
        html.replace('</head>', '<meta name="release" content="2" /></head>'),
      );
      const worker = rename(await readFile(`${dist}/sw.js`, 'utf8'));
      // A new page under the same address is told apart by its revision.
      await writeFile(
        `${copy}/sw.js`,
        worker.replace(/("revision":")(\w+)(","url":"index\.html")/, '$1$22$3'),
      );
      await use(copy);
      await rm(copy, { recursive: true });
    },
    { scope: 'worker' },
  ],
  host: async ({ second }, use) => {
    const env = { TRIFENA_FORCE_LOCAL_SANDBOX: 'true' };
    const releases = {
      1: createServerApp({ clientDistDir: dist, env }),
      2: createServerApp({ clientDistDir: second, env }),
    };
    let current: 1 | 2 = 1;
    const asked: string[] = [];
    const server = serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: (request) => {
        asked.push(new URL(request.url).pathname);
        return releases[current].fetch(request);
      },
    });
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    await use({
      address: `http://127.0.0.1:${port}`,
      release(n) {
        current = n;
        asked.length = 0;
      },
      asked,
    });
    server.close();
  },
  baseURL: async ({ host }, use) => use(host.address),
});

/** Every word that was on the screen for even a single frame, also across reloads. */
async function listen(page: Page) {
  const alarms: string[] = [];
  await page.exposeFunction('alarm', (words: string) => void alarms.push(words));
  await page.addInitScript(() => {
    const look = () => {
      // The page carries a hidden note for the case that the app never starts. Only what shows counts.
      const shown = [...document.querySelectorAll<HTMLElement>('#root > :not(.never)')]
        .map((e) => e.textContent)
        .join(' ');
      const found = /Something went wrong|Couldn’t open|longer than usual/.exec(shown);
      if (found) void (window as unknown as { alarm: (w: string) => void }).alarm(found[0]);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  return alarms;
}
const kept = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
      );
  });
/** Looks for the newer release the way a visit does, and waits until it is in charge. */
const update = (page: Page) =>
  page.evaluate(async () => {
    const taken = new Promise((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
    );
    await (await navigator.serviceWorker.ready).update();
    await taken;
  });
const second = (page: Page) => page.locator('meta[name="release"][content="2"]');

test('an open tab whose files are gone carries on in the new release', async ({ page, host }) => {
  const alarms = await listen(page);
  await onboard(page);
  await kept(page);
  // A part of the dashboard that is still on its way would rightly bring the page along.
  await expect(page.locator('.tiles .widget').first()).toBeVisible();
  await expect(page.locator('.skeleton')).toHaveCount(0);
  host.release(2);
  await update(page);
  // Someone is using this page, so it is not taken away from them.
  await expect(second(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  await page.keyboard.press('g');
  await page.keyboard.press('r');
  await expect(second(page)).toHaveCount(1);
  await expect(page).toHaveURL(/\/river$/);
  await expect(page.getByRole('heading', { level: 1, name: /River/ })).toBeVisible();
  expect(alarms).toEqual([]);
});
test('what is fetched ahead of time never takes a page away from someone', async ({
  page,
  host,
}) => {
  const alarms = await listen(page);
  await onboard(page);
  await kept(page);
  // Everything on the screen is here. A reload for one of those would be right.
  await expect(page.locator('.tiles .widget').first()).toBeVisible();
  await expect(page.locator('.skeleton')).toHaveCount(0);
  // The release comes while this page is still fetching the rooms and tips nobody has opened yet.
  host.release(2);
  await update(page);
  const old = new Set((await readdir(`${dist}/assets`)).map((name) => `/assets/${name}`));
  const gone = () => host.asked.filter((path) => old.has(path));
  await expect.poll(() => gone().length, { timeout: 15_000 }).toBeGreaterThan(0);
  // Long enough for every attempt at the missing part, and for a reload after the last of them.
  await page.waitForTimeout(4_000);
  await expect(second(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  // The first module that is missing ends it. There is no use in asking for the other fifteen.
  const modules = gone().map((path) => /plugin-([a-z]+)/.exec(path)?.[1] ?? 'shared');
  expect(new Set(modules.filter((name) => name !== 'shared')).size).toBeLessThanOrEqual(1);
  expect(alarms).toEqual([]);
});
test('a page nobody has touched moves to the new release by itself, without waiting for code', async ({
  page,
  host,
}) => {
  const alarms = await listen(page);
  await onboard(page);
  await kept(page);
  // Opened once under the worker, so the parts of this dashboard are on the device.
  await page.reload();
  await expect(page.locator('.tiles .widget').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  host.release(2);
  await page.reload();
  await expect(second(page)).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('.tiles .widget').first()).toBeVisible();
  const code = host.asked.filter((path) => path.startsWith('/assets/'));
  // The worker fetched each part once. The page that followed asked the network for none of them.
  expect(code.length).toBeGreaterThan(20);
  expect(new Set(code).size).toBe(code.length);
  expect(alarms).toEqual([]);
});
test('leaving a page while it loads never looks like a failure', async ({ page }) => {
  const alarms = await listen(page);
  await onboard(page);
  // A browser drops what a page was still loading. WebKit then says that its scripts are missing.
  for (let i = 0; i < 12; i++) {
    await page.goto(i % 2 ? '/river' : '/p/habits', { waitUntil: 'commit' });
    await page.waitForTimeout(i * 15);
  }
  await expect(page.getByRole('heading', { level: 1, name: /River/ })).toBeVisible();
  expect(alarms).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.getItem('trifena.recovered'))).toBeNull();
});
test('a page that cannot help itself is mended by the worker, once', async ({ page, host }) => {
  await page.goto('/');
  await kept(page);
  // Any page of this address is in the care of the worker. This one knows nothing about recovering.
  await page.goto('/healthz');
  const visits = () => host.asked.filter((path) => path === '/healthz').length;
  const before = visits();
  const ask = () =>
    page.evaluate(() => {
      void import('/assets/River-goneaway.js' as string).catch((e: Error) => {
        document.title = e.message;
      });
    });
  await ask();
  await expect.poll(visits).toBe(before + 1);
  await page.waitForLoadState();
  // The reload let go of the worker, so the second try meets the host as it is.
  await ask();
  await expect.poll(() => page.title()).toMatch(/module script|dynamically imported/);
  await page.waitForTimeout(500);
  expect(visits()).toBe(before + 1);
});
test('a page from before it could recover moves on with the worker', async ({ page, host }) => {
  await onboard(page);
  await kept(page);
  // Only the workers of that time had this store. It is how the next one recognises their pages.
  await page.evaluate(() => caches.open('enabled-code'));
  await page.keyboard.press('g');
  await page.keyboard.press('r');
  await expect(page).toHaveURL(/\/river$/);
  host.release(2);
  await page.evaluate(() => {
    void navigator.serviceWorker.ready.then((worker) => worker.update());
  });
  await expect(second(page)).toHaveCount(1, { timeout: 15_000 });
  await expect(page).toHaveURL(/\/river$/);
  await expect(page.getByRole('heading', { level: 1, name: /River/ })).toBeVisible();
  // Once is enough. The release after this one waits like any other.
  expect(await page.evaluate(() => caches.has('enabled-code'))).toBe(false);
});
test('the note for a page that never starts leads to a fresh one', async ({ page }) => {
  await page.goto('/');
  await kept(page);
  await page.goto('/?fresh');
  await expect(page.getByRole('link', { name: 'The rooms', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});
test('without the app the page says what to do', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
  await page.clock.install();
  await page.goto('/');
  const way = page.getByRole('link', { name: 'Load it again' });
  await expect(way).toBeHidden();
  await expect(way).toBeVisible({ timeout: 20_000 });
});
