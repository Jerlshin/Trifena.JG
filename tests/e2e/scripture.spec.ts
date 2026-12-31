import { type Item, makeItem } from '@core/data/items';
import type { Log } from '@core/data/logs';
import { expect, type Page, test } from '@playwright/test';
import { type Entry, label, type Plan, parsePassage, type Verse } from '@plugins/scripture/engine';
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
const blank = { body: '', tags: [], links: [], activity: {} };
// Every text here was made up for this test. None of it is from any Bible.
const verse = (id: string, reference: string, text: string, more: Partial<Verse> = {}) => {
  const passage = parsePassage(reference);
  if (!passage) throw Error(reference);
  return record('scripture', id, {
    ...blank,
    ...passage,
    kind: 'verse',
    title: label(passage),
    translation: 'My own notes',
    text,
    codes: [],
    activity: { '2026-06-01': 1 },
    ...more,
  });
};
const reading = (n: number, on: LocalDateString, from: string, to = from, plan?: string) => [
  `r_${uid}_${on}_n${n}`,
  { day: on, from, to, by: uid, t: 1, ...(plan ? { plan } : {}) },
];
const learning = (level: number, next: LocalDateString) => ({
  learn: true,
  memoryBy: { [uid]: { level, next, last: day('2026-06-01'), reviews: level } },
});
const everything = (): [string, unknown][] => [
  record('scripture', 'luke', {
    ...blank,
    kind: 'plan',
    title: 'Slowly through Luke',
    canon: 73,
    books: ['LUK'],
    days: 24,
    start: day('2026-06-01'),
    done: 8,
    read: 8,
    activity: Object.fromEntries(
      [1, 2, 4, 7, 9, 12, 15, 16].map((n) => [add(day('2026-06-01'), n), 1]),
    ),
    soon: '1970-01-01',
  }),
  record('scripture', 'psalms', {
    ...blank,
    kind: 'plan',
    title: 'Psalms, unhurried',
    canon: 73,
    books: ['PSA'],
    days: 75,
    start: day('2026-03-01'),
    done: 20,
    paused: true,
  }),
  verse('rom', 'Rom 8:28', 'These are words somebody typed for a test, long enough to break.', {
    tags: ['hope'],
    codes: ['Jer 29:11'],
    why: { 'Jer 29:11': 'the same promise, earlier' },
    reflections: [{ id: 'r1', day: day('2026-06-03'), text: 'Read it **slowly** today.', by: uid }],
    ...learning(3, today),
  }),
  verse('rom2', 'Rom 8:1-2', 'A first line of made-up words.', { tags: ['hope'] }),
  verse(
    'greek',
    'John 1:1',
    'λόγια που έγραψα εγώ, για δοκιμή, με ώρα',
    learning(5, add(today, 9)),
  ),
  verse('tamil', 'Ps 121:1', 'நான் எழுதிய சில சொற்கள், சோதனைக்காக', learning(7, add(today, 40))),
  verse('bare', 'Phil 4:6-7', ''),
  record('scripture', 'anna', {
    ...blank,
    kind: 'prayer',
    title: 'For Anna',
    status: 'Active',
    every: { n: 1, unit: 'week', days: [3] },
    since: day('2026-06-04'),
    updates: [{ id: 'u', day: day('2026-06-10'), text: 'Her first week is done' }],
    activity: { '2026-06-02': 1 },
    soon: today,
  }),
  record('scripture', 'job', {
    ...blank,
    kind: 'prayer',
    title: 'For a new start',
    status: 'Answered',
    answeredOn: day('2026-05-30'),
    answer: 'It came in May.',
    activity: { '2026-02-01': 1 },
  }),
  record('notes', 'talk', {
    title: 'Sunday talk',
    body: 'About Rom 8:18-30 and patience.',
    folder: '',
    pinned: false,
    tags: [],
    links: [],
    activity: {},
  }),
  [
    `${mine}/scripture/logs/2026`,
    {
      id: '2026',
      schemaVersion: 1,
      createdAt: instant,
      updatedAt: instant,
      revision: 1,
      last: '',
      marks: Object.fromEntries([
        reading(1, day('2026-06-16'), 'luk.7', 'luk.7', 'luke'),
        reading(2, day('2026-06-17'), 'luk.8', 'luk.8', 'luke'),
        reading(3, day('2026-06-11'), 'mrk.1', 'mrk.3'),
        reading(4, day('2026-06-03'), 'rom.8'),
      ]),
    },
  ],
];
async function enter(
  page: Page,
  docs: [string, unknown][],
  path = '/p/scripture',
  theme = 'light',
) {
  await page.clock.setFixedTime(new Date(instant));
  await offlineRates(page);
  await settle(page, docs, theme);
  await page.goto(path);
  await expect(page.locator('h1').first()).toHaveText('Scripture');
}
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (page: Page, name: string) =>
  page.locator('.codex-bar .tabs').getByRole('button', { name, exact: true });
const documents = (page: Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, unknown][],
  );
/** What is really kept, without what lies in the bin. */
const kept = async <T extends Entry>(page: Page, title: string) =>
  (await documents(page))
    .filter(([path]) => path.includes('/modules/scripture/items/'))
    .map(([, row]) => row as Item<T>)
    .find((row) => !row.deletedAt && row.payload.title === title)?.payload;
const holds = <T extends Entry>(page: Page, title: string, wanted: Partial<T>) =>
  expect.poll(() => kept<T>(page, title)).toMatchObject(wanted);
/** The readings noted today. */
const noted = async (page: Page) =>
  (await documents(page))
    .filter(([path]) => path.includes('/modules/scripture/logs/'))
    .flatMap(([, log]) => Object.entries((log as Log<{ from?: string }>).marks))
    .filter(([key, mark]) => key.startsWith(`r_${uid}_${today}_`) && !mark.gone)
    .map(([, mark]) => mark.from);
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('a phone: one tap finishes the portion, and one takes it back', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, everything());
  const next = page.getByRole('region', { name: 'Your next reading' });
  const done = next.getByRole('button', { name: 'Done' });
  await expect(next).toContainText('Luke 9');
  // The portion and its button stand on the first screen, above the dock.
  const dock = page.getByRole('navigation', { name: /Primary|Dock|Rooms/i }).first();
  const [box, edge] = [await done.boundingBox(), await dock.boundingBox()];
  expect((box?.y ?? 999) + (box?.height ?? 0)).toBeLessThan(edge?.y ?? 0);
  await done.click();
  await expect(next).toContainText('Luke 10');
  await holds<Plan>(page, 'Slowly through Luke', { done: 9, read: 9 });
  await expect.poll(() => noted(page)).toEqual(['luk.9']);
  await press(page, 'Undo').click();
  await expect(next).toContainText('Luke 9');
  await holds<Plan>(page, 'Slowly through Luke', { done: 8, read: 8 });
  await expect.poll(() => noted(page)).toEqual([]);
  // A second tap a day later still works after everything is closed and opened again.
  await done.click();
  await page.reload();
  await expect(next).toContainText('Luke 10');
});

test('a phone: a verse is practised word by word, and nothing on the page moves', async ({
  page,
}) => {
  await page.setViewportSize(phone);
  await enter(page, everything());
  await tab(page, 'Memory').click();
  await expect(page.getByText('One to say today, two resting.')).toBeVisible();
  await press(page, 'Practise one verse').click();
  const words = page.locator('.recall-text');
  const before = await words.boundingBox();
  // Twelve words, and a word of one letter has nothing to hide.
  await expect(page.locator('.cloze')).toHaveCount(11);
  await press(page, 'Next word').click();
  await expect(page.locator('.cloze')).toHaveCount(10);
  await press(page, 'Show it all').click();
  await expect(page.locator('.cloze')).toHaveCount(0);
  expect((await words.boundingBox())?.height).toBe(before?.height);
  await press(page, 'I knew it').click();
  await expect(page.getByText('Nothing to say today, three resting.')).toBeVisible();
  // Due on its day after a pause of four days, known on the eighteenth: seventeen days survived.
  await expect
    .poll(async () => (await kept<Verse>(page, 'Romans 8:28'))?.memoryBy?.[uid])
    .toMatchObject({ last: today, reviews: 4 });
  // Extra practice changes nothing.
  const all = JSON.stringify(await documents(page));
  await press(page, 'Practise anyway').click();
  await press(page, 'Where is it?').click();
  await page.getByLabel('Where is it?').fill('Rom 8:28');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/just as you wrote|you wrote Rom 8:28/)).toBeVisible();
  await press(page, 'Next verse').click();
  await press(page, 'Close practice').click();
  expect(JSON.stringify(await documents(page))).toBe(all);
});

test('a desk: everything about one passage, by keyboard', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything());
  const find = page.getByLabel('Open a passage');
  await find.fill('Rom 8');
  await find.press('Enter');
  await expect(page.getByRole('heading', { name: 'Romans 8', exact: true })).toBeFocused();
  await expect(page.getByText('2 kept verses · Last read Wed 3 Jun')).toBeVisible();
  const rows = page.getByRole('list', { name: 'Kept from Romans 8' }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('Read it slowly today.');
  // The note stands level with its verse.
  const [words, note] = [rows.nth(1).locator('.passage'), rows.nth(1).locator('.margin-notes')];
  const [a, b] = [await words.boundingBox(), await note.boundingBox()];
  expect(Math.abs((a?.y ?? 0) - (b?.y ?? 99))).toBeLessThan(8);
  expect(b?.x ?? 0).toBeGreaterThan((a?.x ?? 0) + (a?.width ?? 0) - 1);
  await expect(page.getByRole('region', { name: 'Cross-references' })).toContainText(
    'the same promise, earlier',
  );
  const look = press(page, 'Look in your notes and journal');
  if (await look.isVisible()) await look.press('Enter');
  await expect(page.getByRole('region', { name: 'Where you wrote about it' })).toContainText(
    'Sunday talk',
  );
  await press(page, 'Jer 29:11').press('Enter');
  await expect(page.getByRole('heading', { name: 'Jeremiah 29:11' })).toBeFocused();
  await expect(page.getByText(/Nothing kept here yet/)).toHaveCount(0);
  await press(page, 'Next chapter').press('Enter');
  await expect(page.getByRole('heading', { name: 'Jeremiah 30' })).toBeFocused();
  await expect(page.getByText(/Nothing kept here yet/)).toBeVisible();
  await press(page, 'Note as read today').press('Enter');
  await expect.poll(() => noted(page)).toEqual(['jer.30']);
  await press(page, 'Back').press('Enter');

  // One line from anywhere.
  await tab(page, 'Verses').press('Enter');
  await page.getByLabel(/Search verses/).fill('typed for a test');
  await expect(page.locator('.library button')).toHaveCount(1);
  await page.getByLabel(/Search verses/).fill('nothing like this');
  await expect(page.getByRole('heading', { name: 'No verses match that filter.' })).toBeVisible();
});

test('a plan is changed, left at rest and stepped back', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything());
  await expect(page.getByText(/At your pace the last day is around/)).toBeVisible();
  await press(page, 'Edit Slowly through Luke').click();
  const sheet = page.getByRole('dialog', { name: 'Edit reading plan' });
  await sheet.getByLabel('Continue with').selectOption({ label: 'Luke 12' });
  await press(page, 'Save plan').click();
  await expect(sheet).toHaveCount(0);
  await holds<Plan>(page, 'Slowly through Luke', { done: 11, read: 11 });
  await press(page, 'Step back in Slowly through Luke').click();
  await holds<Plan>(page, 'Slowly through Luke', { done: 10, read: 10 });
  await press(page, 'Pause Slowly through Luke').click();
  await expect(page.getByText('Resting. Your place is kept.')).toHaveCount(2);
  await expect(page.getByRole('region', { name: 'Your next reading' })).toHaveCount(0);
  await press(page, 'New reading plan').click();
  const form = page.getByRole('dialog', { name: 'New reading plan' });
  await form.getByRole('button', { name: 'Proverbs, one a day' }).click();
  await expect(
    form.getByText('Starts with Proverbs 1, then Proverbs 2. 31 readings in all.'),
  ).toBeVisible();
  await form.getByRole('button', { name: 'Begin', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Your next reading' })).toContainText('Proverbs 1');
});

test('a prayer has its days, its updates and an answer', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, everything(), '/p/scripture/item/anna');
  const sheet = page.getByRole('dialog', { name: 'For Anna' });
  await expect(sheet).toContainText('next today');
  await sheet.getByLabel('Add an update').fill('She called');
  await page.keyboard.press('Enter');
  await expect(sheet).toContainText('She called');
  await sheet.getByRole('button', { name: 'This was answered' }).click();
  await sheet.getByLabel('How was it answered?').fill('She is at home there');
  await sheet.getByRole('button', { name: 'Keep as answered' }).click();
  await expect(sheet).toContainText('Answered Thu 18 Jun');
  await sheet.getByRole('button', { name: 'Close for anna' }).click();
  await press(page, 'Answered (2)').click();
  await expect(press(page, /^For Anna She is at home there/)).toBeVisible();
});

test('in a circle everyone reads at their own place, on the card and in the room', async ({
  page,
}) => {
  await page.setViewportSize(desk);
  const root = 'circles/garden/modules/scripture';
  const docs: [string, unknown][] = [
    ...company(today),
    [
      `${root}/items/acts`,
      {
        ...makeItem('Bea', {
          ...blank,
          kind: 'plan',
          title: 'Acts together',
          canon: 73,
          books: ['ACT'],
          days: 28,
          start: day('2026-06-01'),
          done: 5,
          membersDone: { Bea: 5 },
          soon: '1970-01-01',
        }),
        id: 'acts',
        shared: true,
        revision: 1,
        createdAt: instant,
        updatedAt: instant,
      },
    ],
  ];
  await enter(page, docs);
  await page.goto('/connections');
  await press(page, 'Open circle').click();
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Jump to a module or action…').fill('scripture');
  await page
    .getByRole('option', { name: /Scripture/ })
    .first()
    .click();
  const next = page.getByRole('region', { name: 'Your next reading' });
  await expect(next).toContainText('Acts 1');
  await next.getByRole('button', { name: 'Done' }).click();
  await expect(next).toContainText('Acts 2');
  const plan = page.locator('.plan').first();
  await expect(plan.getByRole('progressbar', { name: 'You' })).toBeVisible();
  await expect(plan).toContainText('1 of 28');
  await expect(plan).toContainText('5 of 28');
  await holds<Plan>(page, 'Acts together', { done: 5, membersDone: { Bea: 5, [uid]: 1 } });
  await expect.poll(() => noted(page)).toEqual(['act.1']);
});

test('an address opens what it names, or says that it is gone', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything(), '/p/scripture/item/rom');
  await expect(page.getByRole('heading', { name: 'Romans 8:28' })).toBeVisible();
  await page.goto('/p/scripture/item/psalms');
  await expect(tab(page, 'Reading')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.plan').first()).toContainText('Psalms, unhurried');
  await page.goto('/p/scripture/item/nowhere');
  await expect(page.getByText(/What this link led to is not here any more/)).toBeVisible();
});

test('an empty desk invites, and nothing is asked of anybody else', async ({ page }) => {
  await page.setViewportSize(phone);
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).host));
  await enter(page, []);
  await expect(page.getByText('Keep the first verse that stayed with you.')).toBeVisible();
  await tab(page, 'Reading').click();
  await expect(page.getByText('Read at your own pace.')).toBeVisible();
  await expect(page.getByText('Every book is still closed. Open any of them.')).toBeVisible();
  for (const name of ['Memory', 'Prayers']) {
    await tab(page, name).click();
    expect(await scan(page)).toEqual([]);
  }
  await press(page, 'Keep a verse').first().click();
  const sheet = page.getByRole('dialog', { name: 'Keep a verse' });
  await sheet.getByLabel('Type a reference').fill('Jude 5');
  await press(page, 'Keep Jude 5').click();
  await holds<Verse>(page, 'Jude 5', { chapter: 1, verse: 5, text: '' });
  expect([...new Set(asked)].filter((h) => !/^(localhost|127\.0\.0\.1)/.test(h) && h)).toEqual([]);
});

for (const theme of ['light', 'dark'] as const)
  test(`every page is sound in ${theme}`, async ({ page }) => {
    test.slow();
    await page.setViewportSize(desk);
    await enter(page, everything(), '/p/scripture', theme);
    for (const [name, size] of Object.entries({
      desk,
      tablet: { width: 820, height: 1180 },
      phone,
    })) {
      await page.setViewportSize(size);
      const look = async (where: string) => {
        await page.evaluate(() => document.fonts.ready);
        if (process.env.LOOK)
          await page.screenshot({
            path: `${process.env.LOOK}/scripture-${theme}-${name}-${where}.png`,
            fullPage: true,
          });
        expect(await scan(page), `${name} ${where}`).toEqual([]);
        expect(await overlaps(page), `${name} ${where}`).toEqual([]);
        expect(await fits(page), `${name} ${where}`).toBe(true);
      };
      for (const at of ['Reading', 'Verses', 'Memory', 'Prayers']) {
        await tab(page, at).click();
        await look(at);
      }
      await tab(page, 'Memory').click();
      await press(page, /^Practise/)
        .first()
        .click();
      await look('practice');
      await press(page, 'Type it').click();
      await press(page, 'Close practice').click();
      await tab(page, 'Reading').click();
      await page.getByLabel('Open a passage').fill('Rom 8');
      await page.keyboard.press('Enter');
      await look('passage');
      await press(page, 'Back').click();
    }
  });
