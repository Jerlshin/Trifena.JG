import { expect, test } from '@playwright/test';
import { fullLife } from '../fullLife';
import { uid as sample, zone } from '../life';
import { enter, onboard, type Row, seed, type Wire, wire } from './house';

test.use({ timezoneId: zone, locale: 'en-GB' });
const rooms =
  'habits tasks notes money goals scripture journal rhythm body people travel home library decisions hearth analytics'.split(
    ' ',
  );
/** The sample life, moved to somebody else and to a circle of their own. */
const lifeOf = (uid: string): Row[] =>
  JSON.parse(
    JSON.stringify(fullLife()).replaceAll(sample, uid).replaceAll('garden', `garden-${uid}`),
  );

test('a new account can be opened, arranged and filled with every module', async ({ page }, {
  repeatEachIndex,
}) => {
  const me = `olive${repeatEachIndex}`;
  const line = await wire(page);
  await enter(page, me);
  await onboard(page);
  await seed(lifeOf(me));
  await page.goto('/');
  await expect(page.locator('h1').first()).toBeVisible();
  const told: Record<string, Partial<Wire>> = {};
  for (const room of rooms) {
    await page.goto(`/p/${room}`);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.waitForTimeout(700);
    const { refused, ...cost } = await line.look();
    told[room] = cost;
    expect([room, refused]).toEqual([room, []]);
  }
  console.log('rooms', JSON.stringify(told));
});
