import { expect, type Page, test } from '@playwright/test';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '../../shared/dates/localDate';
import { scan, sound } from './look';
import { offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const phone = { width: 390, height: 844 };
const laptop = { width: 1440, height: 900 };
const today = getTodayLocalDate(zone);
type Doc = [string, unknown];
const root = `users/${uid}`;
const base = (id: string, made = `${add(today, -40)}T09:00:00.000Z`) => ({
  id,
  schemaVersion: 1,
  revision: 1,
  createdAt: made,
  updatedAt: made,
  deletedAt: null,
  deletedBy: null,
  purgeAfter: null,
});
const item = (id: string, payload: object, author = uid, at = root): Doc => [
  `${at}/modules/hearth/items/${id}`,
  {
    ...base(id),
    author,
    shared: at !== root,
    cap: 'full_edit',
    payload: { body: '', tags: [], links: [], activity: {}, ...payload },
  },
];
const bought = (id: string, title: string, day: Day, aisle: string) =>
  item(id, {
    kind: 'grocery',
    title,
    aisle,
    checked: true,
    boughtOn: day,
    boughtBy: uid,
    activity: { [day]: 1 },
  });
const soup = item('soup', {
  kind: 'recipe',
  title: 'Lentil soup',
  servings: 2,
  mins: 40,
  dayOfWeek: 'Unplanned',
  tags: ['winter'],
  ingredients: ['250 g red lentils', '2 onions, chopped', 'Salt'],
  parts: [
    { id: 'a', name: 'red lentils', qty: 250_000, unit: 'g' },
    { id: 'b', name: 'onions, chopped', qty: 2000 },
    { id: 'c', name: 'Salt' },
  ],
  steps: [
    { id: 's', text: 'Fry the onions until they are golden.', mins: 5 },
    { id: 't', text: 'Add the lentils and simmer.', mins: 25 },
  ],
});
/** A recipe as earlier versions wrote it. */
const tart = item('tart', {
  kind: 'recipe',
  title: 'Onion tart',
  dayOfWeek: 'Unplanned',
  ingredients: ['3 onions', '200 g flour'],
});
const kitchen = (): Doc[] => [
  soup,
  tart,
  ...[-58, -40, -21].map((n, i) => bought(`coffee${i}`, 'Coffee', add(today, n), 'Pantry')),
  bought('kefir', 'Kefir', add(today, -12), 'Dairy & Cold'),
  item('rice', { kind: 'grocery', title: 'Rice', aisle: 'Pantry', checked: false }),
];
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const tabs = (page: Page, name: string) => page.locator('main .tabs').getByRole('button', { name });
const titleOf = (doc: unknown) => (doc as { payload: { title: string } }).payload.title;
async function stored(page: Page, path: RegExp) {
  return page.evaluate(
    ([source]) =>
      (
        JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [
          string,
          Record<string, never>,
        ][]
      ).filter(([p]) => new RegExp(source ?? '').test(p)),
    [path.source],
  );
}
async function visit(page: Page, docs: Doc[], size = laptop, path = '/p/hearth') {
  await page.setViewportSize(size);
  await offlineRates(page);
  await settle(page, docs);
  await page.goto(path);
  // An open record hides the page behind it from assistive technology.
  await expect(page.locator('h1', { hasText: 'Hearth' })).toBeVisible();
}

test('a line of goods becomes rows on their shelves, and the shop ticks them', async ({ page }) => {
  await visit(page, kitchen(), phone);
  // Two taps: the field, then Add.
  await page.getByRole('textbox', { name: 'Add groceries' }).click();
  await page.keyboard.type('milk, 6 eggs, 1,5 kg flour');
  await button(page, 'Add').click();
  const aisle = (name: string) => page.locator('.aisles section').filter({ hasText: name });
  await expect(aisle('Dairy & Cold')).toContainText('Milk');
  await expect(aisle('Pantry').getByRole('checkbox', { name: /Flour/ })).toBeVisible();
  await expect(aisle('Pantry')).toContainText('1.5 kg');
  await expect(page.getByText('4 things to buy')).toBeVisible();
  // Milk is there already, so it is not written down twice.
  await page.getByRole('textbox', { name: 'Add groceries' }).fill('milk');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Already on the list: Milk.')).toBeVisible();
  await expect(page.getByText('4 things to buy')).toBeVisible();
  await expect(sound(page)).resolves.toBeUndefined();

  await button(page, 'Shop').click();
  const shop = page.getByRole('dialog', { name: 'Shopping' });
  const milk = shop.getByRole('checkbox', { name: /Milk/ });
  expect((await milk.locator('..').boundingBox())?.height).toBeGreaterThanOrEqual(64);
  await milk.check();
  await expect(shop.getByText('3 things left')).toBeVisible();
  // It stays for a moment, so a slip can be corrected with the same thumb.
  await milk.uncheck();
  await expect(shop.getByText('4 things left')).toBeVisible();
  await milk.check();
  await expect(milk).toHaveCount(0, { timeout: 8000 });
  expect(await scan(page)).toEqual([]);
  await button(page, 'Close Shopping').click();
  await page.reload();
  await expect(page.getByText('3 things to buy')).toBeVisible();
  const rows = await stored(page, /hearth\/items/);
  const row = rows.find(([, d]) => titleOf(d) === 'Milk')?.[1];
  expect(row?.payload).toMatchObject({ checked: true, boughtOn: today, boughtBy: uid });
});

test('what is bought regularly is offered, and buying again keeps what happened', async ({
  page,
}) => {
  await visit(page, kitchen());
  const usuals = page.getByRole('region', { name: 'Usuals' });
  // Bought 18 and 19 days apart, the last time 21 days ago.
  await expect(usuals.getByText('About every 19 days, last 21 days ago').first()).toBeVisible();
  await button(page, 'Add Coffee to the list').click();
  await expect(page.locator('.aisles').getByRole('checkbox', { name: 'Coffee' })).toBeVisible();
  await expect(usuals.getByText('Nothing you buy regularly is due.')).toBeVisible();
  await page.getByText(/^Bought before/).click();
  await button(page, 'Buy Kefir again').click();
  await expect(page.locator('.aisles').getByRole('checkbox', { name: 'Kefir' })).toBeVisible();
  const kefir = async () =>
    (await stored(page, /hearth\/items/)).filter(([, d]) => titleOf(d) === 'Kefir').length;
  await expect.poll(kefir).toBe(2);
  await expect(sound(page)).resolves.toBeUndefined();
});

test('a week is planned by keyboard, fills the list once and follows a change', async ({
  page,
}) => {
  await visit(page, kitchen());
  await tabs(page, 'Meals').click();
  await expect(page.getByText('Nothing is planned for this week yet.')).toBeVisible();
  await page.getByRole('button', { name: /^Lentil soup/ }).focus();
  await page.keyboard.press('d');
  await expect(page.getByRole('dialog', { name: 'Plan Lentil soup' })).toBeVisible();
  await page.keyboard.press('1');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.places-table')).toContainText('Lentil soup');
  await expect(page.getByText('1 evening planned.')).toBeVisible();
  // Today has a second dish, chosen from its place at the table.
  await page.locator('.places-table [data-today="true"] .place').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Onion tart/ })
    .click();
  await expect(page.locator('.places-table')).toContainText('Onion tart');
  await expect(sound(page)).resolves.toBeUndefined();

  await button(page, 'Fill the list').click();
  const sheet = page.getByRole('dialog', { name: 'Fill the list' });
  await expect(sheet.getByText('5 Onions')).toBeVisible();
  await sheet.getByRole('checkbox', { name: /Salt/ }).uncheck();
  expect(await scan(page)).toEqual([]);
  await sheet.getByRole('button', { name: 'Add 3 things' }).click();
  await button(page, 'Fill the list').click();
  // The salt is in the kitchen, so it waits unticked. Nothing else is asked for again.
  await expect(sheet.getByRole('checkbox', { name: /Salt/ })).not.toBeChecked();
  await expect(sheet.getByText('Onions')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.locator('.places-table [data-today="true"] .place').click();
  await page
    .getByRole('dialog')
    .locator('.entry')
    .filter({ hasText: 'Onion tart' })
    .getByRole('button', { name: 'Take off' })
    .click();
  await button(page, 'Fill the list').click();
  await expect(sheet.getByText('5 Onions → 2 Onions')).toBeVisible();
  await expect(sheet.getByText('Take off 200 g Flour')).toBeVisible();
  await sheet.getByRole('button', { name: 'Make 2 changes' }).click();
  await tabs(page, 'Groceries').click();
  await expect(page.locator('.aisles').getByRole('checkbox', { name: /Onions/ })).toBeVisible();
  await expect(page.locator('.aisles')).not.toContainText('Flour');
  await expect(page.getByRole('region', { name: 'Tonight' })).toContainText('Lentil soup');
  await expect(page.getByRole('region', { name: 'Tonight' })).toContainText(
    '2 things for tonight still to buy',
  );
});

test('next week is another week, also across New Year', async ({ page }) => {
  await visit(page, kitchen());
  await tabs(page, 'Meals').click();
  await button(page, 'The week after').click();
  await expect(page.getByRole('heading', { name: /Next week/ })).toBeVisible();
  await page.locator('.place').nth(6).click();
  await page.getByLabel(/What is for it/).fill('Fondue');
  await page.keyboard.press('Enter');
  await expect(page.locator('.places-table')).toContainText('Fondue');
  await button(page, 'Today').click();
  await expect(page.locator('.places-table')).not.toContainText('Fondue');
  await page.reload();
  await tabs(page, 'Meals').click();
  await button(page, 'The week after').click();
  await expect(page.locator('.places-table')).toContainText('Fondue');
});

test('a recipe is cooked step by step, with timers, and is written down', async ({ page }) => {
  await visit(page, kitchen(), phone, '/p/hearth/item/soup');
  const record = page.getByRole('dialog', { name: 'Lentil soup' });
  await record.getByRole('button', { name: 'One more' }).click();
  await record.getByRole('button', { name: 'One more' }).click();
  await expect(record.getByText('500 g red lentils')).toBeVisible();
  await expect(record.getByText('4 onions, chopped')).toBeVisible();
  await record.getByRole('button', { name: 'Cook', exact: true }).click();
  const cook = page.getByRole('dialog', { name: 'Lentil soup' });
  await expect(cook.getByText('Before you begin')).toBeVisible();
  await expect(cook.getByText('500 g red lentils')).toBeVisible();
  await button(page, 'Begin').click();
  await expect(cook.getByText('Fry the onions until they are golden.')).toBeVisible();
  await button(page, 'Start 5 min').click();
  await page.keyboard.press('ArrowRight');
  await button(page, 'Start 25 min').click();
  await expect(cook.getByRole('list', { name: 'Timers' }).getByRole('listitem')).toHaveCount(2);
  expect(await scan(page)).toEqual([]);
  await button(page, 'It is cooked').click();
  await expect(page.getByText('Lentil soup is written down as cooked')).toBeVisible();
  // The timers go on while someone looks something up.
  await expect(page.getByRole('list', { name: 'Timers' })).toBeVisible();
  const marks = async () => {
    const [[, log] = []] = await stored(page, /hearth\/logs/);
    return Object.values(log?.marks ?? {});
  };
  await expect
    .poll(marks)
    .toEqual([{ by: uid, title: 'Lentil soup', recipe: 'soup', state: 'cooked', eat: 4 }]);
});

const circle = 'house';
const home = `circles/${circle}`;
const member = (id: string, label: string, role: 'owner' | 'editor', scope = 'full_edit'): Doc => [
  `memberships/${circle}_${id}`,
  {
    ...base(`${circle}_${id}`),
    circle,
    uid: id,
    label,
    name: 'House',
    role,
    active: true,
    scopes: { hearth: scope, home: scope },
    requestId: `r-${id}`,
    inviteHash: '',
    owner: 'bea',
  },
];
const wish = (id: string, title: string, author: string, more: object = {}) =>
  item(id, { kind: 'wishlist', title, recipientUid: author, ...more }, author, home);
const claim = (id: string, author: string, label: string, recipientUid: string): Doc => [
  `${home}/wishlistClaims/${id}`,
  {
    ...base(id),
    itemId: id,
    recipientUid,
    author,
    claimerLabel: label,
    revealAt: Date.now() + 30 * 86_400_000,
  },
];
const together = (scope?: string): Doc[] => [
  member('bea', 'Bea', 'owner'),
  member('cleo', 'Cleo', 'editor'),
  member(uid, 'You', 'editor', scope),
  item(
    'oil',
    { kind: 'grocery', title: 'Olive oil', aisle: 'Pantry', checked: false },
    'bea',
    home,
  ),
  item('pie', { kind: 'recipe', title: 'Pie', ingredients: ['4 apples'] }, 'bea', home),
  wish('mine', 'Walking shoes', uid),
  wish('forida', 'Kite', uid, { for: 'Ida', revealAt: add(today, 20) }),
  wish('free', 'Teapot', 'bea'),
  wish('taken', 'Garden lamp', 'bea'),
  claim('mine', 'cleo', 'Cleo', uid),
  claim('forida', 'cleo', 'Cleo', uid),
  claim('taken', 'cleo', 'Cleo', 'bea'),
];
async function enter(page: Page) {
  // Only the address of a record names the space it is in.
  await page.goto(`/p/hearth/item/oil?in=${circle}`);
  await expect(page.getByRole('dialog', { name: 'Olive oil' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.chapter-head')).toContainText('House · Circle');
}

test('the person a wish is for, the giver and a third person see three screens', async ({
  page,
  context,
}) => {
  await visit(page, together());
  await enter(page);
  await tabs(page, 'Wishlists').click();
  const row = (name: string) => page.locator('.entry').filter({ hasText: name });
  // A third person learns that a wish is taken care of.
  await expect(row('Garden lamp')).toContainText('Someone is taking care of this');
  // The person it is for sees the same row with and without a claim.
  await expect(row('Walking shoes')).toHaveText('Walking shoes');
  await expect(row('Kite')).not.toContainText(/care|Cleo/);
  await expect(sound(page)).resolves.toBeUndefined();
  await row('Walking shoes').getByRole('button').click();
  const dialog = page.getByRole('dialog');
  // A month has passed since it was written down, and Cleo chose a later day.
  await expect(dialog).toContainText('their name appears here on the day they chose');
  await expect(dialog).not.toContainText('Cleo');
  await page.keyboard.press('Escape');
  await row('Kite').getByRole('button').click();
  await expect(dialog).toContainText('Whether they do is not shown to you here.');
  await page.keyboard.press('Escape');
  await row('Garden lamp').getByRole('button').click();
  await expect(dialog).toContainText('Cleo is taking care of this.');
  await page.keyboard.press('Escape');

  await row('Teapot').getByRole('button').click();
  // Without a connection the button rests and says why.
  await context.setOffline(true);
  await expect(button(page, 'Take care of this')).toBeDisabled();
  await expect(dialog).toContainText('so that two people never buy the same thing');
  await context.setOffline(false);
  await button(page, 'Take care of this').click();
  await expect(page.getByLabel('Secret until')).toHaveValue(add(today, 30));
  expect(await scan(page)).toEqual([]);
  await button(page, 'I take care of it').click();
  await expect(dialog).toContainText('You are taking care of this.');
  await page.keyboard.press('Escape');
  await expect(row('Teapot')).toContainText('You take care of this');
  await row('Teapot').getByRole('button').click();
  await button(page, 'Take it back').click();
  await expect(button(page, 'Take care of this')).toBeVisible();
  expect(await stored(page, /wishlistClaims\/free/)).toHaveLength(0);
});

test('a helper ticks what others wrote and cannot change it', async ({ page }) => {
  await visit(page, together('contribute'));
  await enter(page);
  const oil = page.getByRole('checkbox', { name: /Olive oil/ });
  await expect(oil).toBeEnabled();
  await oil.check();
  await expect
    .poll(async () => (await stored(page, /house\/modules\/hearth\/items\/oil/))[0]?.[1].payload)
    .toMatchObject({ checked: true, boughtBy: uid });
  await page.goto(`/p/hearth/item/pie?in=${circle}`);
  await expect(page.getByRole('dialog', { name: 'Pie' })).toBeVisible();
  await expect(button(page, 'Edit')).toHaveCount(0);
});

test('a viewer reads everything and changes nothing', async ({ page }) => {
  await visit(page, together('view_only'));
  await enter(page);
  await expect(page.getByRole('checkbox', { name: /Olive oil/ })).toBeDisabled();
  await expect(page.getByRole('textbox', { name: 'Add groceries' })).toHaveCount(0);
  await tabs(page, 'Meals').click();
  await expect(button(page, 'Fill the list')).toHaveCount(0);
  await expect(button(page, 'Plan Pie')).toHaveCount(0);
  await tabs(page, 'Wishlists').click();
  await page.getByRole('button', { name: /Teapot/ }).click();
  await expect(button(page, 'Take care of this')).toHaveCount(0);
});

test('empty rooms invite, and parts that are off leave no trace', async ({ page }) => {
  await visit(page, [], phone);
  await expect(page.getByText('Your grocery list is clear.')).toBeVisible();
  await expect(page.getByText('What is for dinner?')).toBeVisible();
  await expect(sound(page)).resolves.toBeUndefined();
  await tabs(page, 'Meals').click();
  await expect(page.getByText('No recipes yet.')).toBeVisible();
  await expect(sound(page)).resolves.toBeUndefined();
  await button(page, 'Module options').click();
  for (const name of ['Weekly meals & recipes', 'Secret gift wishlists', 'Usuals'])
    await page.getByRole('switch', { name }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('main .tabs')).toHaveCount(0);
  await expect(page.getByText('What is for dinner?')).toHaveCount(0);
  await button(page, 'Add groceries').click();
  await expect(page.getByRole('dialog').locator('.tabs')).toHaveCount(0);
});

test('an old weekday recipe is suggested, and an unknown address is explained', async ({
  page,
}) => {
  const weekday = new Date(`${today}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    timeZone: 'UTC',
  });
  const dal = item('dal', {
    kind: 'recipe',
    title: 'Dal',
    dayOfWeek: weekday,
    ingredients: ['Lentils'],
  });
  await visit(page, [dal]);
  await button(page, 'Plan Dal').click();
  const tonight = page.getByRole('region', { name: 'Tonight' });
  await expect(button(page, 'Plan Dal')).toHaveCount(0);
  await tonight.getByRole('button', { name: 'Cooked' }).click();
  await expect(tonight).toContainText('Cooked');
  await page.goto('/p/hearth/item/nowhere');
  await expect(page.getByText('This record is no longer here.')).toBeVisible();
});

test('the dashboard ticks groceries and counts what it knows', async ({ page }) => {
  await visit(page, kitchen());
  await page.goto('/');
  const widget = page.locator('.widget').filter({ hasText: 'Hearth' });
  await expect(widget.getByRole('heading', { name: '1 to buy' })).toBeVisible();
  await widget.getByRole('checkbox', { name: 'Rice' }).click();
  await expect(widget.getByRole('heading', { name: 'Nothing to buy' })).toBeVisible();
  await button(page, 'Undo').click();
  await expect(widget.getByRole('heading', { name: '1 to buy' })).toBeVisible();
});

for (const theme of ['light', 'dark'] as const)
  test(`every view is sound in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.setViewportSize(phone);
    await offlineRates(page);
    await settle(page, [...kitchen(), ...together()], theme);
    for (const size of [phone, { width: 820, height: 1180 }, laptop]) {
      await page.setViewportSize(size);
      await page.goto('/p/hearth');
      for (const tab of ['Groceries', 'Meals', 'Wishlists']) {
        await tabs(page, tab).click();
        await expect.soft(sound(page), `${size.width} ${tab}`).resolves.toBeUndefined();
        if (process.env.SHOTS)
          await page.screenshot({
            path: `${process.env.SHOTS}/hearth-${size.width}-${theme}-${tab}.png`,
            fullPage: true,
          });
      }
    }
  });
