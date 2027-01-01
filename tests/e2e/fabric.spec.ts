import { expect, type Page, test } from '@playwright/test';
import { fullLife } from '../fullLife';
import { offlineRates, onboard, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB' });
const line = (page: Page) => page.getByRole('textbox', { name: /anything|capture|line/i }).first();
const notices = (page: Page) => page.locator('.notifications');

test('words that arrive in an address open the capture line and save nothing', async ({ page }) => {
  await onboard(page);
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.goto('/capture#text=Call%20the%20plumber%20tomorrow');
  await expect(line(page)).toHaveValue('Call the plumber tomorrow');
  await expect(page).toHaveURL(/\/$/);
  expect(asked.filter((url) => url.includes('plumber'))).toEqual([]);
  const stored = () =>
    page.evaluate(() => localStorage.getItem('trifena.sandbox.documents')?.includes('plumber'));
  expect(await stored()).toBeFalsy();
  await line(page).press('Enter');
  await expect(notices(page)).toContainText('Call the plumber');
  await expect.poll(stored).toBe(true);
});

test('what another app shares reaches the capture line and never the server', async ({ page }) => {
  await onboard(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const sent: string[] = [];
  page.context().on('request', (r) => {
    // Requests the worker answers itself are listed too. Only its own go out.
    if (r.serviceWorker()) sent.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`);
  });
  // The share sheet of a phone sends exactly this form.
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST'),
    page.evaluate(() => {
      const form = document.createElement('form');
      Object.assign(form, { method: 'POST', action: '/capture', enctype: 'multipart/form-data' });
      const words = {
        title: 'Lentil soup',
        text: 'For Sunday & Monday',
        url: 'https://a.example/s?q=1',
      };
      for (const [name, value] of Object.entries(words))
        form.append(Object.assign(document.createElement('input'), { name, value }));
      document.body.append(form);
      form.submit();
    }),
  ]);
  expect(answer.fromServiceWorker()).toBe(true);
  expect(answer.status()).toBe(303);
  await expect(line(page)).toHaveValue(
    /Lentil soup.*For Sunday & Monday.*https:\/\/a\.example\/s\?q=1/,
  );
  await expect(page).toHaveURL(/\/$/);
  expect(sent.filter((r) => /Lentil|Sunday|example/.test(r))).toEqual([]);
  const stored = await page.evaluate(() => localStorage.getItem('trifena.sandbox.documents'));
  expect(stored?.includes('Lentil')).toBeFalsy();
});

test('the notice names what was stored, and the keyboard takes it back', async ({ page }) => {
  await onboard(page);
  await page.goto('/capture#text=task%20Post%20the%20letter');
  await line(page).press('Enter');
  await expect(notices(page)).toContainText(/Saved to Tasks.*: Post the letter/);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(notices(page).getByText('Post the letter')).toHaveCount(0);
  await page.goto('/p/tasks');
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.locator('main').getByText('Post the letter')).toHaveCount(0);
});

test('a line can go to the second guess by keyboard alone', async ({ page }) => {
  await onboard(page);
  await page.goto('/capture#text=An%20idea%20without%20a%20day');
  const choices = page.locator('.capture-choice, [aria-pressed]').filter({ hasText: /Note|Task/ });
  await expect(choices.first()).toBeVisible();
  await line(page).press('Enter');
  await expect(notices(page)).toContainText('Saved to Notes');
});

test('an address opens its own record, in its own circle, and says when it is gone', async ({
  page,
}) => {
  await offlineRates(page);
  await settle(page, fullLife());
  await page.goto('/p/tasks/item/call');
  const title = page.getByLabel('Title', { exact: true });
  await expect(title).toHaveValue('Call the dentist');
  // The same module, but the record lives with the circle. The address says so.
  await page.goto('/p/tasks/item/tasks-001?in=garden');
  await expect(title).toHaveValue(/^Shared lamp/);
  await page.goto('/p/tasks/item/never-was');
  await expect(page.getByText('This record is no longer here', { exact: false })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(title).toHaveCount(0);
});

test('a link is there before its target has arrived, and one tap looks through every module', async ({
  page,
}) => {
  await offlineRates(page);
  const web = fullLife().map(([path, doc]) => {
    const link = (targetPlugin: string, targetId: string, label: string) => {
      const payload = Reflect.get(doc, 'payload') as object;
      return { ...doc, payload: { ...payload, links: [{ targetPlugin, targetId, label }] } };
    };
    if (path.endsWith('/notes/items/notes-001'))
      return [path, link('goals', 'goals-000', 'The goal this note serves')];
    if (path.endsWith('/tasks/items/call')) return [path, link('notes', 'notes-001', 'The note')];
    return [path, doc];
  }) as [string, unknown][];
  await settle(page, web);
  // Nothing but Notes has been opened on this device.
  await page.goto('/p/notes/item/notes-001');
  const linked = page.getByRole('region', { name: 'Connected records' });
  await expect(linked).toContainText('The goal this note serves');
  await expect(linked).not.toContainText('Call the dentist');
  await page.getByRole('button', { name: 'Look for links in other modules' }).click();
  await expect(linked).toContainText('Call the dentist');
  await expect(page.getByText(/^Looking through/)).toHaveCount(0);
});

test('a dashboard says how much it could not count, and counts it when asked', async ({ page }) => {
  await offlineRates(page);
  await settle(page, fullLife());
  await page.goto('/');
  const week = page.locator('.widget').filter({ hasText: 'Last seven days' });
  await expect(week.getByText(/not counted yet/i)).toBeHidden();
  await week.getByText('Partial totals').click();
  await expect(week.getByText(/^\d+ rooms are not counted yet/)).toBeVisible();
  await week.getByRole('button', { name: 'Count now' }).click();
  await expect(week.getByText('Tasks finished')).toBeVisible();
  await expect(week.getByText(/not counted yet/i)).toHaveCount(0);
  await expect(week.getByRole('button', { name: 'Refresh' })).toBeVisible();
});

test('a new account is told nothing is missing, because nothing is', async ({ page }) => {
  await offlineRates(page);
  await settle(page, []);
  await page.goto('/');
  // Numbers have nothing to add up yet, so Insights waits with the other quiet rooms.
  await expect(page.locator('.seed', { hasText: 'Insights' })).toBeVisible();
  await expect(page.locator('.widget', { hasText: 'Last seven days' })).toHaveCount(0);
  await expect(page.getByText(/not counted yet/i)).toHaveCount(0);
});
