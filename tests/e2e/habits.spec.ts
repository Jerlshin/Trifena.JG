import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { addDaysLocalDate as add, assertLocalDate } from '@shared/dates/localDate';
import { sound } from './look';
import { company, offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
// A Thursday, in the middle of a month and of a week.
const today = assertLocalDate('2026-06-18');
const instant = new Date('2026-06-18T07:30:00.000Z');
const phone = { width: 390, height: 844 };
const laptop = { width: 1440, height: 900 };
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const main = (page: Page) => page.locator('main');
const lead = (page: Page) => page.locator('.habit-lead');

type Doc = [string, unknown];
type Fields = Record<string, unknown> & { title: string };
const meta = (id: string) => ({
  id,
  schemaVersion: 1,
  createdAt: '2026-02-01T09:00:00.000Z',
  updatedAt: '2026-02-01T09:00:00.000Z',
  revision: 1,
  deletedAt: null,
  deletedBy: null,
  purgeAfter: null,
});
/** A habit exactly as an app from before this version wrote it. Newer fields only where given. */
function habit(id: string, fields: Fields, root = `users/${uid}`, author = uid): Doc {
  return [
    `${root}/modules/habits/items/${id}`,
    {
      ...meta(id),
      author,
      shared: root.startsWith('circles'),
      cap: 'full_edit',
      payload: {
        mode: 'Binary',
        goal: 1,
        unit: '',
        steps: [],
        start: '2025-11-01',
        anchor: 'Morning',
        area: '',
        cue: '',
        schedule: 'Daily',
        days: [0, 1, 2, 3, 4, 5, 6],
        interval: 1,
        state: 'Active',
        summary: false,
        ...fields,
      },
    },
  ];
}
const kept = (id: string, value = 1, score = 1, more: object = {}) => ({
  value,
  steps: [],
  skip: false,
  note: '',
  recorded: true,
  habitId: id,
  root: `users/${uid}`,
  score,
  timezone: zone,
  ...more,
});
/** The monthly documents behind a set of days. */
function months(days: [id: string, day: string, mark: object][]): Doc[] {
  const all = new Map<string, Record<string, object>>();
  for (const [id, day, mark] of days) {
    const month = day.slice(0, 7);
    all.set(month, { ...all.get(month), [`${id}_${day}`]: mark });
  }
  return [...all].map(([month, marks]) => [
    `users/${uid}/habitRollups/${month}`,
    { ...meta(month), month, marks },
  ]);
}
const back = (n: number) => add(today, -n);
const some: Doc[] = [
  habit('walk', { title: 'Morning walk', rank: 1 }),
  habit('water', {
    title: 'Drink water',
    mode: 'Target',
    goal: 750,
    unit: 'ml',
    by: 250,
    rank: 2,
  }),
  habit('run', { title: 'Run', schedule: 'Weekly quota', interval: 3, rank: 3 }),
  habit('read', { title: 'Reading', mode: 'Target', goal: 20, unit: 'pages', anchor: 'Evening' }),
  habit('tidy', {
    title: 'Evening tidy',
    mode: 'Routine',
    steps: ['Dishes', 'Lights', 'Door'],
    anchor: 'Evening',
  }),
  ...months([
    ...Array.from({ length: 60 }, (_, i) => ['walk', back(i + 1), kept('walk')] as const)
      .filter((_, i) => i % 6 !== 4)
      .map(([id, day, mark]) => [id, day, mark] as [string, string, object]),
    ['read', back(2), kept('read', 10, 0.5, { note: 'The chapter about the sea' })],
    ['run', back(1), kept('run')],
    ['run', back(3), kept('run')],
  ]),
];
async function arrive(page: Page, docs: Doc[], size = phone, theme = 'light') {
  await page.setViewportSize(size);
  await page.clock.setFixedTime(instant);
  await page.emulateMedia({ colorScheme: theme as 'light', reducedMotion: 'reduce' });
  await offlineRates(page);
  await settle(page, docs, theme);
}
/** Everything the app keeps, by address. */
const store = (page: Page) =>
  page.evaluate(
    () =>
      Object.fromEntries(
        JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [
          string,
          unknown,
        ][],
      ) as Record<string, never>,
  );
const mark = async (page: Page, id: string, day: string) => {
  const all = (await store(page)) as Record<string, { marks: Record<string, unknown> }>;
  return all[`users/${uid}/habitRollups/${day.slice(0, 7)}`]?.marks[`${id}_${day}`];
};
const payload = async (page: Page, id: string) => {
  const all = (await store(page)) as Record<string, { payload: Record<string, unknown> }>;
  return all[`users/${uid}/modules/habits/items/${id}`]?.payload;
};

test('the daily loop on a phone: one tap for each habit, and one to take it back', async ({
  page,
}) => {
  await arrive(page, some);
  await page.goto('/p/habits');
  await expect(lead(page)).toHaveAccessibleName('0 of 5 kept. Next: Check Morning walk');
  // One tap keeps the first, and the next one moves up.
  await lead(page).click();
  await expect(lead(page)).toHaveAccessibleName('1 of 5 kept. Next: Add 250 ml to Drink water');
  await expect(button(page, 'Check Morning walk')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() => mark(page, 'walk', today))
    .toMatchObject({ score: 1, value: 1, at: '09:30' });
  // The notice says what is stored, and its button puts the day back as it was.
  await expect(page.getByRole('status').getByText('Morning walk · kept')).toBeVisible();
  await button(page, 'Undo').click();
  await expect(lead(page)).toHaveAccessibleName('0 of 5 kept. Next: Check Morning walk');
  // An amount grows by its own step.
  await button(page, 'Add 250 ml to Drink water').click();
  await button(page, 'Add 250 ml to Drink water').click();
  await expect(main(page).getByText('500 of 750 ml')).toBeVisible();
  // Two of three this week. One more, and the week asks for nothing else.
  await expect(main(page).getByText('2 of 3 this week')).toBeVisible();
  await button(page, 'Check Run').click();
  await expect(main(page).getByText('Done for this week')).toBeVisible();
  // Nothing is written where the old app kept single check-ins.
  expect(Object.keys(await store(page)).filter((path) => path.includes('/habitLogs/'))).toEqual([]);
  await sound(page);
});
test('steps, a rest and a note, and the words a finished day has', async ({ page }) => {
  await arrive(page, some);
  await page.goto('/p/habits');
  // The evening is folded in the morning, and opens with one tap.
  const evening = page.locator('summary', { hasText: 'Evening' });
  await expect(button(page, 'Check Reading')).toHaveCount(0);
  await evening.click();
  await button(page, 'Steps of Evening tidy').click();
  await button(page, 'Lights').click();
  await expect(main(page).getByText('1 of 3 steps')).toBeVisible();
  await expect.poll(() => mark(page, 'tidy', today)).toMatchObject({ steps: [1], value: 0 });

  await button(page, 'More for Reading').click();
  const sheet = page.getByRole('dialog', { name: 'Reading' });
  await sheet.getByRole('spinbutton', { name: 'pages' }).fill('12');
  await sheet.getByLabel('Private note').fill('On the train');
  await sheet.getByRole('button', { name: 'Save check-in' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(main(page).getByText('12 of 20 pages · with a note')).toBeVisible();

  for (const name of ['Morning walk', 'Drink water', 'Run', 'Reading']) {
    await button(page, `More for ${name}`).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rest day', exact: true }).click();
  }
  await expect(lead(page)).toHaveAccessibleName('0 of 1 kept, 4 resting. Next: Check Evening tidy');
  await lead(page).click();
  await expect(page.getByRole('heading', { name: 'That is today.' })).toBeVisible();
  await sound(page);
});
test('a week set right on a laptop with the keyboard alone', async ({ page }) => {
  await arrive(page, some, laptop);
  await page.goto('/p/habits');
  const cell = (name: RegExp) => page.locator('.habit-matrix').getByRole('button', { name });
  await cell(/^Morning walk, Thursday 18/).focus();
  // Five days ago is one of the open ones.
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  const saturday = cell(/^Morning walk, Saturday 13/);
  await expect(saturday).toBeFocused();
  await expect(saturday).toHaveAccessibleName('Morning walk, Saturday 13: not yet');
  await page.keyboard.press('x');
  await expect(saturday).toHaveAccessibleName('Morning walk, Saturday 13: kept');
  await expect(saturday).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('r');
  await expect(cell(/^Morning walk, Sunday 14/)).toHaveAccessibleName(
    'Morning walk, Sunday 14: resting',
  );
  await expect.poll(() => mark(page, 'walk', back(5))).toMatchObject({ score: 1 });
  await expect.poll(() => mark(page, 'walk', back(4))).toMatchObject({ score: null, skip: true });
  // One Tab stop for the whole grid.
  await expect(page.locator('.habit-matrix [tabindex="0"]')).toHaveCount(1);
  await sound(page);
});
test('a habit opened by its address: a year, its strength and its notes', async ({ page }) => {
  await arrive(page, some, laptop);
  await page.goto('/p/habits/item/walk');
  const pane = page.getByRole('region', { name: 'Morning walk' });
  await expect(pane.getByRole('heading', { name: 'Morning walk' })).toBeFocused();
  await expect(
    pane.getByText(/^Strength \d+, (up|down) \d+ in four weeks\.$/).first(),
  ).toBeVisible();
  // Fifty of the sixty days before today, counted by hand.
  await expect(pane.getByText('Kept on 50 days in 2026.').first()).toBeVisible();
  await pane.getByLabel('Year').selectOption('2025');
  await expect(pane.getByText('Kept on 0 days in 2025.').first()).toBeVisible();
  await sound(page);
  await page.keyboard.press('Escape');
  await expect(pane).toHaveCount(0);

  await page.goto('/p/habits/item/read');
  await expect(
    page
      .getByRole('region', { name: 'Reading' })
      .getByText('The chapter about the sea', { exact: true }),
  ).toBeVisible();
  await page.goto('/p/habits/item/nothing');
  await expect(page.getByText('This habit is not here any more.')).toBeVisible();
});
test('a break, and a new goal that leaves the past alone', async ({ page }) => {
  await arrive(page, some, laptop);
  await page.goto('/p/habits/item/walk');
  const pane = page.getByRole('region', { name: 'Morning walk' });
  await pane.getByRole('button', { name: 'Take a break' }).click();
  const sheet = page.getByRole('dialog', { name: 'A break for Morning walk' });
  await sheet.getByLabel('Until (optional)').fill(add(today, 4));
  await sheet.getByLabel('Reason (optional)').fill('Holiday');
  await sheet.getByRole('button', { name: 'Start the break' }).click();
  await expect(pane.getByText(/On a break until 22 Jun · Holiday/)).toBeVisible();
  await expect(lead(page)).toHaveAccessibleName(/^0 of 4 kept/);
  await pane.getByRole('button', { name: 'End the break' }).click();
  await expect(lead(page)).toHaveAccessibleName(/^0 of 5 kept/);

  await page.goto('/p/habits/item/read');
  await page.getByRole('region', { name: 'Reading' }).getByRole('button', { name: 'Edit' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit habit' });
  await editor.getByLabel('Goal for a day').fill('5');
  await expect(editor.getByText(/This counts from today/)).toBeVisible();
  await editor.getByRole('button', { name: 'Save habit' }).click();
  await expect(editor).toHaveCount(0);
  await expect
    .poll(() => payload(page, 'read'))
    .toMatchObject({
      goal: 5,
      periods: [
        { from: '2025-11-01', goal: 20 },
        { from: today, goal: 5 },
      ],
    });
  // Ten pages two days ago were half of what was wanted, and still are.
  await expect(page.locator('.habit-matrix, .habit-page').first()).toBeVisible();
  await page.goto('/p/habits');
  await expect(
    page.locator('.habit-matrix').getByRole('button', { name: /^Reading, Tuesday 16/ }),
  ).toHaveAccessibleName('Reading, Tuesday 16: 10 of 20 pages');
});
test('a break for several at once, ended by one Undo', async ({ page }) => {
  await arrive(page, some);
  await page.goto('/p/habits');
  await button(page, 'Take a break').click();
  const sheet = page.getByRole('dialog', { name: 'Take a break' });
  await sheet.getByRole('checkbox', { name: 'Reading' }).uncheck();
  await sound(page);
  await sheet.getByRole('button', { name: 'Start the break' }).click();
  await expect(lead(page)).toHaveAccessibleName('0 of 1 kept. Next: Check Reading');
  await expect.poll(() => payload(page, 'walk')).toMatchObject({ breaks: [{ from: today }] });
  await button(page, 'Undo').click();
  await expect(lead(page)).toHaveAccessibleName('0 of 5 kept. Next: Check Morning walk');
});
test('a timer keeps its time through a reload and writes once', async ({ page }) => {
  await arrive(page, [
    habit('sit', { title: 'Meditate', mode: 'Target', goal: 10, unit: 'minutes' }),
  ]);
  await page.goto('/p/habits');
  await button(page, 'More for Meditate').click();
  await button(page, 'Start a timer').click();
  await expect(page.getByRole('timer')).toHaveText('0:00');
  expect(await mark(page, 'sit', today)).toBeUndefined();
  await page.clock.setFixedTime(new Date(instant.getTime() + 12 * 60_000));
  await page.reload();
  await expect(page.getByRole('timer')).toHaveText('12:00');
  await sound(page);
  await button(page, 'Stop and add').click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await expect(main(page).getByText('12 of 10 minutes')).toBeVisible();
  await expect
    .poll(() => mark(page, 'sit', today))
    .toMatchObject({ value: 12, secs: 720, score: 1 });
});
test('an empty room, a new habit, and one that is only shown when it is switched on', async ({
  page,
}) => {
  await arrive(page, []);
  await page.goto('/p/habits');
  await expect(page.getByText('Start with a ritual you already enjoy.')).toBeVisible();
  await sound(page);
  await button(page, 'New habit').click();
  const editor = page.getByRole('dialog', { name: 'New habit' });
  await editor.getByLabel('Habit name').fill('Stretch');
  await editor.getByLabel('Schedule').selectOption('Times a month');
  await editor.getByRole('spinbutton', { name: 'Times a month' }).fill('6');
  await expect(editor.getByText(/6 times a month/)).toBeVisible();
  await sound(page);
  await editor.getByRole('button', { name: 'Save habit' }).click();
  await expect(main(page).getByText(/0 of \d this month/)).toBeVisible();
  await expect(page.locator('.habit-matrix')).toBeVisible();
  await button(page, 'Module options').click();
  await page.getByRole('switch', { name: /habit matrix/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.habit-matrix')).toHaveCount(0);
});
test('the dashboard keeps what was ticked in sight until the next ones have their turn', async ({
  page,
}) => {
  await arrive(page, some);
  await page.goto('/');
  const names = page.locator('.tracking-widget .habit-row .entry-name strong');
  await expect(names).toHaveText(['Morning walk', 'Drink water', 'Run']);
  await button(page, 'Check Morning walk').click();
  await expect(button(page, 'Check Morning walk')).toHaveAttribute('aria-pressed', 'true');
  await expect(names).toHaveText(['Morning walk', 'Drink water', 'Run']);
  // Opened again there is room for one more, so the next one comes in.
  await page.reload();
  await expect(names).toHaveText(['Drink water', 'Run', 'Reading']);
  for (let i = 0; i < 3; i++) await button(page, 'Add 250 ml to Drink water').click();
  await button(page, 'Check Run').click();
  await button(page, 'Check Reading').click();
  // One is left, and what was kept fills the other places.
  await expect(names).toHaveText(['Morning walk', 'Drink water', 'Evening tidy']);
  await expect(button(page, 'Check Morning walk')).toHaveAttribute('aria-pressed', 'true');
});
test('a file for the calendar, a habit put away and taken up again, and one by its name', async ({
  page,
}) => {
  await arrive(page, some, laptop);
  await page.goto('/p/habits/item/walk');
  const pane = page.getByRole('region', { name: 'Morning walk' });
  await pane.getByRole('button', { name: 'Put it in your calendar' }).click();
  const sheet = page.getByRole('dialog', { name: 'Put it in your calendar' });
  await expect(sheet.getByText('Trifena sends no reminders.')).toBeVisible();
  await sheet.getByLabel('Time').fill('06:45');
  await sound(page);
  const file = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Make the calendar file' }).click();
  const text = await readFile(await (await file).path(), 'utf8');
  expect(text).toContain('SUMMARY:Morning walk');
  expect(text).toMatch(/DTSTART;TZID=[^:]+:20260618T064500/);
  expect(text).toContain('RRULE:FREQ=DAILY');
  await pane.getByRole('button', { name: 'Put away' }).click();
  await expect(pane.getByText('Put away. Its history stays here.')).toBeVisible();
  await expect(lead(page)).toHaveAccessibleName(/^0 of 4 kept/);
  await pane.getByRole('button', { name: 'Take it up again' }).click();
  await expect(lead(page)).toHaveAccessibleName(/^0 of 5 kept/);
  // From anywhere, by its name.
  await page.goto('/p/notes');
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.locator('.skeleton')).toHaveCount(0);
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Jump to a module or action…').fill('Check Run');
  await page.getByRole('option', { name: 'Check Run', exact: true }).click();
  await expect.poll(() => mark(page, 'run', today)).toMatchObject({ score: 1 });
});
for (const size of [phone, laptop])
  test(`each size of the widget answers its own question, ${size.width}`, async ({ page }) => {
    await arrive(page, some, size);
    await page.goto('/');
    await button(page, 'Customize').click();
    const tile = page.locator('.tile').filter({ has: page.locator('.tracking-widget') });
    // Of the thirteen days before today none had everything, because the evening was never noted.
    const answers = {
      '1x1': ['0 of 5', 'Morning walk'],
      '2x1': ['0 of 5 kept', 'Morning walk', 'Drink water', 'Run'],
      '2x2': ['0 of 5 kept', 'Morning', 'Reading', 'Evening tidy'],
      '4x1': ['0 of the last 14 days with everything kept. Today 0 of 5.'],
      '4x2': ['0 of the last 14 days with everything kept. Today 0 of 5.'],
    };
    for (const [name, words] of Object.entries(answers)) {
      await tile.getByRole('button', { name, exact: true }).click();
      for (const word of words) await expect(tile).toContainText(word);
      await sound(page);
      if (process.env.SHOTS)
        await tile.screenshot({ path: `${process.env.SHOTS}/widget-${size.width}-${name}.png` });
    }
  });
test('days together, with one of us resting', async ({ page }) => {
  const [circle] = [
    company()
      .map(([path]) => /^circles\/[^/]+/.exec(path)?.[0])
      .find(Boolean),
  ];
  if (!circle) throw Error('no circle in the sample');
  const sum = (actor: string, day: string, done: number, total: number): Doc => [
    `${circle}/summaries/${actor}_${day}`,
    { ...meta(`${actor}_${day}`), actor, day, done, total },
  ];
  const others = company()
    .map(([path]) => new RegExp(`^memberships/${circle.slice(8)}_(.+)$`).exec(path)?.[1])
    .filter((id): id is string => !!id && id !== uid);
  await arrive(
    page,
    [
      ...company(),
      habit('pray', { title: 'Evening prayer' }, circle),
      ...[1, 2].flatMap((n) => [uid, ...others].map((who) => sum(who, back(n), 1, 1))),
      sum(uid, back(3), 1, 1),
      ...others.map((who) => sum(who, back(3), 0, 0)),
    ],
    laptop,
  );
  await page.goto('/p/habits');
  await page.keyboard.press('Alt+h');
  await button(page, /Switch space/).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /circle|family|home/i })
    .first()
    .click();
  await button(page, 'Together').click();
  // Two days everyone kept, and one on which whoever rested is not waited for.
  await expect(page.getByText('3 days together in the last 14.').first()).toBeVisible();
  await button(page, 'Cheer').click();
  await expect(button(page, 'Cheered')).toBeDisabled();
  await sound(page);
});
for (const theme of ['light', 'dark'])
  test(`every part is sound in ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await arrive(page, some, phone, theme);
    const shot = async (name: string) => {
      await sound(page);
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/${theme}-${page.viewportSize()?.width}-${name}.png`,
          fullPage: false,
        });
    };
    for (const size of [phone, { width: 820, height: 1180 }, laptop]) {
      await page.setViewportSize(size);
      await page.goto('/p/habits');
      await expect(lead(page)).toBeVisible();
      await shot('day');
      await button(page, 'Graphs').click();
      await expect(page.locator('.rhythm-report')).toBeVisible();
      await shot('graphs');
      await page.goto('/p/habits/item/walk');
      await expect(page.getByText(/^Kept on 50 days/).first()).toBeVisible();
      await shot('page');
      await page.goto('/');
      await expect(button(page, 'Open habits')).toBeVisible();
      await page.getByText('Today’s Habits & Momentum').scrollIntoViewIfNeeded();
      await shot('widget');
    }
  });
