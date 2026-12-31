import { type Item, makeItem } from '@core/data/items';
import type { Log } from '@core/data/logs';
import { expect, type Page, test } from '@playwright/test';
import { blank, type DecisionEntry, type Happened, happenedWords } from '@plugins/decisions/engine';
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

const mine = `users/${uid}/modules`;
const row = (id: string, payload: object, root = mine, author = uid): [string, unknown] => [
  `${root}/decisions/items/${id}`,
  {
    ...makeItem(author, payload),
    id,
    shared: root !== mine,
    revision: 1,
    createdAt: instant,
    updatedAt: instant,
  },
];
const entry = (id: string, more: Partial<DecisionEntry>) => row(id, blank({ title: id, ...more }));
/** Ten decisions with a number, for the graphs. At 80% it happened six of nine times. */
const past = (['yes', 'yes', 'yes', 'yes', 'yes', 'yes', 'no', 'no', 'partly', 'yes'] as const).map(
  (happened: Happened, i) =>
    entry(`past${i}`, {
      title: `An earlier choice, number ${i + 1}`,
      phase: 'decided',
      chosen: 'The first way',
      options: ['The first way', 'The second way'],
      decidedOn: add(today, -100 - i * 9),
      expect: 'It lasts through the winter',
      sure: i < 9 ? 80 : 50,
      emotionalState: i % 2 ? 'Calm' : 'Stretched',
      areaId: i % 3 ? 'home' : 'growth',
      status: 'Reviewed',
      outcome: `${happenedWords[happened]}.`,
      reviews: [{ id: `r${i}`, day: add(today, -10 - i), happened, view: '', lesson: '', by: uid }],
    }),
);
const everything = (): [string, unknown][] => [
  entry('flat', {
    title: 'Which flat, once the lease ends',
    context: 'The rent rises in **autumn**, and moving would land in exam season.',
    phase: 'weighing',
    decideBy: add(today, 6),
    soon: add(today, 6),
    areaId: 'home',
    options: ['Stay a year', 'Move across the river'],
    leaning: 'Stay a year',
    cases: [
      {
        id: 'a',
        option: 'Stay a year',
        for: ['No move during the exams', 'Near the choir'],
        against: ['The rent rises'],
        cost: { minorUnits: 1_440_000, currency: 'EUR' },
        undo: 'effort',
      },
      {
        id: 'b',
        option: 'Move across the river',
        for: ['A quiet street'],
        against: ['Two weeks of boxes'],
        undo: 'no',
      },
    ],
    criteria: [
      { id: 'q', name: 'Quiet', weight: 5 },
      { id: 'c', name: 'Cost', weight: 2 },
    ],
    scores: { q: { a: 2, b: 5 }, c: { a: 4, b: 3 } },
  }),
  entry('course', {
    title: 'Drop the evening course',
    context: 'Three nights a week had become five.',
    options: ['Drop it', 'Finish the term'],
    chosen: 'Drop it',
    assumptions: 'The free evenings will go to rest and choir.',
    emotionalState: 'Tired',
    reviewDate: add(today, -4),
    soon: add(today, -4),
    activity: { [add(today, -95)]: 1 },
  }),
  entry('sofa', { title: 'A second sofa', phase: 'let_go', reason: 'There is no room for it' }),
  entry('sleep', {
    kind: 'principle',
    title: 'Sleep on anything that costs a month',
    context: 'Money, time or peace.',
  }),
  ...past,
];
async function enter(
  page: Page,
  docs: [string, unknown][],
  path = '/p/decisions',
  theme = 'light',
) {
  await page.clock.setFixedTime(new Date(instant));
  await offlineRates(page);
  await settle(page, docs, theme);
  await page.goto(path);
  await expect(page.locator('h1').first()).toHaveText('Decisions');
}
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const documents = (page: Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, unknown][],
  );
const kept = async (page: Page, title: string) =>
  (await documents(page))
    .filter(([path]) => path.includes('/modules/decisions/items/'))
    .map(([, r]) => r as Item<DecisionEntry>)
    .find((r) => !r.deletedAt && r.payload.title === title)?.payload;
const holds = (page: Page, title: string, wanted: Partial<DecisionEntry>) =>
  expect.poll(() => kept(page, title)).toMatchObject(wanted);
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const book = (page: Page) => page.getByRole('article');

test('a phone: a question is held in one line, and decided with four taps', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, []);
  await expect(page.getByRole('heading', { name: 'What are you weighing up?' })).toBeVisible();
  await press(page, 'Home').click();
  await page.keyboard.press('n');
  await page.getByLabel('Universal quick capture').fill('decide: new laptop by friday');
  await expect(page.getByText('Open question')).toBeVisible();
  await page.keyboard.press('Enter');
  await holds(page, 'new laptop', { phase: 'weighing', decideBy: add(today, 1) });

  await page.goto('/p/decisions');
  const card = press(page, /^new laptop/);
  await expect(card).toContainText('Decide tomorrow');
  await card.click();
  await expect(page.getByRole('heading', { name: 'new laptop' })).toBeFocused();
  // A reason for it, at the bus stop.
  await page.getByLabel('Add an option').fill('Repair the old one');
  await page.keyboard.press('Enter');
  await page.getByLabel('For Repair the old one').fill('It only needs a battery');
  await page.keyboard.press('Enter');
  // The way, the feeling, and closing the page. A look back in 90 days is there already.
  const decide = page.getByRole('form', { name: 'Decide' });
  await decide.getByRole('button', { name: 'Repair the old one' }).click();
  await decide.getByRole('button', { name: 'Calm & Clear' }).click();
  await expect(decide.getByText('This page comes back on Wed 16 Sept.')).toBeVisible();
  await decide.getByRole('button', { name: 'Decide and close the page' }).click();
  await expect(book(page)).toContainText('Decided Thu 18 Jun, feeling calm & clear');
  await holds(page, 'new laptop', {
    chosen: 'Repair the old one',
    decidedOn: today,
    reviewDate: add(today, 90),
    options: ['Repair the old one'],
  });
  expect(await fits(page)).toBe(true);
  // One tap takes the whole of it back.
  await press(page, 'Undo').click();
  await holds(page, 'new laptop', { phase: 'weighing', chosen: '' });
  await press(page, 'All decisions').click();
  await expect(card).toBeFocused();
});

test('a phone: looking back names what came of it, apart from the decision', async ({ page }) => {
  await page.setViewportSize(phone);
  await enter(page, everything());
  await page
    .getByRole('region', { name: 'To look back on' })
    .getByRole('button', { name: /^Drop the evening course/ })
    .click();
  // Then comes before now, from top to bottom.
  const [then, now] = [
    book(page).getByLabel('Then', { exact: true }),
    page.getByLabel('Now', { exact: true }),
  ];
  expect((await then.boundingBox())?.y ?? 9999).toBeLessThan((await now.boundingBox())?.y ?? 0);
  const look = page.getByRole('form', { name: 'Look back' });
  await expect(look.getByRole('button', { name: 'Keep this' })).toBeDisabled();
  await look.getByRole('button', { name: 'Partly' }).click();
  await look.getByLabel('What did you learn?').fill('An empty evening needs protecting too');
  await look.getByRole('button', { name: 'Keep this' }).click();
  await holds(page, 'Drop the evening course', {
    status: 'Reviewed',
    outcome: 'It partly went as hoped.',
    lessons: 'An empty evening needs protecting too',
  });
  await press(page, 'Keep as a principle').click();
  await holds(page, 'An empty evening needs protecting too', { kind: 'principle' });
  expect(await fits(page)).toBe(true);
});

test('a desk: a real decision by keyboard, on two facing pages', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything());
  await press(page, /^Which flat, once the lease ends/).press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Which flat, once the lease ends' }),
  ).toBeFocused();
  const [left, right] = [
    page.getByLabel('Then', { exact: true }),
    page.getByLabel('Now', { exact: true }),
  ];
  const [a, b] = [await left.boundingBox(), await right.boundingBox()];
  expect(Math.abs((a?.width ?? 0) - (b?.width ?? 99))).toBeLessThan(2);
  expect(Math.abs((a?.y ?? 0) - (b?.y ?? 99))).toBeLessThan(2);
  await page.getByLabel('Against Move across the river').fill('A longer way to work');
  await page.keyboard.press('Enter');
  await page.getByLabel('One sentence you can check later').fill('I still like it here in winter');
  await page.keyboard.press('Tab');
  await left.getByRole('button', { name: '80%' }).press('Enter');
  await holds(page, 'Which flat, once the lease ends', {
    expect: 'I still like it here in winter',
    sure: 80,
  });
  await right.getByText('Principles you used').press('Enter');
  await right.getByLabel('Sleep on anything that costs a month').press('Space');
  await right.getByLabel('And again after every look back').press('Space');
  await right.getByRole('button', { name: 'Decide and close the page' }).press('Enter');
  await holds(page, 'Which flat, once the lease ends', {
    chosen: 'Stay a year',
    reviewEvery: 90,
    phase: 'decided',
  });
  await expect(left).toContainText('Sleep on anything that costs a month');
  await expect(left).toContainText('You can correct this side until the end of Fri 19 Jun');
  // The next step opens filled in, and is only made when it is confirmed.
  await right.getByRole('button', { name: 'Next step as a task' }).press('Enter');
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('textbox', { name: /title|task/i }).first()).toHaveValue(
    'Stay a year',
  );
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  // Two days later the reasoning stands, and only dated notes are added.
  await page.clock.setFixedTime(new Date('2026-06-20T07:40:00.000Z'));
  await page.reload();
  await press(page, /^Which flat, once the lease ends/).click();
  await expect(left.getByText('A longer way to work')).toBeVisible();
  await expect(page.getByLabel('Add an option')).toHaveCount(0);
  await page.getByLabel(/Add a note with today/).fill('The landlord called');
  await page.keyboard.press('Enter');
  await expect(right).toContainText('The landlord called');
});

test('what the numbers say together, and the year they came from', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything());
  await press(page, 'Looking back').click();
  await expect(
    page.getByText('When you said 80%, it happened 6 of 9 times, and partly once more.'),
  ).toBeVisible();
  await expect(page.getByText(/Feeling calm & clear, it came as you hoped/)).toBeVisible();
  const year = page.getByRole('region', { name: 'The year in decisions' });
  await expect(year.getByText('2026: 9 decisions made, 10 looked back on.')).toBeVisible();
  await year.getByLabel('Area').selectOption({ label: 'Home & Logistics' });
  await expect(year.getByText('2026: 5 decisions made, 6 looked back on.')).toBeVisible();
  await year
    .getByRole('button', { name: /^An earlier choice, number 2/ })
    .first()
    .click();
  await expect(book(page)).toContainText('An earlier choice, number 2');
});

test('search looks into reasons, and filters name what they hide', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything());
  const cards = page.locator('.decision');
  await page.getByRole('searchbox').fill('boxes');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Which flat');
  await page.getByRole('searchbox').fill('nothing like this');
  await expect(page.getByText('Nothing here fits what you are looking for.')).toBeVisible();
  await press(page, 'Show everything').click();
  await page.getByText('Filter', { exact: true }).click();
  await page.getByRole('combobox', { name: /^Show/ }).selectOption({ label: 'Let go' });
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('There is no room for it');
  await page.getByRole('combobox', { name: /^Show/ }).selectOption({ label: 'Everything' });
  await page.getByRole('combobox', { name: /^How sure/ }).selectOption({ label: '50%' });
  await expect(cards).toHaveCount(1);
});

test('an address opens what it names, or says that it is gone', async ({ page }) => {
  await page.setViewportSize(desk);
  await enter(page, everything(), '/p/decisions/item/course');
  await expect(page.getByRole('heading', { name: 'Drop the evening course' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Drop the evening course' })).not.toBeFocused();
  // A page of another year says which.
  await page.goto('/p/decisions/item/past8');
  await expect(book(page)).toContainText('Decided 28 Dec 2025');
  await page.goto('/p/decisions/item/sleep');
  await expect(
    page.getByRole('dialog', { name: 'Sleep on anything that costs a month' }),
  ).toBeVisible();
  await page.goto('/p/decisions/item/nowhere');
  await expect(page.getByText(/What this link led to is not here any more/)).toBeVisible();
  await expect(book(page)).toHaveCount(0);
});

test('in a circle a leaning is sealed until its day, and then all of it opens', async ({
  page,
}) => {
  await page.setViewportSize(phone);
  const root = 'circles/garden';
  const people = company(today).map(([path, doc]): [string, unknown] => {
    if (!path.startsWith('memberships/')) return [path, doc];
    const member = doc as unknown as { scopes: Record<string, string> };
    return [path, { ...doc, scopes: { ...member.scopes, decisions: 'full_edit' } }];
  });
  const other = people
    .map(([, doc]) => doc as { uid?: string; label?: string })
    .find((m) => m.uid && m.uid !== uid);
  if (!other?.uid) throw Error('Nobody else is there');
  const opensOn = add(today, 1);
  const opensAt = Date.parse('2026-06-18T22:00:00.000Z');
  const paper = (id: string, more: object) => ({
    ...{ id, schemaVersion: 1, revision: 1, createdAt: instant, updatedAt: instant, ...more },
  });
  const docs: [string, unknown][] = [
    ...people,
    row(
      'summer',
      blank({
        title: 'Where to go this summer',
        phase: 'weighing',
        options: ['The sea', 'The mountains'],
        opensOn,
        opensAt,
        soon: opensOn,
      }),
      `${root}/modules`,
      other.uid,
    ),
    [
      `${root}/leanings/summer_${other.uid}`,
      paper(`summer_${other.uid}`, {
        author: other.uid,
        decision: 'summer',
        choice: 'The sea',
        why: 'The water is warm in June',
        opensAt,
      }),
    ],
    [
      `${root}/modules/decisions/logs/2026`,
      paper('2026', { last: '', marks: { [`summer_${other.uid}`]: { by: other.uid } } }),
    ],
  ];
  await enter(page, docs);
  await page.goto('/p/decisions/item/summer?in=garden');
  const part = page.getByRole('region', { name: 'What each of us leans to' });
  await expect(part).toContainText(`Sealed so far: ${other.label}.`);
  await expect(part).not.toContainText('The water is warm');
  await part.getByRole('button', { name: 'The mountains' }).click();
  await part.getByLabel('Why?').fill('It is cooler there');
  expect(await scan(page)).toEqual([]);
  await part.getByRole('button', { name: 'Seal it' }).click();
  await expect(part).toContainText('Only you can read this for now.');
  await expect(part.getByRole('button', { name: 'Seal it' })).toHaveCount(0);
  await expect
    .poll(async () =>
      (await documents(page))
        .filter(([path]) => path === `${root}/modules/decisions/logs/2026`)
        .map(([, log]) => Object.keys((log as Log<object>).marks).length),
    )
    .toEqual([2]);
  await page.clock.setFixedTime(new Date('2026-06-19T06:00:00.000Z'));
  await page.reload();
  await expect(part).toContainText('You are even between The sea and The mountains.');
  await expect(part).toContainText('The water is warm in June');
  await expect(part).toContainText('It is cooler there');
  expect(await fits(page)).toBe(true);
});

for (const theme of ['light', 'dark'] as const)
  test(`every page is sound in ${theme}`, async ({ page }) => {
    test.slow();
    await page.setViewportSize(desk);
    await enter(page, everything(), '/p/decisions', theme);
    await press(page, 'Module options').click();
    await page.getByRole('switch', { name: /What matters, with weights/ }).click();
    await page.keyboard.press('Escape');
    for (const [name, size] of Object.entries({
      desk,
      tablet: { width: 1180, height: 820 },
      small: { width: 820, height: 1180 },
      phone,
    })) {
      await page.setViewportSize(size);
      const look = async (where: string) => {
        await page.evaluate(() => document.fonts.ready);
        if (process.env.LOOK)
          await page.screenshot({
            path: `${process.env.LOOK}/decisions-${where}-${name}-${theme}.png`,
            fullPage: true,
          });
        expect(await scan(page), `${where} ${name}`).toEqual([]);
        expect(await overlaps(page), `${where} ${name}`).toEqual([]);
        expect(await fits(page), `${where} ${name}`).toBe(true);
      };
      await page.goto('/p/decisions');
      await expect(page.locator('.decision').first()).toBeVisible();
      await look('list');
      await page.goto('/p/decisions/item/flat');
      await expect(
        page.getByText(/The scores point to Move across the river, and you lean to Stay a year/),
      ).toBeVisible();
      await look('open');
      await page.goto('/p/decisions/item/course');
      await expect(book(page)).toBeVisible();
      await look('back');
      await page.goto('/p/decisions/item/past8');
      await expect(book(page)).toBeVisible();
      await look('done');
      await page.goto('/p/decisions');
      await press(page, 'Looking back').click();
      await expect(page.getByText(/When you said 80%/)).toBeVisible();
      await look('graphs');
      await press(page, 'Principles').click();
      await expect(page.locator('.principles')).toBeVisible();
      await look('principles');
    }
  });
