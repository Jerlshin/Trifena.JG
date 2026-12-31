import { expect, type Page, test } from '@playwright/test';
import { zone } from '../life';
import { enter, onboard, quiet, wire } from './house';

test.use({ timezoneId: zone, locale: 'en-GB' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pane = (page: Page) => page.getByRole('region', { name: 'Task details' });
const notes = (page: Page) => pane(page).getByLabel(/^Notes/);
const save = (page: Page) => pane(page).getByRole('button', { name: 'Save task' }).click();

test('words written without a connection never replace those of someone else unasked', async ({
  browser,
}) => {
  const me = 'clash';
  const [phone, desk] = await Promise.all([browser.newContext(), browser.newContext()]);
  const [page, other] = await Promise.all([phone.newPage(), desk.newPage()]);
  await Promise.all([wire(page), wire(other)]);
  await enter(page, me);
  await onboard(page);
  await enter(other, me);
  for (const p of [page, other]) {
    await p.goto('/p/tasks');
    await quiet(p, 1500);
  }
  await page.getByLabel('New task', { exact: true }).fill('Book the ferry today');
  await button(page, 'Add task').click();
  await expect(button(other, 'Book the ferry')).toBeVisible();

  await phone.setOffline(true);
  await button(page, 'Book the ferry').click();
  await notes(page).fill('No bikes');
  await pane(page).getByLabel('Title', { exact: true }).fill('Book the night ferry');
  await save(page);
  await button(other, 'Book the ferry').click();
  await notes(other).fill('Three bikes');
  await save(other);
  await expect(pane(other)).toHaveCount(0);
  await other.waitForTimeout(1500);
  await phone.setOffline(false);

  // What only one of them changed is kept, and about the rest the person who was away decides.
  const notice = page.getByText('Someone else changed “Book the night ferry”', { exact: false });
  await expect(notice).toBeVisible({ timeout: 30_000 });
  await expect(button(other, 'Book the night ferry')).toBeVisible({ timeout: 15_000 });
  await button(other, 'Book the night ferry').click();
  await expect(notes(other)).toHaveValue('Three bikes');
  await button(page, 'Use mine').click();
  await expect(notice).toHaveCount(0);
  await expect(notes(other)).toHaveValue('No bikes', { timeout: 15_000 });
  await Promise.all([phone.close(), desk.close()]);
});
