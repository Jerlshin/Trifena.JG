import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('Circle and local QR invitation', async ({ page }) => {
  await page.goto('/');
  for (const name of [
    /Continue/i,
    /Choose modules/i,
    /Review & launch/i,
    /Open my dashboard/i,
    /Horizon menu/,
    /^Connections$/,
  ])
    await page.getByRole('button', { name }).click();
  await page.getByLabel('Circle name').fill('Our garden');
  await page.getByText('Create circle').click();
  await page.getByText('Invite someone').click();
  await page.getByText('Generate code').click();
  await expect(page.getByRole('dialog').locator("svg[height='200']")).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByText('Open circle').click();
  await page.getByText('Return to Mine').click();
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze())
      .violations,
  ).toEqual([]);
});
