import { type Browser, expect, type Page, test } from '@playwright/test';
import { base } from '../../src/core/data/documents';
import { zone } from '../life';
import { askAs, enter, idsIn, onboard, quiet, type Row, seed, wire } from './house';

/** Stories that several people live through together, each on a device of their own. */
test.use({ timezoneId: zone, locale: 'en-GB' });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (page: Page, name: string) => page.locator('main .tabs').getByRole('button', { name });
const row = (page: Page, name: string) => page.locator('.entry').filter({ hasText: name });

/** A circle whose people all have an account, and one page for each of them. */
async function household(browser: Browser, circle: string, names: string[], more: Row[] = []) {
  const people = names.map((name) => ({ name, uid: `${circle}-${name.toLowerCase()}` }));
  const scopes = { hearth: 'full_edit' };
  await seed([
    ...people.map(({ name, uid }, i): Row => {
      const id = `${circle}_${uid}`;
      const about = { circle, uid, label: name, name: 'House', role: i ? 'editor' : 'owner' };
      const rest = { active: true, scopes, requestId: `r${i}`, inviteHash: '' };
      return [`memberships/${id}`, { ...base(id), ...about, ...rest, owner: people[0]?.uid ?? '' }];
    }),
    ...more,
  ]);
  return Promise.all(
    people.map(async ({ uid }) => {
      const device = await browser.newContext();
      const page = await device.newPage();
      const line = await wire(page);
      await enter(page, uid);
      await onboard(page);
      return { uid, page, line, device };
    }),
  );
}
/** Opens the page afresh. It begins in Mine, so the circle is chosen again. */
async function hearth(page: Page) {
  await page.goto('/p/hearth');
  await button(page, /^Switch space/).click();
  await page.getByRole('dialog').getByRole('button', { name: /House/ }).click();
  await expect(page.locator('.chapter-head')).toContainText('House · Circle');
  await quiet(page);
}

test('a wish is taken care of, and the person it is for cannot find out', async ({ browser }) => {
  const circle = 'wishes';
  const [bea, cleo, dan] = await household(browser, circle, ['Bea', 'Cleo', 'Dan']);
  if (!bea || !cleo || !dan) throw Error('Three people are needed');
  await Promise.all([bea, cleo, dan].map((p) => hearth(p.page)));
  for (const p of [bea, cleo, dan]) await tab(p.page, 'Wishlists').click();

  await button(bea.page, 'Add wish').first().click();
  await bea.page.getByLabel('Wish', { exact: true }).fill('A teapot');
  await button(bea.page, 'Save wish').click();
  await expect(row(bea.page, 'A teapot')).toBeVisible();
  await expect(row(cleo.page, 'A teapot')).toBeVisible();
  const before = await row(bea.page, 'A teapot').innerText();

  await row(cleo.page, 'A teapot').getByRole('button').first().click();
  await button(cleo.page, 'Take care of this').click();
  await button(cleo.page, 'I take care of it').click();
  await expect(cleo.page.getByRole('dialog')).toContainText('You are taking care of this.');
  // Dan learns that it is taken care of, so that nobody buys it twice.
  await hearth(dan.page);
  await tab(dan.page, 'Wishlists').click();
  await expect(row(dan.page, 'A teapot')).toContainText('Someone is taking care of this');

  // Bea looks again, opens the wish, and even asks the server for it directly.
  await hearth(bea.page);
  await tab(bea.page, 'Wishlists').click();
  await expect(row(bea.page, 'A teapot')).toHaveText(before.replaceAll('\n', ''));
  await row(bea.page, 'A teapot').getByRole('button').first().click();
  await expect(bea.page.getByRole('dialog')).not.toContainText(/Cleo/);
  await quiet(bea.page);
  const heard = await bea.line.look();
  expect(Object.keys(heard.by).filter((path) => path.includes('wishlistClaims'))).toEqual([]);
  const [id] = await idsIn(`circles/${circle}/wishlistClaims`);
  const claim = `circles/${circle}/wishlistClaims/${id}`;
  expect(await askAs(dan.uid, claim)).toBe(200);
  // The refusal is the same whether somebody took care of it or not.
  expect(await askAs(bea.uid, claim)).toBe(403);
  expect(await askAs(bea.uid, `circles/${circle}/wishlistClaims/nothing`)).toBe(403);
  await Promise.all([bea, cleo, dan].map((p) => p.device.close()));
});

test('dinner fills one list, and two people shop from it, one without a connection', async ({
  browser,
}) => {
  const circle = 'shop';
  const recipe = {
    ...{ kind: 'recipe', title: 'Lentil soup', servings: 2, dayOfWeek: 'Unplanned' },
    ...{ body: '', tags: [], links: [], activity: {} },
    ingredients: ['250 g red lentils', '2 onions', '1 lemon'],
    parts: [
      { id: 'a', name: 'red lentils', qty: 250_000, unit: 'g' },
      { id: 'b', name: 'onions', qty: 2000 },
      { id: 'c', name: 'lemon', qty: 1000 },
    ],
  };
  const soup: Row = [
    `circles/${circle}/modules/hearth/items/soup`,
    {
      ...base('soup'),
      ...{ author: `${circle}-bea`, shared: true, cap: 'full_edit', payload: recipe },
    },
  ];
  const [bea, cleo] = await household(browser, circle, ['Bea', 'Cleo'], [soup]);
  if (!bea || !cleo) throw Error('Two people are needed');
  await Promise.all([bea, cleo].map((p) => hearth(p.page)));

  await tab(bea.page, 'Meals').click();
  await bea.page.locator('.places-table [data-today="true"] .place').click();
  await bea.page
    .getByRole('dialog')
    .getByRole('button', { name: /^Lentil soup/ })
    .click();
  await button(bea.page, 'Fill the list').click();
  await button(bea.page, 'Add 3 things').click();
  await tab(bea.page, 'Groceries').click();
  const good = (page: Page, name: RegExp) =>
    page.locator('.aisles').getByRole('checkbox', { name });
  for (const p of [bea.page, cleo.page])
    for (const name of [/lentils/i, /onions/i, /lemon/i]) await expect(good(p, name)).toBeVisible();

  // Cleo stands in a cellar shop without a signal. Bea buys the lemon at the market.
  await cleo.device.setOffline(true);
  await good(cleo.page, /lentils/i).click();
  await good(cleo.page, /onions/i).click();
  await good(bea.page, /lemon/i).click();
  await expect(good(cleo.page, /lentils/i)).toHaveCount(0);
  await cleo.device.setOffline(false);

  for (const p of [bea.page, cleo.page])
    for (const name of [/lentils/i, /onions/i, /lemon/i])
      await expect(good(p, name)).toHaveCount(0, { timeout: 30_000 });
  await expect(cleo.page.getByText('Someone else changed', { exact: false })).toHaveCount(0);
  for (const p of [bea, cleo]) {
    await hearth(p.page);
    await expect(p.page.getByRole('region', { name: 'Tonight' })).toContainText('Lentil soup');
    await expect(good(p.page, /lentils|onions|lemon/i)).toHaveCount(0);
    expect((await p.line.look()).refused).toEqual([]);
  }
  await Promise.all([bea, cleo].map((p) => p.device.close()));
});
