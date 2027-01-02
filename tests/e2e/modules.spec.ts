import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { company, life, offlineRates, onboard, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB' });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const documents = (page: Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, never][],
  );
async function become(page: Page, id: string) {
  await page.addInitScript((uid) => {
    localStorage.setItem(
      'trifena.sandbox.auth.v1',
      JSON.stringify({
        uid,
        email: null,
        displayName: uid,
        photoUrl: null,
        provider: 'local-sandbox',
      }),
    );
  }, id);
}

test('money: first wallet, an expense abroad, an undo and books that add up', async ({ page }) => {
  await offlineRates(page);
  await settle(page, []);
  await page.goto('/p/money');
  await page.getByLabel('Wallet name').fill('Everyday');
  await page.getByLabel('Balance today').fill('1.000,00');
  await expect(page.getByText('Starts at €1,000.00')).toBeVisible();
  await button(page, 'Add wallet').click();
  await expect(page.getByText('€1,000.00').first()).toBeVisible();
  await button(page, 'New entry').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Amount', { exact: true }).fill('100000');
  await sheet.getByLabel('Currency').selectOption('IDR');
  await sheet.getByLabel('What for').fill('Nasi goreng');
  await sheet.getByRole('button', { name: 'Eating out' }).click();
  await sheet.getByRole('button', { name: /^(Post|Save|Add)/ }).click();
  await expect(sheet).toHaveCount(0);
  // 100,000 IDR at 19,694.42 per euro is 5.08.
  await expect(page.getByText('€994.92').first()).toBeVisible();
  await button(page, 'Activity').click();
  await page.getByRole('button', { name: /Nasi goreng/ }).click();
  // The toast after saving offers Undo as well, so this one is asked for by its place.
  await sheet.getByRole('button', { name: 'Undo entry' }).click();
  await button(page, 'Wallets').click();
  await expect(page.getByText('€1,000.00').first()).toBeVisible();
  await button(page, 'Check now').click();
  await expect(page.getByText(/add up|match/i).first()).toBeVisible();
  const kept = (await documents(page)).filter(([k]) => k.startsWith(`users/${uid}/transactions/`));
  expect(kept).toHaveLength(3);
});
test('money: a circle sees who owes whom and settles in as few payments as possible', async ({
  page,
}) => {
  await offlineRates(page);
  await settle(page, company());
  await page.goto('/p/money');
  await button(page, /Switch space/).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Garden/ })
    .click();
  await button(page, 'Splits').click();
  await expect(page.getByRole('heading', { name: 'To settle up' })).toBeVisible();
  // 47.50 and 61.00 split three ways: Cleo owes 36.16, and it takes two payments.
  await expect(button(page, /Mark paid/)).toHaveCount(2);
  await button(page, /Mark paid/)
    .first()
    .click();
  await expect(button(page, /Mark paid/)).toHaveCount(1);
  await button(page, /Mark paid/).click();
  await expect(button(page, /Mark paid/)).toHaveCount(0);
});
test('scripture, goals and journal work together without a connection', async ({
  page,
  context,
}) => {
  await settle(page, []);
  for (const path of ['p/journal', 'p/goals', 'p/scripture']) {
    await page.goto(`/${path}`);
    await expect(page.locator('h1')).toBeVisible();
  }
  await context.setOffline(true);
  await button(page, 'Keep a verse').first().click();
  await page.getByLabel('Type a reference').fill('sir 2:1-6');
  await button(page, 'Keep Sirach 2:1–6').click();
  await page.getByLabel('Reflection').fill('Held **steady**.');
  await expect(page.getByText('Draft saved on this device')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.goto('/p/journal');
  await page.getByRole('group', { name: 'Mood' }).getByRole('button', { name: 'Good' }).click();
  await page.getByLabel('One line about the day').fill('Rain on the roof');
  // Closing the page straight away is what phones do. The words must be there next time.
  await page.goto('about:blank');
  await page.goto('/p/journal');
  await expect(page.getByLabel('One line about the day')).toHaveValue('Rain on the roof');
  await expect(
    page.getByRole('group', { name: 'Mood' }).getByRole('button', { name: 'Good' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /mood good/ })).toBeVisible();
  await page.goto('/p/goals');
  await page
    .getByRole('main')
    .getByRole('button', { name: /^(Set your first|New) goal$/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('textbox', { name: 'Goal' }).fill('Plant a garden');
  await sheet.getByRole('button', { name: 'Milestones' }).click();
  await sheet.getByRole('button', { name: 'Set this goal' }).click();
  await page.getByRole('textbox', { name: /New milestone/ }).fill('Buy soil');
  await page.keyboard.press('Enter');
  const step = page.getByRole('checkbox', { name: 'Buy soil' });
  await step.click();
  await expect(step).toBeChecked();
  await expect(page.getByText('1 of 1 milestones')).toBeVisible();
  await expect(page.getByText('You made it.')).toBeVisible();
});
test('a sealed note hides its words until the morning it opens', async ({ page }) => {
  await onboard(page);
  await page.goto('/p/notes');
  await button(page, 'New note').click();
  await page.getByLabel('Note title').fill('For next year');
  await page.getByLabel('Note body').fill('Remember the quiet mornings');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByText('Seal as a time capsule').click();
  await button(page, 'In a year').click();
  await button(page, 'Seal this note').click();
  await expect(page.getByText(/Opens .* in 36[56] days/)).toBeVisible();
  await expect(page.getByText('Remember the quiet mornings')).toHaveCount(0);
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Jump to a module or action…').fill('quiet mornings');
  await expect(page.getByRole('option', { name: /For next year/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.clock.install({ time: Date.now() + 367 * 86_400_000 });
  await page.reload();
  await button(page, 'Open the letter').click();
  await expect(page.getByText('Remember the quiet mornings')).toBeVisible();
  await button(page, 'Return it to my notes').click();
  await expect(page.getByLabel('Note body')).toHaveValue('Remember the quiet mornings');
});
test('two people answer one question, and neither reads first', async ({ page, context }) => {
  await settle(page, company());
  await page.goto('/p/journal');
  await button(page, /Switch space/).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Garden/ })
    .click();
  await page.getByLabel('Your answer').fill('The kettle song');
  await button(page, 'Answer').click();
  await expect(page.getByText('The kettle song')).toBeVisible();
  const other = await context.newPage();
  await become(other, 'Bea');
  await other.goto('/');
  await button(other, /Choose modules/).click();
  await button(other, /Quiet|Reflect|Journal|Calm/i)
    .first()
    .click();
  await button(other, /Review & launch/).click();
  await button(other, /Open my dashboard/).click();
  await expect(other.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  await other.goto('/plugins');
  const journal = other.getByRole('switch', { name: /Journal/ });
  if ((await journal.getAttribute('aria-checked')) === 'false') await journal.click();
  await other.goto('/p/journal');
  await button(other, /Switch space/).click();
  await other
    .getByRole('dialog')
    .getByRole('button', { name: /Garden/ })
    .click();
  await expect(other.getByText('You already answered. Write yours to read it.')).toBeVisible();
  await expect(other.getByText('The kettle song')).toHaveCount(0);
  await other.getByLabel('Your answer').fill('Our cat');
  await button(other, 'Answer').click();
  await expect(other.getByText('The kettle song')).toBeVisible();
  await expect(page.getByText('Our cat')).toBeVisible();
});
test('an encrypted backup restores into an empty account, and Trash gives things back', async ({
  page,
}) => {
  await offlineRates(page);
  await settle(page, life());
  await page.goto('/settings');
  await page.getByRole('tab', { name: /Backup/ }).click();
  await button(page, 'Export with a passphrase').click();
  await page.getByLabel('Passphrase', { exact: true }).fill('four quiet river stones');
  await page.getByLabel('Type it again').fill('four quiet river stones');
  const saved = page.waitForEvent('download');
  await button(page, 'Export encrypted backup').click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/\.trifena\.enc$/);
  const text = await readFile(await file.path(), 'utf8');
  expect(text).not.toContain('Market');
  const before = await documents(page);
  await page.evaluate(() => localStorage.setItem('trifena.sandbox.documents', '[]'));
  await page.reload();
  await page.getByRole('tab', { name: /Backup/ }).click();
  await page.getByLabel(/Backup file/).setInputFiles({
    name: file.suggestedFilename(),
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(text),
  });
  await page.getByLabel('Passphrase', { exact: true }).fill('not the right words');
  await button(page, 'Open backup').click();
  await expect(page.getByRole('alert')).toContainText('does not open this file');
  await page.getByLabel('Passphrase', { exact: true }).fill('four quiet river stones');
  await button(page, 'Open backup').click();
  await expect(page.getByText('This file is complete and unchanged')).toBeVisible();
  await button(page, 'Confirm Restore').click();
  await expect(page.getByText(/Restored \d+ records/)).toBeVisible({ timeout: 15_000 });
  const count = (rows: [string, unknown][], part: string) =>
    rows.filter(([k]) => k.includes(part)).length;
  const after = await documents(page);
  for (const part of ['/transactions/', '/modules/', '/habitLogs/', '/journalRollups/'])
    expect([part, count(after, part)]).toEqual([part, count(before, part)]);
  const balances = (rows: [string, unknown][]) =>
    (rows.find(([k]) => k.endsWith('ledgerBalances/current'))?.[1] as { marks: object } | undefined)
      ?.marks;
  expect(balances(after)).toEqual(balances(before));
  await page.goto('/p/notes');
  await button(page, 'Move to Trash').click();
  await expect(page.getByLabel('Note title')).toHaveCount(0);
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Trash' }).click();
  await button(page, 'Restore Things worth keeping').click();
  await expect(page.getByText('Trash is empty.')).toBeVisible();
  await page.goto('/p/notes');
  await expect(page.getByLabel('Note title')).toHaveValue('Things worth keeping');
});
