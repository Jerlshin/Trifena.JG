import AxeBuilder from '@axe-core/playwright';
import { base } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { type Log, logKey } from '@core/data/logs';
import { expect, type Page, test } from '@playwright/test';
import type { Note, Person } from '@plugins/people/engine';
import { newPerson } from '@plugins/people/engine';
import { addDaysLocalDate as add, getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { screens, sound } from './look';
import { company, offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const today = getTodayLocalDate(zone);
const ago = (days: number) => add(today, -days);
const yearly = (days: number) => {
  const [y, m, d] = add(today, days).split('-').map(Number);
  return { y: y ?? 2026, m: m ?? 1, d: d ?? 1 };
};
type Docs = [string, BaseDocument][];
const person = (id: string, title: string, more: Partial<Person>, root = `users/${uid}`) =>
  [
    `${root}/modules/people/items/${id}`,
    {
      ...makeItem(
        uid,
        { ...newPerson(title, ago(400)), notYet: false, ...more },
        root !== `users/${uid}`,
      ),
      id,
      createdAt: `${ago(400)}T08:00:00.000Z`,
    },
  ] as [string, BaseDocument];
/** What someone noted, one document for each year. */
function talks(
  list: [person: string, days: number, note: Note, by?: string][],
  root = `users/${uid}`,
): Docs {
  const years = new Map<string, Log<Note>>();
  for (const [i, [id, days, note, by = uid]] of list.entries()) {
    const day = ago(days);
    const year = day.slice(0, 4);
    const log = years.get(year) ?? { ...base(year), marks: {}, last: '' };
    const key = logKey(id, day, `n${i}`);
    log.marks[key] = { ...note, by };
    log.last = key;
    years.set(year, log);
  }
  return [...years.values()].map((log) => [`${root}/modules/people/logs/${log.id}`, log]);
}
const grandpa = { ...yearly(3), y: 2019 };
const friends = (): Docs => [
  person('mum', 'Mum', {
    relationship: 'Family',
    cadenceDays: 7,
    lastConnected: ago(9),
    birthday: `1961-${add(today, 12).slice(5)}`,
    favorites: 'Filter coffee, jasmine, long calls on Sunday',
    tags: ['home'],
    reach: [
      { id: 'r1', kind: 'phone', value: '+49 151 2345678' },
      { id: 'r2', kind: 'mail', value: 'mum@example.org' },
      { id: 'r3', kind: 'address', value: 'Rosenweg 4, 91054 Erlangen' },
    ],
    asks: [
      { id: 'a1', text: 'How was the knee appointment?' },
      { id: 'a2', text: 'Which seeds for the balcony?', done: ago(9) },
    ],
    gifts: [
      { id: 'g1', text: 'A framed photo of the river', state: 'idea' },
      { id: 'g2', text: 'Wool shawl', state: 'bought', minor: 4900, currency: 'EUR' },
      { id: 'g3', text: 'Concert tickets', state: 'given', year: Number(today.slice(0, 4)) - 1 },
    ],
    giftIdeas: ['A framed photo of the river', 'Wool shawl'],
    dates: [{ id: 'd1', label: 'Grandpa’s last summer', ...grandpa, quiet: true }],
    body: 'She grew up by the **river** and still counts the boats.',
  }),
  person('sam', 'Sam Lee', { cadenceDays: 30, lastConnected: ago(35), tags: ['choir'] }),
  person('samb', 'Sam Berg', { cadenceDays: 90, lastConnected: ago(20), tags: ['choir'] }),
  person('zoe', 'Zoë Lindqvist', { cadenceDays: 21, lastConnected: ago(6), born: { m: 2, d: 29 } }),
  person('okon', 'Dr. Okonkwo', { relationship: 'Mentor', noRhythm: true, lastConnected: ago(60) }),
  person('ute', 'Ute', { relationship: 'Community', notYet: true, lastConnected: ago(3) }),
  ...talks([
    ['mum', 9, { how: 'call', line: 'The garden and the new neighbours' }],
    ['mum', 17, { how: 'call' }],
    ['mum', 31, { how: 'met', line: 'Sunday lunch' }],
    ['mum', 60, { how: 'message' }],
    ['mum', 95, { how: 'letter' }],
    ['mum', 140, { how: 'met' }],
    ['sam', 35, { how: 'met' }],
  ]),
];
async function arrive(page: Page, docs: Docs, theme = 'light') {
  await offlineRates(page);
  await settle(page, docs, theme);
  await page.goto('/p/people');
  await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
}
const press = (page: Page, name: string | RegExp) =>
  page
    .getByRole('button', { name, exact: typeof name === 'string' })
    .first()
    .click();

for (const { width, height, theme } of screens)
  test(`every part of People is sound, ${width} ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await arrive(page, friends(), theme);
    const look = async (name: string) => {
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/people-${width}-${theme}-${name}.png`,
          fullPage: !(await page.getByRole('dialog').count()),
        });
      await expect.soft(sound(page), name).resolves.toBeUndefined();
    };
    await look('list');
    await page.getByRole('button', { name: /^Mum/ }).first().click();
    await expect(page.getByText('Things to ask')).toBeVisible();
    await look('letter');
    await press(page, 'Edit');
    await page.getByText('More about them').click();
    await look('form');
    await page.goto('/p/people');
    await press(page, 'Dates');
    await look('dates');
    if (width > 1000) {
      await press(page, 'Rings');
      await look('rings');
    }
    expect(errors).toEqual([]);
  });

const toast = (page: Page, text: string | RegExp) => page.getByText(text).last();
const tick = (page: Page, name: string) =>
  page.getByRole('button', { name: `Spoke with ${name} today`, exact: true });
const stored = (page: Page, path: string) =>
  page.evaluate((wanted) => {
    const rows = JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]');
    return rows
      .filter(([at]: [string]) => at.startsWith(wanted))
      .map(([, doc]: [string, unknown]) => doc);
  }, path);

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('one tap beside Mum notes a call, and Undo takes it back', async ({ page }) => {
    await arrive(page, friends());
    const due = page.getByRole('region', { name: 'Due a hello' });
    await expect(due.getByRole('button', { name: /^Mum/ })).toContainText('2 days past');
    await tick(page, 'Mum').click();
    await expect(toast(page, 'Mum · Spoke today')).toBeVisible();
    await expect(tick(page, 'Mum')).toHaveAttribute('aria-pressed', 'true');
    await expect(due.getByRole('button', { name: /^Mum/ })).toHaveCount(0);
    await press(page, 'Undo');
    await expect(due.getByRole('button', { name: /^Mum/ })).toContainText('2 days past');
    await expect(tick(page, 'Mum')).toHaveAttribute('aria-pressed', 'false');
  });
  test('holding the check asks how, for another day as well', async ({ page }) => {
    await arrive(page, friends());
    await tick(page, 'Mum').click({ delay: 700 });
    const sheet = page.getByRole('dialog', { name: 'You and Mum' });
    await sheet.getByRole('button', { name: 'Letter' }).click();
    await sheet.getByLabel('Day').fill(ago(1));
    await sheet.getByLabel('What about').fill('The first snow');
    await sheet.getByLabel('How was the knee appointment?').check();
    await sheet.getByRole('button', { name: 'Note it' }).click();
    await expect(toast(page, 'Mum · Spoke yesterday')).toBeVisible();
    await page.getByRole('button', { name: /^Mum/ }).first().click();
    const letter = page.getByRole('dialog', { name: 'Mum' });
    const talk = letter.getByRole('region', { name: 'Last talks' });
    await expect(talk).toContainText('The first snow');
    await expect(letter.getByText('Came up before (2)')).toBeVisible();
    // A slip is corrected where it stands.
    await talk.getByRole('button', { name: /^Change The first snow/ }).click();
    await talk.getByLabel('What about').fill('The second snow');
    await talk.getByRole('button', { name: 'Save' }).click();
    await expect(talk).toContainText('The second snow');
    await expect(talk).not.toContainText('The first snow');
  });
  test('three names are enough to begin, and none of them counts as contacted', async ({
    page,
  }) => {
    await arrive(page, []);
    await expect(
      page.getByRole('heading', { name: 'Who would you like to stay close to?' }),
    ).toBeVisible();
    await sound(page);
    await page.getByLabel('Name 1').fill('Mum');
    await page.getByLabel('Name 2').fill('Sam');
    await press(page, 'Add 2 people');
    await expect(page.getByRole('button', { name: /^Mum/ })).toContainText('No contact noted yet');
    await expect(page.getByRole('region', { name: 'Due a hello' })).toHaveCount(0);
  });
  test('a call from here is followed by one quiet question', async ({ page }) => {
    await arrive(page, friends());
    await page.getByRole('button', { name: /^Mum/ }).first().click();
    const letter = page.getByRole('dialog', { name: 'Mum' });
    const phone = letter.getByRole('link', { name: '+49 151 2345678' });
    await expect(phone).toHaveAttribute('href', 'tel:+491512345678');
    await phone.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
    await phone.click();
    await expect(letter.getByText('Note this call?')).toBeVisible();
    await letter.getByRole('button', { name: 'Note it' }).click();
    await expect(letter.getByRole('button', { name: 'You spoke today' })).toBeVisible();
    await expect(letter.getByRole('region', { name: 'Last talks' })).toContainText('Called Mum');
  });
});

test('a letter hour without a mouse', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await arrive(page, friends());
  const folio = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(folio('Ute')).toBeVisible();
  await page.keyboard.press('j');
  await expect(folio('Sam Lee')).toBeVisible();
  await page.keyboard.press('j');
  await expect(folio('Mum')).toBeVisible();
  await page.keyboard.press('k');
  await expect(folio('Sam Lee')).toBeVisible();
  await page.keyboard.press('x');
  await expect(toast(page, 'Sam Lee · Spoke today')).toBeVisible();
  // The list moves on. The letter stays with whoever was open.
  await expect(folio('Sam Lee')).toContainText('You spoke today');
  await page.keyboard.press('e');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Sam Lee');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('h1').click();
  await page.keyboard.press('/');
  await page.keyboard.type('zoe');
  await expect(page.getByRole('button', { name: /^Zoë Lindqvist/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Mum/ })).toHaveCount(0);
  await page.getByLabel('Search people').fill('nobody at all');
  await expect(page.getByText('Nobody here by that name.')).toBeVisible();
  await press(page, 'Show everyone');
  await press(page, '#choir');
  await expect(page.getByRole('button', { name: /^Sam (Lee|Berg)/ })).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Mum/ })).toHaveCount(0);
});
test('an address opens one person, and says when there is none', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await arrive(page, friends());
  await page.goto('/p/people/item/okon');
  await expect(page.getByRole('dialog', { name: 'Dr. Okonkwo' })).toContainText('2 months ago');
  await page.goto('/p/people/item/nobody');
  await expect(page.getByText('This person is not here any more.')).toBeVisible();
});
test('a pause, a rhythm of none and a day without a year', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await arrive(page, friends());
  await page.getByRole('button', { name: /^Mum/ }).first().click();
  const letter = page.getByRole('region', { name: 'Mum', exact: true });
  await letter.getByText('Not now').click();
  await letter.getByRole('button', { name: '2 weeks' }).click();
  const due = page.getByRole('region', { name: 'Due a hello' });
  await expect(due.getByRole('button', { name: /^Mum/ })).toHaveCount(0);
  await letter.getByRole('button', { name: 'End the pause' }).click();
  await expect(due.getByRole('button', { name: /^Mum/ })).toHaveCount(1);
  await letter.getByRole('button', { name: 'Edit' }).click();
  await letter.getByLabel('You like to talk').selectOption('No rhythm');
  await letter.getByLabel('Birthday: month').selectOption('February');
  await letter.getByLabel('Birthday: day').fill('29');
  await letter.getByLabel('Birthday: year, if known').fill('1961');
  await expect(letter.getByText('1961 had no such day.')).toBeVisible();
  await letter.getByLabel('Birthday: year, if known').fill('');
  await letter.getByRole('button', { name: 'Save person' }).click();
  await expect(due.getByRole('button', { name: /^Mum/ })).toHaveCount(0);
  await expect(letter).toContainText(/2[89] February · in \d+ days/);
  await expect(letter).not.toContainText('rhythm');
});
test('what is switched off leaves no trace', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await arrive(page, friends());
  await press(page, 'Module options');
  const menu = page.getByRole('dialog');
  for (const name of [
    'Rhythm and warmth',
    'Gift ideas',
    'Things to ask',
    'Ways to reach someone',
    'Days of remembrance',
  ])
    await menu.getByRole('switch', { name }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Mum/ }).first().click();
  const letter = page.getByRole('region', { name: 'Mum', exact: true });
  await expect(letter).toContainText('Spoke 9 days ago');
  for (const word of ['rhythm', 'Gifts', 'Things to ask', '+49', 'last summer', 'Not now'])
    await expect(letter).not.toContainText(word);
  await expect(page.getByText('Due a hello')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rings' })).toHaveCount(0);
  await press(page, 'Dates');
  await expect(page.getByText(/Remembering/)).toHaveCount(0);
});
test('the capture line knows who is meant', async ({ page }) => {
  await arrive(page, friends());
  const type = async (text: string) => {
    await page.keyboard.press('n');
    await page.getByLabel('Universal quick capture').fill(text);
  };
  await type('called Mum about the garden');
  await expect(page.getByRole('dialog')).toContainText('Called Mum');
  await page.keyboard.press('Enter');
  await expect(toast(page, 'Mum · Spoke today')).toBeVisible();
  await expect(tick(page, 'Mum')).toHaveAttribute('aria-pressed', 'true');
});
test('contacts from a file: who is here already is seen, and only the chosen come in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await arrive(page, friends());
  await page.getByText('Contact files').click();
  await press(page, 'Bring in contacts');
  const card = (name: string, more = '') =>
    `BEGIN:VCARD\r\nVERSION:3.0\r\nFN:${name}\r\n${more}NOTE:Never for others\r\nEND:VCARD\r\n`;
  const sheet = page.getByRole('dialog', { name: 'Bring in contacts' });
  await sheet.getByLabel('Contact file').setInputFiles({
    name: 'phone.vcf',
    mimeType: 'text/vcard',
    buffer: Buffer.from(
      card('Ines Ferreira', 'BDAY:1988-04-02\r\nTEL:+351 910 000 111\r\n') +
        card('Mummy', 'TEL:0151 2345678\r\n') +
        card('Plumber'),
    ),
  });
  await expect(sheet.getByText('Here already as Mum')).toBeVisible();
  const found = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(found.violations.map((v) => v.id)).toEqual([]);
  await sheet.getByRole('button', { name: 'Choose all new' }).click();
  await sheet.getByLabel(/^Plumber/).uncheck();
  await sheet.getByRole('button', { name: 'Bring in 1' }).click();
  await expect(page.getByRole('button', { name: /^Ines Ferreira/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Plumber/ })).toHaveCount(0);
  await expect
    .poll(async () => JSON.stringify(await stored(page, `users/${uid}/modules/people/items`)))
    .toContain('Ines Ferreira');
  const all = JSON.stringify(await stored(page, `users/${uid}/modules/people/items`));
  expect(all).not.toContain('Never for others');
  expect(all).not.toContain('Plumber');
});
test('a gift idea typed in a circle stays in Mine', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const circle = 'circles/garden';
  const shared = company().map(([path, doc]) => {
    const scopes = Reflect.get(doc, 'scopes') as object | undefined;
    return [path, scopes ? { ...doc, scopes: { ...scopes, people: 'full_edit' } } : doc];
  }) as Docs;
  await arrive(page, [
    ...shared,
    person(
      'gran',
      'Grandma',
      { cadenceDays: 14, lastConnected: ago(2), oneIsEnough: true },
      circle,
    ),
    ...talks([['gran', 2, { how: 'call', line: 'Her roses' }, 'Bea']], circle),
  ]);
  await press(page, /^Switch space/);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Garden/ })
    .click();
  const letter = page.getByRole('region', { name: 'Grandma', exact: true });
  await expect(letter).toContainText(/Bea called Grandma on \w+day/);
  await expect(letter).toContainText('People in this circle can read this list');
  await letter.getByLabel('New gift idea').fill('A surprise');
  await letter.getByRole('region', { name: 'Gifts' }).getByRole('button', { name: 'Add' }).click();
  await expect(toast(page, 'A surprise for Grandma · kept in Mine')).toBeVisible();
  await expect(letter.getByRole('button', { name: /^A surprise/ })).toHaveCount(0);
  await expect
    .poll(async () => JSON.stringify(await stored(page, `users/${uid}/modules/people/items`)))
    .toContain('A surprise');
  expect(JSON.stringify(await stored(page, circle))).not.toContain('A surprise');
  await sound(page);
});
