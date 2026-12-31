import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

async function scan(page: Page) {
  // Colours count once a page has faded in. Axe measures them halfway on a busy computer.
  await page.waitForFunction(() =>
    document.getAnimations().every(
      (a) =>
        // A page that rises with the scroll follows the finger, not the clock, and never ends.
        a.timeline !== document.timeline ||
        a.playState !== 'running' ||
        a.effect?.getTiming().iterations === Infinity,
    ),
  );
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    result.violations.map((v) => [v.id, v.nodes.map((n) => [n.html, n.failureSummary])]),
  ).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}
for (const [width, height] of [
  [1440, 900],
  [820, 1180],
  [390, 844],
] as const)
  for (const theme of ['light', 'dark']) {
    test(`Daily workflows ${width} ${theme}`, async ({ page }) => {
      test.setTimeout(45000);
      page.setDefaultTimeout(5000);
      await page.setViewportSize({ width, height });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (/violates.*Security Policy/i.test(m.text())) errors.push(m.text());
      });
      const button = (name: string | RegExp) =>
        page.getByRole('button', { name, exact: typeof name === 'string' });
      await page.goto('/');
      await button(/Continue/).click();
      await button(theme === 'light' ? 'Morning' : 'Night').click();
      await scan(page);
      await button(/Choose modules/).click();
      await button(/Review & launch/).click();
      await button(/Open my dashboard/).click();
      await button('Habits').click();
      await button('New habit').click();
      await page.getByLabel('Habit name').fill('Walk');
      await button('Save habit').click();
      await button('Check Walk').click();
      await expect(button('Check Walk')).toHaveAttribute('aria-pressed', 'true');
      await scan(page);
      await button('Graphs').click();
      await expect(page.getByText('Weekday rhythm')).toBeVisible();
      await scan(page);
      await button(/Switch space/).click();
      await scan(page);
      await button('Manage connections').click();
      await expect(page.getByText('Join by invitation')).toBeVisible();
      await scan(page);
      await page.keyboard.press('n');
      await button('New task').click();
      await scan(page);
      await page.getByLabel('New task', { exact: true }).fill('Walk together today !high #home');
      await button('Add task').click();
      await page.keyboard.press('Control+k');
      await page.getByPlaceholder('Jump to a module or action…').fill('Walk together');
      await page.getByRole('option', { name: /Walk together · Tasks/ }).click();
      await expect(page.getByText('Task details')).toBeVisible();
      await page.getByLabel('Repeat').selectOption('Daily');
      await button('Save task').click();
      await button('Board').click();
      await scan(page);
      await page.keyboard.press('Control+k');
      await page.getByPlaceholder('Jump to a module or action…').fill('Notes');
      await page.getByRole('option', { name: /Notes & Second Brain/ }).click();
      await button('New note').click();
      await page.getByLabel('Note title').fill('Daily thoughts');
      await page.getByLabel('Note body').fill('Today [[');
      await page.getByRole('option', { name: /^Walk\s*Habits/ }).click();
      await expect(page.getByLabel('Note body')).toHaveValue('Today [[Walk]]');
      await button('Pin note').click();
      await expect(page.getByText('Saved', { exact: true })).toBeVisible();
      await scan(page);
      await page.keyboard.press('Alt+h');
      await button('Settings').click();
      await page.getByRole('tab', { name: /Backup/ }).click();
      await scan(page);
      const file = page.waitForEvent('download');
      await button(/Export JSON Backup/).click();
      const download = await file;
      const backup = JSON.parse(
        await (await import('node:fs/promises')).readFile(await download.path(), 'utf8'),
      );
      expect(backup.format).toBe('trifena-backup-v5');
      expect(backup.data.plugins.notes.records.items[0].payload.payload.body).toBe(
        'Today [[Walk]]',
      );
      expect(backup.data.plugins.tasks.records.items[0].payload.payload.repeat).toBe('Daily');
      await page.goto('/plugins');
      const toggle = page.getByRole('switch', { name: /Toggle Habits & Routines/i });
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', 'false');
      await scan(page);
      expect(errors).toEqual([]);
    });
  }
