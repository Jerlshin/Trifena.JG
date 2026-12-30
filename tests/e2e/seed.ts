import { expect, type Page } from '@playwright/test';
import { rates } from '../life';

export { company, life, uid, zone } from '../life';

export async function onboard(page: Page, theme = 'light') {
  const button = (name: RegExp) => page.getByRole('button', { name });
  await page.goto('/');
  await button(/Continue/).click();
  await page
    .getByRole('button', { name: theme === 'light' ? 'Morning' : 'Night', exact: true })
    .click();
  await button(/Choose modules/).click();
  await button(/Review & launch/).click();
  await button(/Open my dashboard/).click();
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
}
/** Turns every module on through the interface, then loads the sample life into the sandbox. */
export async function settle(page: Page, docs: [string, unknown][], theme = 'light') {
  await onboard(page, theme);
  await page.goto('/plugins');
  const off = page.getByRole('switch', { checked: false });
  await expect(page.getByRole('switch').first()).toBeVisible();
  for (let left = await off.count(); left > 0; left--) {
    await off.first().click();
    await expect(off).toHaveCount(left - 1);
  }
  await page.evaluate((rows) => {
    localStorage.setItem('trifena.sandbox.documents', JSON.stringify(rows));
  }, docs);
}
/** Exchange rates never leave the test: the page gets a fixed table instead of the internet. */
export async function offlineRates(page: Page) {
  await page.addInitScript((table) => {
    localStorage.setItem('trifena.fx', JSON.stringify(table));
  }, rates);
  await page.route(/frankfurter|jsdelivr/, (route) => route.abort());
}
