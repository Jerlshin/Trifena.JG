import { base } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/items';
import { expect, type Page, test } from '@playwright/test';
import { newPerson, type Person } from '@plugins/people/engine';
import {
  addDaysLocalDate as add,
  getTodayLocalDate,
  getWeekStartLocalDate,
} from '@shared/dates/localDate';
import { company, offlineRates, settle, uid, zone } from './seed';

/** Journeys through several rooms. The rooms know nothing of each other, only the core does. */
test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const today = getTodayLocalDate(zone);
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const record = (plugin: string, id: string, payload: object): [string, Item<unknown>] => [
  `users/${uid}/modules/${plugin}/items/${id}`,
  { ...makeItem(uid, payload), id, createdAt: `${add(today, -60)}T08:00:00.000Z` },
];
async function line(page: Page, text: string, expected: string) {
  await page.locator('h1').first().click();
  await page.keyboard.press('n');
  await page.getByLabel('Universal quick capture').fill(text);
  await expect(page.getByRole('dialog')).toContainText(expected);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
const wallet = record('money', 'main', {
  kind: 'wallet',
  title: 'Everyday',
  type: 'Bank',
  currency: 'EUR',
  archived: false,
  tags: [],
  links: [],
});

test('a trip gets a countdown, a bag and a budget, and knows what was spent on it', async ({
  page,
}) => {
  await offlineRates(page);
  await settle(page, [wallet]);
  await page.goto('/p/travel');
  await line(page, `trip Oslo ${add(today, 30)} for 4 days`, 'Travel');
  await expect(page.getByRole('heading', { name: 'Oslo' })).toBeVisible();
  await line(page, 'pack 3 shirts, charger for Oslo', 'Travel');
  await expect(
    page.getByRole('region', { name: 'Packing' }).getByLabel('shirts × 3'),
  ).toBeVisible();

  await button(page, /^Edit/).first().click();
  await page.getByRole('dialog').getByLabel('Budget', { exact: true }).fill('400');
  await page.getByRole('dialog').getByRole('button', { name: /^Save/ }).click();
  const money = page.getByRole('region', { name: 'Money' });
  await expect(money).toContainText('€400.00');

  // The form of Money opens here and carries the tag of the trip.
  await money.getByRole('button', { name: 'Add expense' }).click();
  await page.getByRole('dialog').getByLabel('Amount', { exact: true }).fill('62,50');
  await button(page, 'Save expense').click();
  await expect(money).toContainText('€62.50 spent');
  await expect(money).toContainText('€337.50 left');

  await button(page, 'Trip details').click();
  await button(page, 'Put it in Time').click();
  await button(page, 'Save countdown').click();
  // Back where it was asked for: the details of the trip.
  await expect(button(page, 'Save countdown')).toHaveCount(0);
  await expect(button(page, 'Put it in Time')).toBeVisible();
  await page.goto('/p/rhythm');
  await page.locator('main').getByRole('button', { name: 'Countdowns', exact: true }).click();
  await expect(page.locator('main')).toContainText('Oslo');
  await expect(page.locator('main')).toContainText('30 days');
  await page.goto('/p/money');
  await expect(page.getByText('€62.50').first()).toBeVisible();
});

test('a call noted from anywhere shows in People, in The River and in a goal', async ({ page }) => {
  await offlineRates(page);
  const mum: Person = {
    ...newPerson('Mum', add(today, -60)),
    notYet: false,
    cadenceDays: 7,
    lastConnected: add(today, -9),
  };
  const home = {
    title: 'Call home weekly',
    ...{ body: '', tags: [], links: [], activity: {} },
    start: getWeekStartLocalDate(today, 'monday'),
    due: add(today, 60),
    target: 10,
    unit: 'contacts',
    currency: '',
    metric: { plugin: 'people', id: 'people.with:mum', label: 'Contacts with Mum' },
    progress: { value: 0, asOf: '' },
    milestones: [],
    state: 'Active',
  };
  await settle(page, [record('people', 'mum', mum), record('goals', 'home', home)]);
  await page.goto('/p/goals');
  await expect(page.getByText('0 of 10 contacts').first()).toBeVisible();

  await page.goto('/p/tasks');
  await line(page, 'called Mum about the garden', 'Called Mum');
  await page.goto('/p/people');
  await expect(page.locator('main')).toContainText('The garden');
  await page.goto('/river');
  await expect(page.locator('main')).toContainText('Mum');
  await page.goto('/p/goals');
  await expect(page.getByText('1 of 10 contacts').first()).toBeVisible();
});

test('sleep and mood stand side by side in the Journal, and a circle hears of neither', async ({
  page,
}) => {
  // A set day, because the year shown begins on 1 January.
  await page.clock.setFixedTime(new Date('2026-05-28T07:40:00.000Z'));
  await offlineRates(page);
  const month = '2026-05';
  const days = Array.from({ length: 28 }, (_, i) => i + 1).map(
    (n) => `${month}-${String(n).padStart(2, '0')}`,
  );
  const packed = (name: string, mark: (i: number) => object): [string, unknown] => [
    `users/${uid}/${name}/${month}`,
    { ...base(month), marks: Object.fromEntries(days.map((day, i) => [day, mark(i)])) },
  ];
  await settle(page, [
    ...company(),
    packed('bodyRollups', (i) => ({ sleepHours: 6.25 + (i % 3), day: days[i] })),
    packed('journalRollups', (i) => ({ mood: 2 + (i % 3), energy: 3 })),
  ]);
  await page.goto('/p/journal');
  await page.locator('main .tabs').getByRole('button', { name: 'Year', exact: true }).click();
  await page.getByText('Sleep beside mood', { exact: true }).click();
  const chart = page.getByRole('figure', { name: 'Sleep beside mood' });
  await expect(chart).toBeVisible();
  await expect(chart).toContainText('Sleep');
  await expect(chart).toContainText('Mood');

  // In a circle there is no word of either, also where all rooms come together.
  await page.goto('/river');
  await button(page, /^Switch space/).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Garden/ })
    .click();
  await expect(button(page, /^Switch space, Garden/)).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/slept|sleep|mood/i);
  const shared = await page.evaluate(() =>
    (JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, unknown][])
      .filter(([path]) => path.startsWith('circles/') || path.includes('/summaries/'))
      .map((row) => JSON.stringify(row))
      .join(),
  );
  expect(shared).not.toMatch(/sleepHours|"mood"/);
});

test('a lunch typed anywhere moves the budget, the pace and what a goal has saved', async ({
  page,
}) => {
  // The middle of a month, so that a pace has days behind it and days ahead.
  await page.clock.setFixedTime(new Date('2026-05-14T10:40:00.000Z'));
  await offlineRates(page);
  const saving = {
    title: 'Save 500',
    ...{ body: '', tags: [], links: [], activity: {} },
    start: '2026-05-01',
    due: '2026-07-31',
    target: 50_000,
    unit: 'EUR',
    currency: 'EUR',
    metric: { plugin: 'money', id: 'saved', label: 'Saved in this period' },
    progress: { value: 0, asOf: '' },
    milestones: [],
    state: 'Active',
  };
  const eating = {
    kind: 'budget',
    title: 'Eating out',
    category: 'Eating out',
    currency: 'EUR',
    limit: 10_000,
    tags: [],
    links: [],
  };
  await settle(page, [
    wallet,
    record('money', 'eating', eating),
    record('goals', 'saving', saving),
  ]);
  const main = page.locator('main');
  await page.goto('/p/tasks');
  await line(page, 'got 300 salary', '300');
  await page.goto('/p/goals');
  await expect(main).toContainText(/€300(\.00)? of €500/);

  await page.goto('/p/tasks');
  await line(page, 'spent 12 lunch', 'Lunch€12.00');
  await page.goto('/p/goals');
  await expect(main).toContainText(/€288(\.00)? of €500/);
  await page.goto('/p/money');
  await expect(page.getByRole('heading', { name: 'Pace' })).toBeVisible();
  await expect(main).toContainText('€12.00');
  await main.getByRole('button', { name: 'Budgets', exact: true }).click();
  await expect(main).toContainText('€12.00 of €100.00');
  await expect(main).toContainText('€88.00 left this month');
});
