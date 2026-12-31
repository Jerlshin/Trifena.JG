import { type Item, makeItem } from '@core/data/items';
import type { Log } from '@core/data/logs';
import { expect, type Locator, type Page, test } from '@playwright/test';
import type { Goal, Step } from '@plugins/goals/engine';
import {
  addDaysLocalDate as add,
  assertLocalDate as day,
  type LocalDateString,
} from '@shared/dates/localDate';
import { company } from '../life';
import { overlaps, scan } from './look';
import { offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
// A Thursday, twenty minutes to ten in Berlin.
const today = day('2026-06-18');
const instant = '2026-06-18T07:40:00.000Z';
const phone = { width: 390, height: 844 };
const desk = { width: 1440, height: 900 };

const mine = `users/${uid}/modules`;
const record = (plugin: string, id: string, payload: object): [string, unknown] => [
  `${mine}/${plugin}/items/${id}`,
  { ...makeItem(uid, payload), id, revision: 1, createdAt: instant, updatedAt: instant },
];
const goal = (id: string, title: string, more: Partial<Goal> = {}) =>
  record('goals', id, {
    title,
    body: '',
    tags: [],
    links: [],
    activity: {},
    start: day('2026-01-01'),
    due: null,
    target: 0,
    unit: '',
    currency: '',
    metric: null,
    progress: { value: 0, asOf: '' },
    milestones: [],
    state: 'Active',
    ...more,
  } satisfies Goal);
type Line = [goal: string, on: LocalDateString, step: Omit<Step, 't'>];
const seconds = (on: string) => Date.parse(`${on}T10:00:00Z`) / 1000;
/** Two years of lines, each in the document of its own year. */
const history = (lines: Line[]): [string, unknown][] =>
  [...new Set(lines.map(([, on]) => on.slice(0, 4)))].map((year) => [
    `${mine}/goals/logs/${year}`,
    {
      id: year,
      schemaVersion: 1,
      createdAt: instant,
      updatedAt: instant,
      revision: 1,
      last: '',
      marks: Object.fromEntries(
        lines
          .filter(([, on]) => on.startsWith(year))
          .map(([id, on, step], i) => [
            `${id}_${on}_${uid}_n${i}`,
            { ...step, t: seconds(on) + i, by: uid },
          ]),
      ),
    },
  ]);
const finished = (i: number, on: LocalDateString) =>
  record('tasks', `task-${i}`, {
    title: `Page ${i}`,
    body: '',
    tags: [],
    links: [],
    activity: { [on]: 1 },
    due: null,
    stage: 'Done',
    priority: 'Medium',
    energy: 'Light Admin',
    subtasks: [],
    completedOn: on,
  });

/** One book most weeks, a few weeks with two and one gap. */
const books = [4, 11, 25, 39, 46, 60, 81, 102, 123, 144, 158].map(
  (n): Line => ['books', add(day('2026-01-01'), n), { kind: 'add', add: 1 }],
);
const weights = [80, 79, 79, 78, 77, 77, 76, 75].map(
  (kg, i): Line => [
    'weight',
    add(day('2026-04-26'), i * 7),
    { kind: 'reading', at: kg * 10 - (i % 2 ? 4 : 0), s: 1 },
  ],
);
const runs = [2, 5, 7, 9, 11, 14, 16, 23, 25, 28, 30, 32, 34, 45, 46].map(
  (n): Line => ['runs', add(day('2026-05-01'), n), { kind: 'add', add: 1 }],
);
const everything = (): [string, unknown][] => [
  goal('books', 'Read 24 books', {
    due: day('2026-12-31'),
    horizon: 'Year',
    target: 24,
    unit: 'books',
    body: 'Evenings without a screen.',
    tags: ['reading'],
    progress: { value: 11, asOf: '2026-06-08T10:00:00.000Z', base: 0 },
    milestones: [
      { id: 'a', title: 'Join the library', done: true, doneOn: day('2026-02-02') },
      { id: 'b', title: 'Finish the long one', done: false, due: day('2026-09-01') },
      { id: 'c', title: 'Read one in French', done: false },
    ],
    nextReview: day('2026-06-15'),
  }),
  goal('pages', 'Finish the thesis', {
    due: day('2026-10-01'),
    horizon: 'Quarter',
    target: 40,
    unit: 'tasks',
    start: day('2026-04-01'),
    metric: { plugin: 'tasks', id: 'done', label: 'Tasks finished' },
    progress: { value: 6, asOf: '2026-06-10T10:00:00.000Z' },
  }),
  goal('weight', 'Back to 72 kilos', {
    due: day('2026-11-01'),
    horizon: 'Year',
    start: day('2026-04-26'),
    unit: 'kg',
    direction: 'down',
    from: 800,
    aim: 720,
    scale: 1,
    progress: { value: 746, asOf: '2026-06-14T10:00:00.000Z', base: 800 },
  }),
  goal('runs', 'Run three times a week', {
    due: day('2026-07-31'),
    horizon: 'Quarter',
    start: day('2026-05-01'),
    unit: 'runs',
    direction: 'keep',
    perWeek: 3,
    progress: { value: 1, asOf: '2026-06-16T10:00:00.000Z', base: 0 },
  }),
  goal('lisbon', 'Lisbon in spring', {
    horizon: 'Life',
    money: 'EUR',
    aim: 120_000,
    step: 5_000,
    progress: { value: 35_000, asOf: '2026-06-01T10:00:00.000Z', base: 0 },
  }),
  goal('gone', 'Walk every evening', {
    due: day('2026-12-01'),
    target: 100,
    unit: 'walks',
    metric: { plugin: 'habits', id: 'walk-long-gone', label: 'Evening walk' },
    progress: { value: 41, asOf: '2026-05-20T10:00:00.000Z' },
  }),
  goal('cello', 'Play the first suite', { state: 'Resting', restedOn: day('2026-03-02') }),
  goal('swim', 'Swim a kilometre', {
    state: 'Reached',
    target: 40,
    unit: 'lengths',
    start: day('2026-02-01'),
    progress: { value: 40, asOf: '2026-04-11T10:00:00.000Z', base: 0 },
    finish: { day: day('2026-04-11'), value: 40, line: 'Going with Mira' },
  }),
  ...[3, 20, 34, 41, 55, 62, 70, 74, 77].map((n, i) => finished(i, add(day('2026-04-01'), n))),
  ...history([
    ...books,
    ...weights,
    ...runs,
    ['lisbon', day('2026-02-01'), { kind: 'add', add: 10_000 }],
    ['lisbon', day('2026-04-01'), { kind: 'add', add: 20_000, note: 'Sold the old bike' }],
    ['lisbon', day('2026-06-01'), { kind: 'add', add: 5_000 }],
    ['books', day('2026-05-15'), { kind: 'review', said: 'kept', note: 'Shorter ones first' }],
  ]),
];
async function enter(page: Page, docs: [string, unknown][], path = '/p/goals', theme = 'light') {
  await page.clock.setFixedTime(new Date(instant));
  await offlineRates(page);
  await settle(page, docs, theme);
  await page.goto(path);
  await expect(page.locator('h1').first()).toHaveText('Goals');
}
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (page: Page, name: string) => page.locator('.tabs').getByRole('button', { name });
const documents = (page: Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, unknown][],
  );
/** What is really kept, without what lies in the bin. */
const kept = async (page: Page, title: string) =>
  (await documents(page))
    .filter(([path]) => path.includes('/modules/goals/items/'))
    .map(([, row]) => row as Item<Goal>)
    .find((row) => !row.deletedAt && row.payload.title === title)?.payload;
/** The sandbox writes a moment after the screen has changed. */
const holds = (page: Page, title: string, wanted: Partial<Goal>) =>
  expect.poll(() => kept(page, title)).toMatchObject(wanted);
/** The lines of today for one goal. */
const noted = async (page: Page, id: string) =>
  (await documents(page))
    .filter(([path]) => path.includes('/modules/goals/logs/'))
    .flatMap(([, log]) => Object.entries((log as Log<Step>).marks))
    .filter(([key, mark]) => key.startsWith(`${id}_${today}_`) && !mark.gone)
    .map(([, { by: _, t: __, ...mark }]) => mark);

const turnTo = (page: Page, title: string) =>
  expect(page.getByRole('article', { name: title })).toBeVisible();
const swipe = (page: Page, from: number, to: number) =>
  page.evaluate(
    ([a, b]) => {
      const target = document.querySelector('.goal h2');
      const touch = (x = 0) => {
        const at = { identifier: 1, target: target as Element, clientX: x, clientY: 300 };
        return [new Touch(at)];
      };
      const send = (type: string, x: number | undefined, down: boolean) =>
        target?.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            touches: down ? touch(x) : [],
            changedTouches: touch(x),
          }),
        );
      send('touchstart', a, true);
      send('touchend', b, false);
    },
    [from, to],
  );

test.describe('a phone', () => {
  test.use({ hasTouch: true });
  test('one tap adds the usual step, and a swipe leads to the next goal', async ({ page }) => {
    await page.setViewportSize(phone);
    await enter(page, everything());
    // Whatever kind of goal is open, its daily step is on the first screen above the dock.
    const [plus, dock] = [
      press(page, '+1 to Run three times a week'),
      page.getByRole('navigation', { name: /Primary|Dock|Rooms/i }).first(),
    ];
    const clear = async (step: Locator) => {
      const [box, edge] = [await step.boundingBox(), await dock.boundingBox()];
      expect((box?.y ?? 999) + (box?.height ?? 0)).toBeLessThan(edge?.y ?? 0);
    };
    for (const [id, step] of [
      ['books', press(page, '+1 to Read 24 books')],
      ['weight', page.getByLabel('Where Back to 72 kilos stands now')],
      ['lisbon', press(page, '+€50.00 to Lisbon in spring')],
    ] as const) {
      await page.goto(`/p/goals/item/${id}`);
      await expect(step).toBeVisible();
      await clear(step);
    }
    await page.goto('/p/goals');
    await turnTo(page, 'Run three times a week');
    await clear(plus);
    await expect(
      page.getByText('3 of 6 weeks inside. This week: 2 of 3 runs so far.'),
    ).toBeVisible();
    await plus.tap();
    await expect(
      page.getByText('3 of 6 weeks inside. This week: 3 of 3 runs so far.'),
    ).toBeVisible();
    await expect.poll(() => noted(page, 'runs')).toEqual([{ kind: 'add', add: 1 }]);
    await holds(page, 'Run three times a week', {
      progress: { value: 3, asOf: instant, base: 0 },
    });
    // It can be taken back with the same thumb.
    await press(page, 'Undo').tap();
    await expect(page.getByText(/This week: 2 of 3 runs so far/)).toBeVisible();
    await expect.poll(() => noted(page, 'runs')).toEqual([]);

    await swipe(page, 300, 120);
    await turnTo(page, 'Finish the thesis');
    await expect(page.getByText('2 of 6')).toBeVisible();
    // It follows Tasks, so there is nothing to press here.
    await expect(
      page.getByText(/Moves by itself from Tasks.*Last seven days: \+2 tasks/),
    ).toBeVisible();
    await expect(press(page, /^\+/)).toHaveCount(0);
    await swipe(page, 120, 300);
    await turnTo(page, 'Run three times a week');

    // A typed amount, with cents, in the currency of the goal.
    await page.goto('/p/goals/item/lisbon');
    await page.getByLabel('Another amount for Lisbon in spring').fill('12.50');
    await page.keyboard.press('Enter');
    await expect(page.getByText('€362.50 of €1,200.00.')).toBeVisible();
    await press(page, '+€50.00 to Lisbon in spring').tap();
    await expect(page.getByText('€412.50 of €1,200.00.')).toBeVisible();
    await holds(page, 'Lisbon in spring', {
      progress: { value: 41_250, asOf: instant, base: 0 },
      target: 0,
      currency: '',
    });
  });
});

test('a desk: everything by keyboard, and a review with one key for each goal', async ({
  page,
}) => {
  await page.setViewportSize(desk);
  await enter(page, everything());
  await turnTo(page, 'Run three times a week');
  await page.keyboard.press('j');
  await turnTo(page, 'Finish the thesis');
  await page.keyboard.press('ArrowRight');
  await turnTo(page, 'Back to 72 kilos');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('k');
  await turnTo(page, 'Run three times a week');
  await page.keyboard.press('t');
  for (let i = 0; i < 4; i++) await page.keyboard.press('j');
  await turnTo(page, 'Read 24 books');

  // `x` does the next milestone, `+` the usual step, `a` opens a day and a note.
  await page.keyboard.press('x');
  await expect(page.getByRole('checkbox', { name: 'Finish the long one' })).toBeChecked();
  await page.keyboard.press('+');
  await expect(page.getByText(/^12 of 24 books/)).toBeVisible();
  await page.keyboard.press('a');
  const sheet = page.getByRole('dialog', { name: 'Add progress' });
  await sheet.getByLabel('How much in books').fill('2');
  await sheet.getByLabel('Day').fill('2026-06-10');
  await sheet.getByLabel('Note').fill('On the train');
  await page.keyboard.press('Enter');
  await expect(sheet).toHaveCount(0);
  await expect(press(page, /\+2 10 Jun 2026 · On the train/)).toBeVisible();
  await expect(page.getByText(/^14 of 24 books, 3 ahead of an even pace/)).toBeVisible();

  // The one whose day has come is asked about first.
  await page.keyboard.press('r');
  await expect(page.getByText('Review · 1 of 1')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Read 24 books' })).toBeFocused();
  await expect(
    page.getByText(/Last time, on 15 May 2026: kept\. Shorter ones first/),
  ).toBeVisible();
  await page.keyboard.press('k');
  await expect(page.getByText('That was all of them.')).toBeVisible();
  await expect
    .poll(() => noted(page, 'books'))
    .toContainEqual({ kind: 'review', said: 'kept', at: 14 });
  await holds(page, 'Read 24 books', { nextReview: day('2026-07-18') });

  // The others can be looked at as well: rest, change, let go.
  await press(page, 'Look at the other 5').click();
  await expect(page.getByText('Review · 1 of 5')).toBeVisible();
  const first = await page.locator('.goal h2').innerText();
  await page.keyboard.press('r');
  await expect(page.getByText('Review · 2 of 5')).toBeVisible();
  const second = await page.locator('.goal h2').innerText();
  await page.keyboard.press('l');
  await expect(page.getByText('Review · 3 of 5')).toBeVisible();
  const third = await page.locator('.goal h2').innerText();
  await page.keyboard.press('c');
  const form = page.getByRole('dialog', { name: 'Change goal' });
  await form.getByLabel('Why it matters').fill('A reason of its own');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Review · 4 of 5')).toBeVisible();
  await page.keyboard.press('Escape');
  await turnTo(page, await page.locator('.goal h2').innerText());
  await holds(page, first, { state: 'Resting', restedOn: today });
  await holds(page, third, { body: 'A reason of its own', nextReview: day('2026-07-18') });
  await expect.poll(() => kept(page, second)).toBeUndefined();
  await tab(page, 'Resting').click();
  await expect(press(page, new RegExp(`^${first} Resting since June`))).toBeVisible();
});

test('a linked number is kept once a day, and a goal is reached with it', async ({ page }) => {
  await page.setViewportSize(desk);
  const nine = goal('nine', 'Nine chapters', {
    due: day('2026-06-30'),
    start: day('2026-04-01'),
    target: 9,
    unit: 'tasks',
    metric: { plugin: 'tasks', id: 'done', label: 'Tasks finished' },
    progress: { value: 4, asOf: '2026-05-10T10:00:00.000Z' },
  });
  await enter(page, [...everything(), nine]);
  await turnTo(page, 'Nine chapters');
  await expect(page.getByText('9 of 9 tasks')).toBeVisible();
  // Both linked goals, although only one is open. No milestone was passed and nothing is asked.
  await holds(page, 'Finish the thesis', { progress: { value: 9, asOf: instant } });
  await expect.poll(() => noted(page, 'pages')).toEqual([{ kind: 'reading', at: 9 }]);
  await page.reload();
  await expect(page.getByText('You made it.')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await noted(page, 'nine')).toEqual([{ kind: 'reading', at: 9 }]);

  await page.getByLabel('What helped, in one line').fill('Mornings');
  await press(page, 'Mark as reached').click();
  await expect(tab(page, 'Reached')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('9 tasks, in 79 days.')).toBeVisible();
  await holds(page, 'Nine chapters', {
    state: 'Reached',
    finish: { day: today, value: 9, line: 'Mornings' },
    metric: { plugin: 'tasks', id: 'done', label: 'Tasks finished' },
  });
  await expect(page.getByLabel('What helped')).toHaveValue('Mornings');
  await press(page, /^Pick it up again/).click();
  await expect(tab(page, 'Active')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await kept(page, 'Nine chapters'))?.finish).toBeUndefined();
});

test('a measure that is gone is said and never replaced', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything(), '/p/goals/item/gone');
  await expect(page.getByText('41 of 100 walks on 20 May 2026.')).toBeVisible();
  await expect(page.getByText(/does not offer “Evening walk” now/)).toBeVisible();
  const before = await kept(page, 'Walk every evening');
  await page.keyboard.press('e');
  const form = page.getByRole('dialog', { name: 'Edit goal' });
  await expect(form.getByLabel('Follows')).toHaveValue('habits walk-long-gone');
  await form.getByRole('textbox', { name: 'Goal' }).fill('Walk at dusk');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(form).toHaveCount(0);
  await turnTo(page, 'Walk at dusk');
  await holds(page, 'Walk at dusk', {
    metric: before?.metric,
    progress: before?.progress,
    target: 100,
  });

  // A new one is chosen by hand, from a list that begins with none.
  await press(page, 'Follow something else').click();
  await form.getByLabel('Follows').selectOption({ label: 'Tasks finished' });
  await expect(form.getByText('It counts something else from here on')).toBeVisible();
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/^9 of 100 tasks/)).toBeVisible();
  await press(page, 'New goal').click();
  const fresh = page.getByRole('dialog', { name: 'New goal' });
  await expect(fresh.getByLabel('Follows')).toHaveValue('');
  await fresh.getByRole('textbox', { name: 'Goal' }).fill('Something');
  await fresh.getByLabel('Target').fill('5');
  await expect(fresh.getByRole('button', { name: 'Set this goal' })).toBeDisabled();
});

test('from money to a count: it asks where it stands and mixes nothing', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything(), '/p/goals/item/lisbon');
  // The key belongs to the goal, so it works once the goal is there.
  await expect(page.getByRole('main').getByRole('button', { name: /^Edit/ }).first()).toBeVisible();
  await page.keyboard.press('e');
  const form = page.getByRole('dialog', { name: 'Edit goal' });
  await expect(form.getByLabel('Target in EUR')).toHaveValue('1200.00');
  await form.getByLabel('Counted in').selectOption('');
  await form.getByLabel('Unit', { exact: true }).fill('nights');
  await form.getByLabel('Target in nights').fill('12');
  await expect(form.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await expect(form.getByText(/stood at €350\.00/)).toBeVisible();
  await form.getByLabel('Where it stands now, in nights').fill('3');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('3 of 12 nights.')).toBeVisible();
  await press(page, '+1 to Lisbon in spring').click();
  await expect(page.getByText('4 of 12 nights.')).toBeVisible();
  await holds(page, 'Lisbon in spring', { currency: '', target: 12, unit: 'nights' });
  expect((await kept(page, 'Lisbon in spring'))?.money).toBeUndefined();
  await page.reload();
  await expect(page.getByText('4 of 12 nights.')).toBeVisible();
});

test('a goal from an earlier version: nothing is lost, and coming down is asked for', async ({
  page,
}) => {
  await page.setViewportSize(desk);
  await enter(page, [
    goal('kilos', 'Weigh 72 kilos', {
      due: day('2026-09-01'),
      start: day('2026-06-10'),
      target: 72,
      unit: 'kg',
      progress: { value: 80, asOf: '2026-06-10T10:00:00.000Z' },
      activity: { '2026-06-10': 1 },
      milestones: [{ title: 'New shoes', done: false }],
    }),
  ]);
  await expect(page.getByText(/Is it meant to come down from 80 kg to 72 kg\?/)).toBeVisible();
  await expect(page.getByText('You made it.')).toHaveCount(0);
  // What the earlier version left out is filled in once, with the number it had.
  await holds(page, 'Weigh 72 kilos', {
    progress: { value: 80, asOf: '2026-06-10T10:00:00.000Z', base: 80 },
    milestones: [{ id: 'm1', title: 'New shoes', done: false }],
  });
  await press(page, 'Yes, it comes down').click();
  await expect(page.getByText(/^80 kg, from 80 down to 72 kg/)).toBeVisible();
  await page.getByLabel('Where Weigh 72 kilos stands now').fill('79.4');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^79\.4 kg, from 80 down to 72 kg/)).toBeVisible();
  await holds(page, 'Weigh 72 kilos', {
    direction: 'down',
    from: 800,
    aim: 720,
    scale: 1,
    target: 0,
  });
});

test('milestones have a day and an order, and a line can be corrected', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything(), '/p/goals/item/books');
  await press(page, 'Change milestone Read one in French').click();
  const sheet = page.getByRole('dialog', { name: 'Milestone' });
  await sheet.getByRole('button', { name: 'Earlier in the list' }).click();
  await expect(sheet.getByText('Place 2 of 3')).toBeVisible();
  await sheet.getByLabel('By').fill('2026-08-01');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('checkbox').nth(1)).toHaveAccessibleName(
    /Read one in French By 1 Aug/,
  );
  await expect
    .poll(async () => (await kept(page, 'Read 24 books'))?.milestones.map((m) => [m.id, m.due]))
    .toEqual([
      ['a', undefined],
      ['c', '2026-08-01'],
      ['b', '2026-09-01'],
    ]);

  await press(page, /^\+1 8 Jun 2026/).click();
  const line = page.getByRole('dialog', { name: 'Correct this line' });
  await line.getByLabel('How much in books').fill('3');
  await line.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/^13 of 24 books/)).toBeVisible();
  await press(page, /^\+3 8 Jun 2026/).click();
  await line.getByRole('button', { name: 'Take it out' }).click();
  await expect(page.getByText(/^10 of 24 books/)).toBeVisible();
  await press(page, 'Undo').last().click();
  await expect(page.getByText(/^13 of 24 books/)).toBeVisible();
});

test('empty, filtered, and an address that leads nowhere', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, []);
  await page
    .getByLabel('What would you like to be true by the end of the year?')
    .fill('Speak Portuguese');
  await page.keyboard.press('Enter');
  const form = page.getByRole('dialog', { name: 'New goal' });
  await expect(form.getByRole('textbox', { name: 'Goal' })).toHaveValue('Speak Portuguese');
  await form.getByRole('button', { name: 'A number' }).click();
  await form.getByLabel('Unit', { exact: true }).fill('lessons');
  await form.getByLabel('Target in lessons').fill('30');
  await form.getByRole('button', { name: 'Set this goal' }).click();
  await turnTo(page, 'Speak Portuguese');
  // It has begun and nothing more. That is a point and no line.
  await expect(page.getByText('0 of 30 lessons, at an even pace.')).toBeVisible();
  await tab(page, 'Reached').click();
  await expect(page.getByRole('heading', { name: 'Milestones reached stay here.' })).toBeVisible();
  await tab(page, 'Overview').click();
  await page.getByLabel('Find a goal').fill('zither');
  await expect(page.getByRole('heading', { name: 'No goal has this in its name.' })).toBeVisible();
  await press(page, 'Show all of them').click();
  await expect(press(page, /^Speak Portuguese/)).toBeVisible();
  await page.goto('/p/goals/item/never-was');
  await expect(
    page.getByRole('heading', { name: 'This goal is not here any more.' }),
  ).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await press(page, 'Show the nearest goal').click();
  await turnTo(page, 'Speak Portuguese');
});

test('the overview filters by horizon, and search leads there', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything());
  await page.getByRole('combobox', { name: /^Horizon/ }).selectOption('Year');
  await expect(page.getByText('1 of 2')).toBeVisible();
  await turnTo(page, 'Back to 72 kilos');
  await page.keyboard.press('/');
  await expect(page.getByLabel('Find a goal')).toBeFocused();
  await expect(press(page, /^Read 24 books: 11 of 24 books/)).toBeVisible();
  await expect(press(page, /^Lisbon in spring/)).toHaveCount(0);
  await page.getByRole('combobox', { name: /^Horizon/ }).selectOption('');
  await press(page, /^Lisbon in spring: /).click();
  await turnTo(page, 'Lisbon in spring');
  await expect(page).toHaveURL(/goals/);
});

test('what is switched off leaves nothing behind', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything(), '/p/goals/item/books');
  await expect(page.getByRole('region', { name: 'Forecast' })).toBeVisible();
  await press(page, 'Module options').click();
  const sheet = page.getByRole('dialog');
  for (const name of ['Horizons', 'Milestones', 'Forecast', 'Reviews'])
    await sheet.getByRole('switch', { name }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Forecast' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: /^Milestones/ })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: /^Horizon/ })).toHaveCount(0);
  await expect(press(page, /^Review/)).toHaveCount(0);
  await expect(page.getByText('Year · 6 months left')).toHaveCount(0);
  await page.keyboard.press('r');
  await expect(page.getByText(/^Review · /)).toHaveCount(0);
  await page.keyboard.press('e');
  const form = page.getByRole('dialog', { name: 'Edit goal' });
  await form.getByText('Tags, links, reviews and more').click();
  await expect(form.getByRole('combobox', { name: /^Horizon/ })).toHaveCount(0);
  await expect(form.getByLabel('Look at it again')).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Milestones' })).toHaveCount(0);
  await form.getByRole('button', { name: 'Save changes' }).click();
  // Nothing that is hidden was taken away.
  const after = await kept(page, 'Read 24 books');
  expect(after?.horizon).toBe('Year');
  expect(after?.milestones).toHaveLength(3);
});

/** A goal of two people. Someone with `scope` looks at it, and Bea made it. */
const shared = (scope: string) => {
  const root = 'circles/garden/modules/goals';
  const [, row] = goal('fence', 'Paint the fence', {
    due: day('2026-07-31'),
    start: day('2026-06-01'),
    target: 40,
    unit: 'boards',
    progress: { value: 12, asOf: '2026-06-16T10:00:00.000Z', base: 0 },
    milestones: [{ id: 'a', title: 'Buy paint', done: false }],
  }) as [string, Item<Goal>];
  const mark = (add: number, by: string, on: string) => ({ kind: 'add', add, by, t: seconds(on) });
  return [
    ...(company(today) as [string, Record<string, unknown>][]).map(([path, doc]) =>
      path === `memberships/garden_${uid}`
        ? [path, { ...doc, role: 'editor', scopes: { goals: scope } }]
        : path === 'memberships/garden_Bea'
          ? [path, { ...doc, role: 'owner' }]
          : [path, doc],
    ),
    [`${root}/items/fence`, { ...row, author: 'Bea', shared: true }],
    [
      `${root}/logs/2026`,
      {
        id: '2026',
        schemaVersion: 1,
        createdAt: instant,
        updatedAt: instant,
        revision: 1,
        last: '',
        marks: {
          'fence_2026-06-14_Bea_a': mark(8, 'Bea', '2026-06-14'),
          [`fence_2026-06-15_${uid}_b`]: mark(3, uid, '2026-06-15'),
          'fence_2026-06-16_Bea_c': mark(1, 'Bea', '2026-06-16'),
        },
      },
    ],
  ] as [string, unknown][];
};
const toGarden = async (page: Page) => {
  await press(page, /Switch space/).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Garden/ })
    .click();
  await turnTo(page, 'Paint the fence');
};
test('in a circle: one total, each part as a plain list, and a contributor only adds', async ({
  page,
}) => {
  await page.setViewportSize(desk);
  await enter(page, shared('contribute'));
  await toGarden(page);
  const parts = page.getByLabel('Each person’s part');
  await expect(parts).toContainText('+9 boards on 2 days');
  await expect(parts).toContainText('+3 boards on 1 day');
  await press(page, '+1 to Paint the fence').click();
  await expect(page.getByText(/^13 of 40 boards/)).toBeVisible();
  await expect(parts).toContainText('+4 boards on 2 days');
  // The goal is Bea's. Someone who may only add changes nothing else about it.
  await expect(press(page, 'Edit')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Buy paint' })).toBeDisabled();
  await expect(press(page, /^\+8 14 Jun/)).toHaveCount(0);
  await expect(press(page, /^\+3 15 Jun/)).toBeVisible();
  const fence = (await documents(page)).find(([path]) => path.endsWith('/items/fence'))?.[1];
  expect((fence as Item<Goal>).payload.progress.value).toBe(12);
});
test('in a circle: someone who may only look finds nothing to press', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, shared('view_only'));
  await toGarden(page);
  await expect(page.getByText(/^12 of 40 boards/)).toBeVisible();
  // What was said about it waits behind its name, because it is a question of its own.
  await expect(page.getByRole('region', { name: 'Comments' })).toHaveCount(0);
  await page.getByText('Links, sharing and comments').click();
  await expect(page.getByRole('region', { name: 'Comments' })).toBeVisible();
  for (const name of ['New goal', 'Edit', '+1 to Paint the fence', 'Let it rest'])
    await expect(press(page, name)).toHaveCount(0);
  await expect(press(page, /^Review/)).toHaveCount(0);
});

test('a number that others left behind is put right by whoever may change it', async ({ page }) => {
  await page.setViewportSize(desk);
  // Eleven books are in the history. The goal itself still says nine.
  const docs = everything().map(([path, doc]) =>
    path.endsWith('/items/books')
      ? [
          path,
          {
            ...(doc as Item<Goal>),
            payload: {
              ...(doc as Item<Goal>).payload,
              progress: { value: 9, asOf: '2026-05-01T10:00:00.000Z', base: 0 },
            },
          },
        ]
      : [path, doc],
  ) as [string, unknown][];
  await enter(page, docs);
  await holds(page, 'Read 24 books', { progress: { value: 11, asOf: instant, base: 0 } });
  // It adds no line of its own.
  expect(await noted(page, 'books')).toEqual([]);
});

test('without a connection a step is there at once and still there later', async ({
  page,
  context,
}) => {
  await page.setViewportSize(phone);
  await enter(page, everything(), '/p/goals/item/books');
  await context.setOffline(true);
  await press(page, '+1 to Read 24 books').click();
  await expect(page.getByText(/^12 of 24 books/)).toBeVisible();
  await holds(page, 'Read 24 books', { progress: { value: 12, asOf: instant, base: 0 } });
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByText(/^12 of 24 books/)).toBeVisible();
});

for (const theme of ['light', 'dark'])
  for (const [name, size] of Object.entries({ phone, tablet: { width: 820, height: 1180 }, desk }))
    test(`every view is accessible, ${name} ${theme}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: theme as 'light' | 'dark' });
      await enter(page, everything(), '/p/goals', theme);
      const check = async (what: string) => {
        await expect.soft(scan(page), what).resolves.toEqual([]);
        await expect.soft(overlaps(page), what).resolves.toEqual([]);
        expect
          .soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), what)
          .toBe(true);
      };
      for (const id of ['books', 'pages', 'runs', 'gone', 'cello', 'swim']) {
        await page.goto(`/p/goals/item/${id}`);
        await expect(page.getByRole('article')).toBeVisible();
        await check(id);
      }
      for (const view of ['Resting', 'Reached', 'Overview']) {
        await tab(page, view).click();
        await check(view);
      }
      await press(page, /^Review/).click();
      await expect(page.getByRole('article')).toBeVisible();
      await check('review');
      await press(page, 'Stop here').click();
      await press(page, 'New goal').click();
      await page.getByText('Tags, links, reviews and more').click();
      await check('the form');
    });
