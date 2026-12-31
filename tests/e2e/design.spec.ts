import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { assertLocalDate } from '@shared/dates/localDate';
import { life, offlineRates, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const instant = '2026-06-18T09:30:00.000Z';
const samples = () =>
  life(assertLocalDate('2026-06-18')).map(
    ([name, row]) =>
      [name, { ...row, createdAt: instant, updatedAt: instant }] as [string, unknown],
  );

async function inspect(page: Page, name: string) {
  await expect(page.locator('.skeleton')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    result.violations.map((v) => [v.id, v.nodes.map((n) => [n.html, n.failureSummary])]),
  ).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page).toHaveScreenshot(`${name}.png`, {
    animations: 'disabled',
    maxDiffPixelRatio: 0.0007,
  });
}
for (const [width, height] of [
  [1440, 900],
  [820, 1180],
  [390, 844],
] as const)
  for (const theme of ['light', 'dark'] as const) {
    test(`print system ${width} ${theme}`, async ({ page }) => {
      test.setTimeout(100000);
      await page.clock.setFixedTime(new Date(instant));
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await offlineRates(page);
      await page.goto('/');
      await expect(page.locator('.cover')).toBeVisible();
      const prefix = `${width}-${theme}-`;
      await inspect(page, `${prefix}cover`);
      await settle(page, samples(), theme);
      const visits = [
        ['/', '.tiles', 'home'],
        ['/p/habits', '.daily-checks', 'habits'],
        ['/p/money', '.balance', 'money'],
        // A phone begins with the list of notes, wider screens show a page beside it.
        ['/p/notes', width < 768 ? '.note-row' : '.note-title', 'notes'],
      ] as const;
      for (const [url, selector, title] of visits) {
        await page.goto(url);
        await expect(page.locator(selector).first()).toBeVisible();
        if (title === 'home')
          await expect(page.getByRole('button', { name: 'Open habits' })).toBeVisible();
        await inspect(page, prefix + title);
        const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
        if (title === 'habits') {
          await press('Graphs');
          await expect(page.locator('.rhythm-report')).toBeVisible();
          await inspect(page, `${prefix}history`);
        }
        if (title === 'notes') {
          if (width < 768) await page.locator('.note-row').first().click();
          await press('Read');
          await expect(page.locator('.writing-tools')).toHaveCount(0);
          await inspect(page, `${prefix}reading`);
        }
        if (title === 'money') {
          const overview = page.getByRole('button', { name: 'Overview', exact: true });
          expect(
            await overview.evaluate((button) => {
              const label = button.querySelector('span:not(.ink)');
              return label?.getClientRects().length;
            }),
          ).toBe(1);
          await press('Activity');
          await expect(page.getByRole('table', { name: 'Transaction activity' })).toBeVisible();
          await inspect(page, `${prefix}ledger`);
          await press('New entry');
          await expect(page.getByRole('dialog', { name: 'New entry' })).toBeVisible();
          await inspect(page, `${prefix}entry`);
        }
      }
      expect(errors).toEqual([]);
    });
  }
test('preview is reversible and never loads a plugin', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  const modules: string[] = [];
  context.on('request', (req) => {
    if (req.url().includes('/assets/plugin-')) modules.push(req.url());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Morning', exact: true }).click();
  const step = page.getByRole('button', { name: 'Walk by the river' });
  await step.click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');
  const notes = page.getByRole('button', { name: 'Notes', exact: true });
  await notes.click();
  await page.getByLabel('Scratchpad').fill('Walk again tomorrow');
  await page.getByRole('button', { name: 'Habits', exact: true }).click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Scratchpad')).toHaveCount(0);
  await notes.click();
  await expect(page.getByLabel('Scratchpad')).toHaveValue('Walk again tomorrow');
  await page.getByRole('button', { name: 'Evening' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const consent = page.getByRole('switch', { name: 'Share habit totals after you both agree' });
  await expect(consent).not.toBeChecked();
  await consent.click();
  await expect(page.getByText('Both agreed. Only your habit totals are visible.')).toBeVisible();
  await expect(page.locator('#together')).not.toContainText('Walk again tomorrow');
  await consent.click();
  await expect(page.getByText('Your habits and journal are yours alone.')).toBeVisible();
  expect(modules).toEqual([]);
});

test('scenes, keyboard handoff and return to the full day', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  // Nothing is written yet, so the room of habits is one of the seeds.
  const habits = page.locator('.seed', { hasText: 'Habits' });
  await page.goto('/');
  await page.getByRole('button', { name: /Continue/ }).click();
  await button('Choose modules').click();
  await button('Review & launch').click();
  await button('Open my dashboard').click();
  await button('Scenes').click();
  await page.getByRole('button', { name: /Deep Work/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button('Deep Work')).toBeVisible();
  await expect(habits).toHaveCount(0);
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder('Jump to a module or action…');
  await input.fill('collect flowers tomorrow');
  await page.getByRole('option', { name: /^Capture “collect/ }).click();
  await expect(page.getByLabel('Universal quick capture')).toHaveValue('collect flowers tomorrow');
  await page.keyboard.press('Escape');
  await button('Deep Work').click();
  await button('All widgets').click();
  await expect(habits).toBeVisible();
  await page.goto('/scene/focus');
  await expect(button('Deep Work')).toBeVisible();
  await button('Deep Work').click();
  await button('All widgets').click();
  await expect(habits).toBeVisible();
});
