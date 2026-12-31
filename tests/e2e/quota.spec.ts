import { expect, type Page, test } from '@playwright/test';
import { fullLife } from '../fullLife';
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
  return async (path: string, wait = 1500) => {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.waitForTimeout(wait);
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

const rooms =
  'habits tasks notes money goals scripture journal rhythm body people travel home library decisions hearth analytics'.split(
    ' ',
  );
/**
 * Two years in sixteen modules. The first visit of a module fills its list on this device, a page of
 * fifty at a time, and that happens once. After that a visit costs what changed.
 */
test('two years of records cost little to open and next to nothing to open again', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await offlineRates(page);
  await settle(page, fullLife());
  await page.clock.install();
  const cost = await meter(page);
  const first: Record<string, number> = { dashboard: await cost('/') };
  // Lists have not arrived on this device yet, so the short ones are asked for once more.
  first.reopened = await cost('/');
  for (const room of rooms) first[room] = await cost(`/p/${room}`, 900);
  // Records from before v3 were given their next day meanwhile. This device asks for those changes
  // once more, and never again. It happens after the update only, and at most 200 records a day.
  await page.clock.fastForward(3 * 60_000);
  const settling = await cost('/');
  await page.clock.fastForward(4 * 60_000);
  const again: Record<string, number> = { dashboard: await cost('/') };
  for (const room of rooms) again[room] = await cost(`/p/${room}`, 900);
  console.log('full life', JSON.stringify({ first, settling, again }));
  test
    .info()
    .annotations.push({ type: 'reads', description: JSON.stringify({ first, settling, again }) });
  expect(first.dashboard).toBeLessThanOrEqual(70);
  expect(first.reopened).toBeLessThanOrEqual(70);
  expect(settling).toBeLessThanOrEqual(230);
  expect(again.dashboard).toBeLessThanOrEqual(30);
  // The Journal reads a day, its month and that day in five earlier years. Time shows what every
  // module says about a day: one question for each list, and two months of those kept by month.
  // Money and Insights still read their months again. Both belong at 5 once they are rebuilt.
  const allowed: Record<string, number> = { journal: 7, rhythm: 24, money: 16, analytics: 22 };
  for (const room of rooms)
    expect([room, (again[room] ?? 99) <= (allowed[room] ?? 5)]).toEqual([room, true]);
});
