import { expect, type Page, test } from '@playwright/test';
import { company, life, offlineRates, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB' });
/**
 * The sandbox store copies every document it hands out. Counting those copies gives the number of
 * reads Firestore would bill, with nothing added to the app itself. An empty answer costs one.
 */
async function meter(page: Page) {
  await page.addInitScript(() => {
    const copy = window.structuredClone;
    const tally = window as unknown as { billed: number };
    tally.billed = 0;
    window.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
      tally.billed += Array.isArray(value) ? Math.max(1, value.length) : 1;
      return copy(value, options);
    }) as typeof window.structuredClone;
  });
  return async (path: string) => {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.waitForTimeout(1500);
    return page.evaluate(() => (window as unknown as { billed: number }).billed);
  };
}
test('a full account stays far inside the free daily quota', async ({ page }) => {
  await offlineRates(page);
  await settle(page, [...life(), ...company()]);
  const cost = await meter(page);
  const reads: Record<string, number> = { 'first dashboard today': await cost('/') };
  for (const path of [
    '',
    'p/habits',
    'p/money',
    'p/journal',
    'p/goals',
    'p/scripture',
    'p/analytics',
  ])
    reads[path || 'dashboard again'] = await cost(`/${path}`);
  test.info().annotations.push({ type: 'reads', description: JSON.stringify(reads) });
  console.log('reads', JSON.stringify(reads));
  expect(reads['first dashboard today']).toBeLessThanOrEqual(70);
  expect(reads['dashboard again']).toBeLessThanOrEqual(30);
  for (const [name, n] of Object.entries(reads)) expect([name, n <= 70]).toEqual([name, true]);
});
