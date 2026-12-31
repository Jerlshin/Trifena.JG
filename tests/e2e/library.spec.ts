import { base } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import type { Log } from '@core/data/logs';
import { expect, type Page, test } from '@playwright/test';
import { type Entry, formatFields, newWork, type Work } from '@plugins/library/engine';
import { addDaysLocalDate as add, getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { screens, sound } from './look';
import { company, offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const today = getTodayLocalDate(zone);
const year = Number(today.slice(0, 4));
const ago = (days: number) => add(today, -days);
type Docs = [string, BaseDocument][];
const mine = `users/${uid}`;
const work = (id: string, title: string, more: Partial<Work>, root = mine) =>
  [
    `${root}/modules/library/items/${id}`,
    {
      ...makeItem(uid, newWork(title, more), root !== mine),
      id,
      createdAt: `${ago(400)}T08:00:00.000Z`,
    },
  ] as [string, BaseDocument];
/** What was read and finished, one document for each year. */
function history(marks: [string, string, Entry, string?][], root = mine): Docs {
  const years = new Map<string, Log<Entry>>();
  for (const [i, [id, when, entry, by = uid]] of marks.entries()) {
    const y = when.slice(0, 4);
    const log = years.get(y) ?? { ...base(y), marks: {}, last: '' };
    const stamp = `${(Date.now() - 86_400_000 + i * 1000).toString(36)}abc`;
    const key = when.endsWith('f') ? `${id}_${by}_f${stamp}` : `${id}_${by}_${when}_${stamp}`;
    log.marks[key] = { ...entry, by };
    log.last = key;
    years.set(y, log);
  }
  return [...years.values()].map((log) => [`${root}/modules/library/logs/${log.id}`, log]);
}
const reading = [ago(1), ago(3), ago(4), ago(6), ago(9)];
const activity = Object.fromEntries(reading.map((d) => [d, 1]));
const books = (): Docs => [
  work('rivers', 'A Field Guide to Slow Rivers', {
    creator: 'M. Andersen',
    status: 'In Progress',
    progress: 212,
    total: 412,
    startedOn: ago(9),
    activity,
    quoteList: [
      { id: 'q1', text: 'Water is patient with stone.', page: 40, day: ago(6) },
      { id: 'q2', text: 'A bend is a river thinking.', page: 118, remark: 'Like the Regnitz' },
    ],
    quotes: ['Water is patient with stone.', 'A bend is a river thinking.'],
    tags: ['water'],
  }),
  work('glass', 'Glass Garden', {
    ...formatFields('Series'),
    creator: 'Zoe Ahn',
    status: 'In Progress',
    progress: 11,
    season: 2,
    episode: 3,
    unit: 'episodes',
  }),
  work('stats', 'Statistics Without Tears', {
    mediaType: 'Course',
    unit: 'lessons',
    status: 'In Progress',
    progress: 9,
    total: 14,
  }),
  work('winter', 'The Winter Kitchen', {
    creator: 'Ines Falk',
    total: 240,
    rank: 1024,
    why: 'For the soups',
    by: { targetPlugin: '', targetId: '', label: 'Maya' },
  }),
  work('bus', 'Night Bus', {
    creator: 'L. Pohl',
    total: 180,
    rank: 2048,
    borrowed: { from: 'City library', until: add(today, 6) },
  }),
  work('salt', 'Salt and Wool', { creator: 'Ines Falk', rank: 3072 }),
  work('maps', 'Maps for Nobody', { status: 'Shelved', progress: 60, total: 300 }),
  ...Array.from({ length: 14 }, (_, i) => {
    const kinds = ['Book', 'Book', 'Film', 'Book', 'Talk'] as const;
    const kind = kinds[i % kinds.length] ?? 'Book';
    const book = kind === 'Book';
    return work(`done${i}`, `${['Harbour', 'Lantern', 'Orchard', 'Weather'][i % 4]} ${i + 1}`, {
      ...formatFields(kind),
      creator: ['Ines Falk', 'L. Pohl', 'A. Shore'][i % 3],
      status: 'Finished',
      total: book ? 120 + i * 35 : 100,
      unit: book ? 'pages' : 'percent',
      progress: book ? 120 + i * 35 : 100,
      rating: 2 + (i % 4),
      ...(i === 13 ? { finishedYear: year - 3 } : { finishedOn: ago(12 + i * 26) }),
      times: 1,
    });
  }),
  ...history([
    ...[...reading]
      .reverse()
      .map(
        (day, i) =>
          ['rivers', day, { from: 92 + i * 24, to: 116 + i * 24, mins: 40 }] as [
            string,
            string,
            Entry,
          ],
      ),
  ]),
];
const open = async (page: Page, path = '/p/library') => {
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Library', level: 1 })).toBeVisible();
};
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test('the daily page takes three taps on a phone and lasts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await offlineRates(page);
  await settle(page, books());
  await open(page);
  const book = page.getByRole('article', { name: 'A Field Guide to Slow Rivers' });
  await expect(book).toContainText('Page 212 of 412');
  await expect(book).toContainText(/About \d+ h left\. At your usual pace, done around/);
  // One: ten more pages. Two: save.
  await book.getByRole('button', { name: '10 more pages' }).click();
  await book.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(book).toContainText('Page 222 of 412');
  // The number pad: a tap into the field, the number, save.
  const field = book.getByLabel('Page of A Field Guide to Slow Rivers');
  await expect(field).toHaveAttribute('inputmode', 'numeric');
  await field.click();
  await page.keyboard.type('240');
  await book.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(book).toContainText('Page 240 of 412');
  await page.reload();
  await expect(book).toContainText('Page 240 of 412');
  await book.getByRole('button', { name: 'A Field Guide to Slow Rivers', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'A Field Guide to Slow Rivers' });
  // Two updates on one evening are one day of reading.
  await expect(sheet.getByRole('region', { name: 'Reading days' })).toContainText(
    /Today\s*28 pages, up to 240/,
  );
});

test('the last page asks once, and the finished book stands on its shelf', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await offlineRates(page);
  await settle(page, books());
  await open(page);
  const book = page.getByRole('article', { name: 'A Field Guide to Slow Rivers' });
  await book.getByLabel('Page of A Field Guide to Slow Rivers').fill('412');
  await book.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(book.getByText('Finished?')).toBeVisible();
  await book.getByRole('button', { name: 'Yes, finished' }).click();
  const how = page.getByRole('form', { name: /^How was/ });
  await how.getByRole('button', { name: '4 stars' }).click();
  await how.getByLabel('One line about it').fill('Slow in the best way');
  await how.getByRole('button', { name: 'Keep' }).click();
  await expect(how).toHaveCount(0);
  await expect(book).toHaveCount(0);
  const spine = page.getByRole('button', { name: /^A Field Guide to Slow Rivers, .*4 of 5 stars/ });
  await spine.click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('region', { name: 'Times finished' })).toContainText(
    'Slow in the best way',
  );
  await sheet.getByRole('button', { name: 'Start again' }).click();
  await expect(sheet).toContainText('Page 0 of 412');
  // The first time stays where it is.
  await expect(sheet.getByRole('region', { name: 'Times finished' })).toContainText(
    'Slow in the best way',
  );
});

test('an evening with the shelves works from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await offlineRates(page);
  await settle(page, books());
  await open(page);
  await expect(page.getByRole('button', { name: /^Harbour 1, Ines Falk, Book/ })).toBeVisible();
  await page.keyboard.press('/');
  await expect(page.getByLabel('Search the library')).toBeFocused();
  await page.keyboard.type('falk');
  await expect(page.getByRole('status').filter({ hasText: /works/ })).toHaveText('7 works');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Harbour 1, Ines Falk, Book/ })).toBeVisible();
  await page.getByRole('button', { name: 'Want', exact: true }).click();
  const want = page.getByRole('region', { name: 'Want', exact: true });
  const titles = () => want.locator('.entry-name strong').allTextContents();
  expect(await titles()).toEqual(['The Winter Kitchen', 'Night Bus', 'Salt and Wool']);
  // The order is one's own, and the keys move a work as well as a pointer does.
  await want.getByRole('button', { name: 'Reorder Salt and Wool' }).focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(150);
  await page.keyboard.press('Space');
  await expect.poll(titles).toEqual(['Salt and Wool', 'The Winter Kitchen', 'Night Bus']);
  // A work opens as a card beside its shelf, and closing it leads back.
  const row = want.getByRole('button', { name: /^Night Bus/ });
  await row.focus();
  await page.keyboard.press('Enter');
  const night = card(page, 'Night Bus');
  await expect(night).toContainText('Borrowed from');
  await expect(night.getByRole('heading', { name: 'Night Bus' })).toBeFocused();
  await page.keyboard.press('e');
  await expect(night.getByLabel('Title')).toHaveValue('Night Bus');
  await page.keyboard.press('Escape');
  await expect(night.getByLabel('Title')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(night).toHaveCount(0);
  await expect(row).toBeFocused();
});

test('a quote is kept with its page, and one name shows everything by it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await offlineRates(page);
  await settle(page, books());
  await open(page, '/p/library/item/rivers');
  const river = card(page, 'A Field Guide to Slow Rivers');
  const quotes = river.getByRole('region', { name: 'Quotes' });
  await quotes.getByRole('textbox', { name: 'Quote' }).fill('Nothing here is in a hurry.');
  await quotes.getByRole('textbox', { name: 'Page' }).fill('201');
  await quotes.getByRole('button', { name: 'Keep quote' }).click();
  await expect(quotes).toContainText('Page 201');
  const file = page.waitForEvent('download');
  await quotes.getByRole('button', { name: 'Save these quotes as a file' }).click();
  expect((await file).suggestedFilename()).toBe('A Field Guide to Slow Rivers.md');
  await page.getByRole('button', { name: 'Want', exact: true }).click();
  await page.getByRole('button', { name: /^The Winter Kitchen/ }).click();
  await page.getByRole('button', { name: 'Everything by Ines Falk' }).click();
  await expect(page.getByText('7 works by Ines Falk')).toBeVisible();
});

test('an old list comes in with its own years', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await offlineRates(page);
  await settle(page, []);
  await open(page);
  await expect(page.getByRole('heading', { name: 'What is on your bedside table?' })).toBeVisible();
  await page.getByRole('button', { name: 'Bring in a list from a file' }).click();
  await page.getByLabel('Library file').setInputFiles({
    name: 'goodreads.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      [
        'Title,Author,My Rating,Number of Pages,Date Read,Exclusive Shelf',
        'Tide Tables,A. Shore,4,210,2019/06/02,read',
        'Slow Letters,A. Shore,5,300,,read',
        'Small Rooms,L. Pohl,0,120,,to-read',
      ].join('\n'),
    ),
  });
  await expect(page.getByText('3 works in this file.')).toBeVisible();
  await page.getByRole('button', { name: 'Bring in 3' }).click();
  await expect(page.getByText('3 works added')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Year' })).toHaveValue('2019');
  await expect(page.getByRole('button', { name: /^Tide Tables, .*2 Jun 2019/ })).toBeVisible();
  await page.getByRole('button', { name: 'Want', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Small Rooms/ })).toBeVisible();
});

test('two people read one book, and nobody is told what comes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await offlineRates(page);
  const circle = 'garden';
  const root = `circles/${circle}`;
  const other = 'Bea';
  const shared = company().map(([path, doc]) => {
    const scopes = Reflect.get(doc, 'scopes') as object | undefined;
    return [path, scopes ? { ...doc, scopes: { ...scopes, library: 'full_edit' } } : doc];
  }) as Docs;
  await settle(page, [
    ...shared,
    work(
      'rivers',
      'A Field Guide to Slow Rivers',
      {
        status: 'In Progress',
        progress: 200,
        total: 412,
        quoteList: [{ id: 'q', text: 'The dam is empty.', page: 180, who: other }],
        quotes: ['The dam is empty.'],
      },
      root,
    ),
    ...history(
      [
        ['rivers', ago(1), { from: 0, to: 80 }],
        ['rivers', ago(1), { from: 0, to: 200 }, other],
      ],
      root,
    ),
  ]);
  // The open sheet hides the page behind it, so its heading is not waited for.
  await page.goto(`/p/library/item/rivers?in=${circle}`);
  const sheet = page.getByRole('dialog', { name: 'A Field Guide to Slow Rivers' });
  const together = sheet.getByRole('region', { name: 'Reading together' });
  await expect(together).toContainText('Page 80 of 412');
  await expect(together).toContainText('Page 200 of 412');
  const quotes = sheet.getByRole('region', { name: 'Quotes' });
  await expect(quotes).toContainText('page 180, further on than you are');
  await expect(quotes).not.toContainText('The dam is empty.');
  await quotes.getByRole('button', { name: 'Show it anyway' }).click();
  await expect(quotes).toContainText('The dam is empty.');
});

for (const { width, height, theme } of screens)
  test(`every shelf is sound at ${width} in ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await offlineRates(page);
    await settle(page, books(), theme);
    await open(page);
    const look = async (name: string) => {
      await sound(page);
      if (process.env.LOOK)
        await page.screenshot({
          path: `${process.env.LOOK}/${width}-${theme}-${name.replaceAll(' ', '-')}.png`,
          fullPage: true,
        });
    };
    await look('finished');
    for (const tab of ['Want', 'Put aside', 'Quotes', 'Looking back']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await look(tab);
    }
    await page.goto('/p/library/item/rivers');
    await expect(page.getByRole('region', { name: 'Reading days' })).toBeVisible();
    await look('a work');
    await page.goto('/p/library');
    await page.getByRole('button', { name: 'Add work' }).click();
    await look('the form');
  });
