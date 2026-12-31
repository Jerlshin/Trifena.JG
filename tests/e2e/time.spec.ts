import { type Item, makeItem } from '@core/data/items';
import { expect, type Page, test } from '@playwright/test';
import type { RhythmEntry } from '@plugins/rhythm/engine';
import { addDaysLocalDate as add, assertLocalDate as day } from '@shared/dates/localDate';
import { company } from '../life';
import { overlaps, scan } from './look';
import { offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
// A Thursday, twenty minutes to ten in Berlin.
const today = day('2026-06-18');
const instant = '2026-06-18T07:40:00.000Z';
const phone = { width: 390, height: 844 };
const desk = { width: 1440, height: 900 };

const blank = { body: '', tags: [], links: [], activity: {} };
const mine = `users/${uid}/modules`;
const record = (plugin: string, id: string, payload: object): [string, unknown] => [
  `${mine}/${plugin}/items/${id}`,
  { ...makeItem(uid, payload), id, revision: 1, createdAt: instant, updatedAt: instant },
];
const event = (id: string, title: string, inDays: number, more: Partial<RhythmEntry> = {}) =>
  record('rhythm', id, { ...blank, kind: 'event', title, date: add(today, inDays), ...more });
const days = () => [
  event('dentist', 'Dentist', 1, {
    time: '09:00',
    end: '10:00',
    durationMins: 60,
    place: 'Elm St',
  }),
  event('draft', 'Write the draft', 1, {
    kind: 'timeblock',
    time: '09:30',
    end: '11:00',
    durationMins: 90,
    tags: ['work'],
  }),
  event('choir', 'Choir', 0, {
    time: '19:00',
    end: '21:00',
    durationMins: 120,
    every: { n: 1, unit: 'week' },
    tags: ['music'],
  }),
  event('kyoto', 'Kyoto', 132, { kind: 'countdown' }),
  event('exam', 'Statistics exam', 23, { kind: 'countdown' }),
  // As the first version wrote it: no end, no zone, one switch for every year.
  event('old', 'Harvest day', -300, { repeatYearly: true, time: '08:00' }),
  record('tasks', 'report', {
    ...blank,
    title: 'Send the report',
    due: add(today, 2),
    stage: 'Next',
    priority: 'High',
    energy: 'Deep Focus',
    subtasks: [],
  }),
];
async function enter(page: Page, docs: [string, unknown][], path = '/p/rhythm', theme = 'light') {
  await page.clock.setFixedTime(new Date(instant));
  await offlineRates(page);
  await settle(page, docs, theme);
  await page.goto(path);
  // An open record hides the page behind it from assistive technology, so not by its role.
  await expect(page.locator('h1').first()).toHaveText('Time');
}
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (page: Page, name: string) => page.locator('.tabs').getByRole('button', { name });
/** What is really kept, without what lies in the bin. */
const kept = async (page: Page) => {
  const all = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, unknown][],
  );
  return all
    .filter(([path]) => path.includes('/modules/rhythm/items/'))
    .map(([, row]) => row as Item<RhythmEntry>)
    .filter((row) => !row.deletedAt);
};
const named = async (page: Page, title: string) =>
  (await kept(page)).filter((r) => r.payload.title === title).map((r) => r.payload);
/** The sandbox writes a moment after the screen has changed. */
const holds = (page: Page, title: string, wanted: Partial<RhythmEntry>) =>
  expect.poll(async () => (await named(page, title)).at(-1)).toMatchObject(wanted);

test('a phone: what is next, one line for an event, and a free hour', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, days());
  await expect(tab(page, 'Agenda')).toHaveAttribute('aria-pressed', 'true');
  await expect(press(page, /^Next · in 9 h 20 min Choir/)).toBeVisible();

  // One tap, one line, one press of the return key.
  const line = page.getByLabel('Write an event in one line');
  await line.tap().catch(() => line.click());
  await line.fill('lunch with Sam tomorrow 12:30');
  await expect(page.getByText(/12:30/).first()).toBeVisible();
  await line.press('Enter');
  await expect(line).toHaveValue('');
  await holds(page, 'lunch with Sam', { kind: 'event', date: '2026-06-19', time: '12:30' });

  // Two taps and a name: the hour is filled in.
  await press(page, 'Free 13:30–20:00. Add something').click();
  const sheet = page.getByRole('dialog', { name: 'New event' });
  await expect(sheet.getByLabel('Starts')).toHaveValue('13:30');
  await expect(sheet.getByLabel('Ends')).toHaveValue('14:30');
  await sheet.getByLabel('Title').fill('Walk by the river');
  await sheet.getByRole('button', { name: 'Save event' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(press(page, /^13:30–14:30 1 h Walk by the river/)).toBeVisible();
  await holds(page, 'Walk by the river', { date: '2026-06-19', time: '13:30', end: '14:30' });
});

test('a phone: the month as dots above the day', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, days());
  await tab(page, 'Month').click();
  const month = page.getByRole('grid', { name: 'June 2026' });
  await month.getByText('19', { exact: true }).click();
  const list = page.getByRole('region', { name: 'Friday 19 June' });
  await expect(list.getByRole('button', { name: /^09:00–10:00/ })).toContainText(
    'Overlaps with Write the draft',
  );
  await month.locator('[tabindex="0"]').focus();
  await page.keyboard.press('PageDown');
  await expect(page.getByRole('heading', { name: 'July 2026' })).toBeVisible();
  await expect(page.locator('[data-day="2026-07-19"]')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a laptop: a week planned with the keyboard alone', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, days());
  await expect(tab(page, 'Week')).toHaveAttribute('aria-pressed', 'true');
  const block = (name: RegExp) => page.locator('[data-block]').filter({ hasText: name });

  // From now to Saturday noon, then an hour and a half drawn with Shift.
  await page.locator('.week [data-cell][tabindex="0"]').first().focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.down('Shift');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.up('Shift');
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'New event' });
  await expect(sheet.getByLabel('Day', { exact: true })).toHaveValue('2026-06-20');
  await expect(sheet.getByLabel('Starts')).toHaveValue('12:00');
  await expect(sheet.getByLabel('Ends')).toHaveValue('13:30');
  await sheet.getByLabel('Title').fill('Market');
  await page.keyboard.press('Enter');
  await expect(sheet).toHaveCount(0);
  await holds(page, 'Market', { date: '2026-06-20', time: '12:00', durationMins: 90 });

  // Lifted, carried a day on and a quarter down, put down, then made longer.
  await block(/Market/).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await holds(page, 'Market', { date: '2026-06-21', time: '12:15', end: '13:45' });
  await expect(block(/Market/)).toBeFocused();
  await page.keyboard.press('Shift+ArrowDown');
  await holds(page, 'Market', { date: '2026-06-21', time: '12:15', end: '14:00' });

  // One evening of a series moves alone, and the keyboard stays with it.
  await block(/Choir/).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(page.getByText('Choir moved, only this time')).toBeVisible();
  await expect.poll(async () => (await named(page, 'Choir')).length).toBe(2);
  const [series, one] = await named(page, 'Choir');
  expect(series).toMatchObject({ date: '2026-06-18', skip: ['2026-06-18'] });
  expect(one).toMatchObject({ date: '2026-06-19', time: '19:00', end: '21:00' });
  expect(one?.every).toBeUndefined();
  await expect(block(/Choir/)).toBeFocused();
  await press(page, 'Undo').last().click();
  await expect.poll(async () => (await named(page, 'Choir')).length).toBe(1);
});

test('a laptop: drawing, dragging and a task that gets its hours', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, days());
  const cell = (time: string, column: number) =>
    page
      .locator('.week tbody tr')
      .filter({ has: page.getByRole('rowheader', { name: time, exact: true }) })
      .locator('td')
      .nth(column);
  const middle = async (at: ReturnType<typeof cell>, down = 0.5) => {
    const box = await at.boundingBox();
    if (!box) throw new Error('not drawn');
    return [box.x + box.width / 2, box.y + box.height * down] as const;
  };
  await cell('15:00', 5).scrollIntoViewIfNeeded();
  await page.mouse.move(...(await middle(cell('14:00', 5), 0.1)));
  await page.mouse.down();
  await page.mouse.move(...(await middle(cell('15:30', 5), 0.05)), { steps: 6 });
  await page.mouse.up();
  const sheet = page.getByRole('dialog', { name: 'New event' });
  await expect(sheet.getByLabel('Starts')).toHaveValue('14:00');
  await expect(sheet.getByLabel('Ends')).toHaveValue('15:30');
  await sheet.getByLabel('Title').fill('Garden');
  await sheet.getByRole('button', { name: 'Save event' }).click();
  await holds(page, 'Garden', { date: '2026-06-20', time: '14:00' });

  // Dragged two hours up, to the quarter it lands on.
  const garden = page.locator('[data-block]').filter({ hasText: 'Garden' });
  const from = await garden.boundingBox();
  if (!from) throw new Error('not drawn');
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 20 - 96, { steps: 6 });
  await page.mouse.up();
  await holds(page, 'Garden', { date: '2026-06-20', time: '12:00', end: '13:30' });

  // A task from the list beside becomes a block that leads back to it.
  const plan = page.getByRole('region', { name: 'To plan' });
  await expect(plan.getByText('due Sat 20 · length open')).toBeVisible();
  await plan
    .getByRole('listitem')
    .filter({ hasText: 'Send the report' })
    .dragTo(cell('16:00', 5), {
      targetPosition: { x: 30, y: 2 },
    });
  await holds(page, 'Send the report', {
    kind: 'timeblock',
    date: '2026-06-20',
    time: '16:00',
    durationMins: 30,
  });
  const [made] = await named(page, 'Send the report');
  expect(made?.links).toMatchObject([{ targetPlugin: 'tasks', targetId: 'report' }]);
  await expect(plan.getByText('Planned Sat 16:00')).toBeVisible();

  // The same without a mouse. The next stretch with room begins a little after now.
  await plan.getByRole('button', { name: 'Plan Send the report' }).click();
  await expect(sheet.getByLabel('Starts')).toHaveValue('09:45');
  await expect(sheet.getByLabel('Title')).toHaveValue('Send the report');
});

test('one occurrence, this and later, or all of them', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, days(), '/p/rhythm/item/choir');
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Choir' })).toBeVisible();
  await expect(sheet.getByText('Every week')).toBeVisible();
  await page.goto('/p/rhythm');
  await tab(page, 'Agenda').click();
  // The third evening, two weeks on.
  await press(page, /19:00–21:00 2 h Choir/)
    .nth(2)
    .click();
  await sheet.getByRole('button', { name: 'Edit', exact: true }).click();
  await sheet.getByRole('button', { name: 'This and later' }).click();
  await expect(sheet.getByLabel('Day', { exact: true })).toHaveValue('2026-07-02');
  await sheet.getByLabel('Starts').fill('18:00');
  await sheet.getByRole('button', { name: 'Save event' }).click();
  await expect.poll(async () => (await named(page, 'Choir')).length).toBe(2);
  const [before, after] = await named(page, 'Choir');
  expect(before).toMatchObject({ every: { n: 1, unit: 'week', until: '2026-07-01' } });
  expect(before?.time).toBe('19:00');
  expect(after).toMatchObject({ date: '2026-07-02', time: '18:00', every: { n: 1, unit: 'week' } });
});

test('an entry of the first version opens and keeps what it had', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, days(), '/p/rhythm/item/old');
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Edit', exact: true }).click();
  await sheet.getByRole('button', { name: 'All of them' }).click();
  await sheet.getByLabel('Title').fill('Harvest festival');
  await sheet.getByRole('button', { name: 'Save event' }).click();
  await holds(page, 'Harvest festival', {
    date: add(today, -300),
    time: '08:00',
    repeatYearly: true,
    kind: 'event',
  });
  const [e] = await named(page, 'Harvest festival');
  expect([e?.tz, e?.own, e?.end]).toEqual([undefined, undefined, undefined]);
});

test('an empty week, a calendar file twice, and what a filter leaves over', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, []);
  await expect(page.getByRole('heading', { name: 'An open week.' })).toBeVisible();
  await press(page, 'Import a calendar file').click();
  const sheet = page.getByRole('dialog');
  const file = (title: string) => ({
    name: 'club.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Club//EN',
        'BEGIN:VEVENT',
        'UID:training@club.example',
        'DTSTAMP:20260601T080000Z',
        'DTSTART;TZID=America/New_York:20260619T090000',
        'DTEND;TZID=America/New_York:20260619T100000',
        `SUMMARY:${title}`,
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:hourly@club.example',
        'DTSTAMP:20260601T080000Z',
        'DTSTART:20260620T080000Z',
        'DTEND:20260620T083000Z',
        'RRULE:FREQ=HOURLY;COUNT=4',
        'SUMMARY:Water the pitch',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
    ),
  });
  await sheet.locator('input[type=file]').setInputFiles(file('Training'));
  await expect(sheet.getByText('1 new, 0 changed, 0 unchanged, 1 not readable')).toBeVisible();
  await expect(sheet.getByText('Water the pitch')).toBeVisible();
  await sheet.getByLabel('Only 2026-06-20').check();
  await sheet.getByRole('button', { name: 'Import 2' }).click();
  await sheet.getByRole('button', { name: 'Done' }).click();
  // Nine in New York is three in the afternoon here.
  await expect(press(page, /^15:00–16:00 1 h Training/)).toContainText('09:00 in New York');
  await expect.poll(async () => (await kept(page)).length).toBe(2);

  await page.locator('summary').filter({ hasText: 'Find and filter' }).click();
  await page.getByLabel('Find in Time').fill('pitch');
  await expect(page.getByText('1 of 2 entries')).toBeVisible();
  await page.getByLabel('Find in Time').fill('piano');
  await expect(page.getByText('Nothing in Time says “piano”.')).toBeVisible();
  await press(page, 'Show everything').click();

  await press(page, 'Import .ics').click();
  await sheet.locator('input[type=file]').setInputFiles(file('Training at the lake'));
  await expect(sheet.getByText('0 new, 1 changed, 0 unchanged')).toBeVisible();
  await sheet.getByRole('button', { name: 'Import 1' }).click();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await holds(page, 'Training at the lake', { uid: 'training@club.example' });
  await expect.poll(async () => (await kept(page)).length).toBe(2);
});

test('what is switched off leaves no trace', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, days());
  await expect(tab(page, 'Countdowns')).toBeVisible();
  await press(page, 'Module options').click();
  const sheet = page.getByRole('dialog');
  const on = sheet.getByRole('switch', { checked: true });
  for (let left = await on.count(); left > 0; left--) {
    await on.first().click();
    await expect(on).toHaveCount(left - 1);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.tabs')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Time', exact: true })).toBeVisible();
  await expect(press(page, /Choir/).first()).toBeVisible();
  for (const gone of ['Write the draft', 'Kyoto', 'Statistics exam', 'Send the report', '.ics'])
    await expect(page.locator('main').getByText(gone), gone).toHaveCount(0);
  await press(page, 'New event').first().click();
  await expect(sheet.getByRole('button', { name: 'Countdown' })).toHaveCount(0);
  expect(await kept(page)).toHaveLength(6);
});

test('someone with totals only learns how many, and nothing else', async ({ page }) => {
  await page.setViewportSize(phone);
  const docs = (company(today) as [string, Record<string, unknown>][]).map(([path, row]) =>
    path === `memberships/garden_${uid}`
      ? [path, { ...row, role: 'viewer', scopes: { rhythm: 'summary_only' } }]
      : path === 'memberships/garden_Bea'
        ? [path, { ...row, role: 'owner', scopes: { rhythm: 'full_edit' } }]
        : [path, row],
  ) as [string, unknown][];
  const total = (on: string, count: number): [string, unknown] => [
    `circles/garden/modules/rhythm/summaries/Bea_${on}`,
    {
      id: `Bea_${on}`,
      schemaVersion: 1,
      createdAt: instant,
      updatedAt: instant,
      revision: 1,
      actor: 'Bea',
      day: on,
      done: count,
      total: 9,
    },
  ];
  await enter(page, [...docs, total('2026-06-16', 2), total('2026-06-17', 1)]);
  await press(page, /Switch space/).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Garden/ })
    .click();
  await expect(page.getByRole('row', { name: /^Mon 15 Jun 3 2/ })).toBeVisible();
  await expect(press(page, 'New event')).toHaveCount(0);
  await expect(page.getByLabel('Write an event in one line')).toHaveCount(0);
});

for (const theme of ['light', 'dark'])
  for (const [name, size] of Object.entries({ phone, tablet: { width: 820, height: 1180 }, desk }))
    test(`every view is accessible, ${name} ${theme}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: theme as 'light' | 'dark' });
      await enter(page, days(), '/p/rhythm', theme);
      for (const view of ['Agenda', 'Week', 'Month', 'Quarter', 'Countdowns']) {
        await tab(page, view).click();
        await expect(tab(page, view)).toHaveAttribute('aria-pressed', 'true');
        await expect.soft(scan(page), view).resolves.toEqual([]);
        await expect.soft(overlaps(page), view).resolves.toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          view,
        ).toBe(true);
      }
      await expect(page.getByText('Kyoto in 132 days, 19 weeks.')).toBeVisible();
      await press(page, /Statistics exam/)
        .first()
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect.soft(scan(page), 'an entry').resolves.toEqual([]);
      await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
      await expect.soft(scan(page), 'the form').resolves.toEqual([]);
    });
