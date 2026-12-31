import { base } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/items';
import { expect, type Page, test } from '@playwright/test';
import { newWork } from '@plugins/library/engine';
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

  // Insights was never told. It asks Money for its days, once a day is over.
  await page.clock.setFixedTime(new Date('2026-05-15T07:40:00.000Z'));
  await page.goto('/p/analytics');
  await main.locator('.tabs').first().getByRole('button', { name: 'Measures' }).click();
  await main
    .getByRole('combobox', { name: 'Show', exact: true })
    .selectOption({ label: 'Spending' });
  await expect(page.getByRole('figure', { name: 'Spending', exact: true })).toContainText('€12.00');
});

/** A question is held in one line, decided, and looked back on when its day has come. */
async function decide(page: Page, next: () => Promise<void>) {
  await page.clock.setFixedTime(new Date('2026-05-14T10:40:00.000Z'));
  await page.goto('/p/decisions');
  await line(page, 'decide: new laptop by friday', 'Open question');
  await button(page, /^new laptop/).click();
  await page.getByLabel('Add an option').fill('Repair the old one');
  await page.keyboard.press('Enter');
  const form = page.getByRole('form', { name: 'Decide' });
  await form.getByRole('button', { name: 'Repair the old one' }).click();
  await form.getByRole('button', { name: 'Decide and close the page' }).click();
  await expect(page.getByRole('article')).toContainText('Decided Thu 14 May');
  await next();

  // Ninety days later the page comes back by itself.
  await page.clock.setFixedTime(new Date('2026-08-12T10:40:00.000Z'));
  await page.goto('/p/decisions');
  await page
    .getByRole('region', { name: 'To look back on' })
    .getByRole('button', { name: /^new laptop/ })
    .click();
  const look = page.getByRole('form', { name: 'Look back' });
  await look.getByRole('button', { name: 'Yes' }).click();
  await look.getByLabel('What did you learn?').fill('Repair before you replace');
  await look.getByRole('button', { name: 'Keep this' }).click();
  await button(page, 'Keep as a principle').click();
  await page.goto('/p/decisions');
  await page.locator('main').getByRole('button', { name: 'Principles', exact: true }).click();
  await expect(page.locator('main')).toContainText('Repair before you replace');
}

test('a question is decided, becomes a task, and is a principle after ninety days', async ({
  page,
}) => {
  await offlineRates(page);
  await settle(page, []);
  await decide(page, async () => {
    await button(page, 'Next step as a task').click();
    await button(page, /^(Save|Add) task$/).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.goto('/p/tasks');
    // A next step has no day until someone gives it one.
    const inbox = page.locator('main');
    await inbox.getByRole('button', { name: 'Inbox', exact: true }).click();
    await inbox.getByText('Repair the old one').first().click();
    await expect(button(page, /new laptop/).first()).toBeVisible();
  });
});

test('a decision needs no other room, and offers none that is switched off', async ({ page }) => {
  await offlineRates(page);
  await settle(page, []);
  await page.goto('/plugins');
  const others = page.getByRole('switch', { name: /^Toggle (?!Decision)/, checked: true });
  await expect(page.getByRole('switch', { name: /^Toggle Decision/ })).toBeChecked();
  for (let left = await others.count(); left > 0; left--) {
    await others.first().click();
    await expect(others).toHaveCount(left - 1);
  }
  await decide(page, async () => {
    await expect(page.getByRole('region', { name: 'What comes next' })).toHaveCount(0);
    await expect(button(page, /task|goal|cost|expense/i)).toHaveCount(0);
  });
});

test('a goal about books draws its line through the year of the Library', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-14T10:40:00.000Z'));
  await offlineRates(page);
  const book = (id: string, title: string, finishedOn: string) =>
    record(
      'library',
      id,
      newWork(title, { status: 'Finished', finishedOn, total: 200, progress: 200, times: 1 }),
    );
  const goal = record('goals', 'read', {
    title: 'Read 24 books',
    ...{ body: '', tags: [], links: [], activity: {} },
    ...{ start: '2026-01-01', due: '2026-12-31', target: 24, unit: 'books', currency: '' },
    metric: { plugin: 'library', id: 'library.books_finished', label: 'Books finished' },
    ...{ progress: { value: 0, asOf: '' }, milestones: [], state: 'Active' },
  });
  await settle(page, [
    book('a', 'Slow Rivers', '2026-02-10'),
    book('b', 'Night Bus', '2026-04-03'),
    book('c', 'Salt and Wool', '2026-04-20'),
    goal,
  ]);
  await page.goto('/p/library');
  await page
    .locator('main .tabs')
    .getByRole('button', { name: 'Looking back', exact: true })
    .click();
  const chart = page.getByRole('figure', { name: 'Works finished in 2026', exact: true });
  await expect(chart).toContainText('“Read 24 books” needs 2 a month');
  // Without Goals there is nobody to ask, and the chart stands on its own.
  await page.goto('/plugins');
  await page.getByRole('switch', { name: /^Toggle Goals/ }).click();
  await page.goto('/p/library');
  await page
    .locator('main .tabs')
    .getByRole('button', { name: 'Looking back', exact: true })
    .click();
  await expect(chart).toContainText('3 works finished');
  await expect(chart).not.toContainText('Read 24 books');
});
