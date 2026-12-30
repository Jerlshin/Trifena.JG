import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

async function scan(page: Page) {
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
])
  for (const theme of ['light', 'dark']) {
    test(`Daily workflows ${width} ${theme}`, async ({ page }) => {
      test.setTimeout(75000);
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
      await button(theme).click();
      await scan(page);
      await button(/Choose modules/).click();
      await button(/Review & launch/).click();
      await button(/Open my dashboard/).click();
      await button('Open habits').click();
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
      await button('Manage connections').click();
      await expect(page.getByText('Join by invitation')).toBeVisible();
      await scan(page);
      expect(errors).toEqual([]);
    });
  }
