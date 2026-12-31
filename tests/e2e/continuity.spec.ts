import { expect, type Page, test } from '@playwright/test';
import { fullLife } from '../fullLife';
import { life, offlineRates, settle } from './seed';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
async function onboard(page: Page, blank = false, member = false) {
  if (!member) {
    await page.goto('/');
    await button(page, /Continue/).click();
  }
  await button(page, /Choose modules/).click();
  if (blank) await button(page, /Build From Scratch/).click();
  await button(page, /Review & launch/).click();
  await button(page, /Open my dashboard/).click();
}
test('a blank installation fetches no disabled plugin code, including service worker install', async ({
  page,
  context,
}) => {
  const files: string[] = [];
  context.on('request', (req) => {
    if (req.url().includes('/assets/plugin-')) files.push(req.url());
  });
  await onboard(page, true);
  await expect(page.getByText('A quiet, open canvas')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.keyboard.press('n');
  await expect(page.getByText('No capture actions in this space.')).toBeVisible();
  expect(files).toEqual([]);
});
test('concurrent offline drafts survive reconnect without overwriting', async ({
  page,
  context,
}) => {
  await onboard(page);
  await button(page, 'Open notes').click();
  await button(page, 'New note').click();
  const second = await context.newPage();
  await second.goto('/p/notes');
  const a = page.getByLabel('Note body'),
    b = second.getByLabel('Note body');
  await expect(b).toBeVisible();
  await context.setOffline(true);
  await a.fill('One draft');
  await b.fill('Another draft');
  await expect(page.getByText('Draft saved on this device')).toBeVisible();
  await expect(second.getByText('Draft saved on this device')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/Conflict copy/).first()).toBeVisible();
  const bodies = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]')
      .filter(([k]: [string]) => k.includes('modules/notes/items'))
      .map(([, n]: [string, { payload: { body: string } }]) => n.payload.body),
  );
  expect(bodies.sort()).toEqual(['Another draft', 'One draft']);
});
test('two sandbox accounts use a fragment, wait for approval, share and disconnect', async ({
  page,
  context,
}) => {
  await onboard(page);
  await button(page, 'Trifena Horizon menu').click();
  await button(page, 'Connections').click();
  await page.getByLabel('Circle name').fill('Garden');
  await button(page, 'Create circle').click();
  await button(page, 'Invite someone').click();
  await page.getByLabel('Role').selectOption('editor');
  await page.getByLabel('Tasks & Focus').selectOption('contribute');
  await button(page, 'Generate code').click();
  const link = await page.getByText(/#invite=/).innerText();
  await page.keyboard.press('Escape');
  const guest = await context.newPage();
  await guest.addInitScript(() =>
    localStorage.setItem(
      'trifena.sandbox.auth.v1',
      JSON.stringify({
        uid: 'Bea',
        email: null,
        displayName: 'Bea',
        photoUrl: null,
        provider: 'local-sandbox',
      }),
    ),
  );
  await guest.goto(link);
  await onboard(guest, false, true);
  await button(guest, 'Review invitation').click();
  await button(guest, 'Request to join').click();
  await expect(button(guest, 'Open circle')).toHaveCount(0);
  await button(page, 'Review access').click();
  await button(page, 'Approve').click();
  await button(guest, 'Open circle').click();
  await button(guest, 'Open tasks').click();
  await guest.getByLabel('New task', { exact: true }).fill('Get seeds');
  await button(guest, 'Add task').click();
  await expect(guest.getByText('Get seeds')).toBeVisible();
  await button(page, 'Disconnect').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(guest.getByText('Get seeds')).toHaveCount(0);
  await expect(button(guest, /Switch space, Mine/)).toBeVisible();
});

/** How many records of a module the server has, and how many this device keeps. */
const copies = (page: Page, module: string) =>
  page.evaluate(async (name) => {
    const path = `users/local-sandbox-owner/modules/${name}/items`;
    const server = (
      JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, unknown][]
    ).filter(([key]) => key.startsWith(`${path}/`)).length;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('trifena_rows_v1_local-sandbox-owner');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const parts = await new Promise<{ key: string; path: string; rows: string }[]>((resolve) => {
      const request = db.transaction('lists').objectStore('lists').getAll();
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    const device = parts
      .filter((p) => p.path === path && p.key !== path)
      .reduce((sum, p) => sum + JSON.parse(p.rows).length, 0);
    return { server, device };
  }, module);
const whole = (page: Page, module: string) =>
  expect
    .poll(async () => {
      const { server, device } = await copies(page, module);
      return server > 0 && device === server;
    })
    .toBe(true);
test('a short list first seen on the dashboard is kept in full', async ({ page }) => {
  await offlineRates(page);
  await settle(page, life());
  for (const module of ['habits', 'tasks', 'goals']) {
    await page.goto('/');
    await expect(page.locator('.widget').first()).toBeVisible();
    await page.waitForTimeout(600);
    await page.goto(`/p/${module}`);
    await whole(page, module);
  }
});
test('a copy that lost a part on this device heals itself', async ({ page }) => {
  await offlineRates(page);
  await settle(page, fullLife());
  await page.goto('/p/people');
  await whole(page, 'people');
  // One part is lost, as after a failed write. The header still says that the list is complete.
  await page.goto('/settings');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('trifena_rows_v1_local-sandbox-owner');
        request.onsuccess = () => {
          const table = request.result.transaction('lists', 'readwrite');
          table.objectStore('lists').delete('users/local-sandbox-owner/modules/people/items#3');
          table.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
  );
  const damaged = await copies(page, 'people');
  expect(damaged.device).toBeLessThan(damaged.server);
  await page.goto('/p/people');
  await whole(page, 'people');
});
