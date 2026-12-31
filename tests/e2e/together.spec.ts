import { expect, type Page, test } from '@playwright/test';
import { onboard, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('two people editing one task keep both changes, and a real clash is never overwritten', async ({
  page,
  context,
}) => {
  await onboard(page);
  await page.goto('/p/tasks');
  await page.getByLabel('New task', { exact: true }).fill('Book the ferry');
  await button(page, 'Add task').click();
  await expect(button(page, 'Book the ferry')).toBeVisible();
  const other = await context.newPage();
  await other.goto('/p/tasks');
  await button(other, 'Inbox').click();
  const pane = { name: 'Task details' };
  const [here, there] = [page.getByRole('region', pane), other.getByRole('region', pane)];
  const title = (dialog: typeof here) => dialog.getByLabel('Title', { exact: true });
  const notes = (dialog: typeof here) => dialog.getByLabel(/^Notes/);
  const save = (dialog: typeof here) => dialog.getByRole('button', { name: 'Save task' });

  await button(page, 'Book the ferry').click();
  await button(other, 'Book the ferry').click();
  await notes(there).fill('Two bikes');
  await save(there).click();
  await expect(there).toHaveCount(0);
  await title(here).fill('Book the night ferry');
  await save(here).click();
  await expect(here).toHaveCount(0);

  await expect(button(other, 'Book the night ferry')).toBeVisible();
  await button(page, 'Book the night ferry').click();
  await expect(notes(here)).toHaveValue('Two bikes');
  await button(other, 'Book the night ferry').click();
  // Both write before either saves. A form without words of its own would simply follow the other.
  await notes(here).fill('No bikes');
  await notes(there).fill('Three bikes');
  await save(there).click();
  await expect(there).toHaveCount(0);
  await save(here).click();
  // The form stops when it has heard of the other one. When the news comes later, a notice says so.
  const stopped = here.getByText('This task changed.');
  const told = page.getByText('Someone else changed “Book the night ferry”', { exact: false });
  await expect(stopped.or(told)).toBeVisible();
  if (await stopped.isVisible()) await expect(notes(here)).toHaveValue('No bikes');
  await page.reload();
  await button(page, 'Inbox').click();
  await button(page, 'Book the night ferry').click();
  await expect(notes(here)).toHaveValue('Three bikes');
});

test('a note goes to Trash straight after typing in it', async ({ page }) => {
  await onboard(page);
  await page.goto('/p/notes');
  await button(page, 'New note').click();
  await page.getByLabel('Note title').fill('Passing thought');
  await page.getByLabel('Note body').fill('Gone in a moment');
  await button(page, 'Move to Trash').click();
  await expect(page.getByText('Moved to Trash for 30 days')).toBeVisible();
  await expect(page.getByLabel('Note body')).toHaveCount(0);
  await expect(page.getByText('Could not save.')).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(page.getByText('Passing thought').first()).toBeVisible();
});

test('one day of Body holds two quick answers, and an older day can be opened', async ({
  page,
}) => {
  await settle(page, []);
  await page.goto('/p/body');
  const movement = page.getByRole('region', { name: 'Movement', exact: true });
  // Two answers one after the other, and the second must not undo the first.
  await button(page, 'Add movement').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByLabel('Minutes').fill('30');
  await button(page, 'Save movement').click();
  await button(page, 'Strong').click();
  const kept = async () => {
    await expect(movement).toContainText('Run · 30 min');
    await expect(button(page, 'Strong')).toHaveAttribute('aria-pressed', 'true');
  };
  await kept();
  await page.reload();
  await kept();
  await page.getByLabel('Another day').fill('2026-01-15');
  await expect(movement).toContainText('Not noted');
  await expect(button(page, 'Strong')).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Add movement').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Walk', exact: true }).click();
  await page.getByLabel('Minutes').fill('45');
  await button(page, 'Save movement').click();
  await expect(movement).toContainText('Walk · 45 min');
  // The day before it stays empty: nothing slid onto another date.
  await page.getByLabel('Another day').fill('2026-01-14');
  await expect(movement).toContainText('Not noted');
});
