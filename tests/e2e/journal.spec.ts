import { expect, type Page, test } from '@playwright/test';
import type { LocalDateString as Day } from '../../shared/dates/localDate';
import { base } from '../../src/core/data/documents';
import {
  answerId,
  blankDay,
  type DayPage,
  type Moods,
  moodIndex,
} from '../../src/plugins/journal/engine';
import { lookUp, screens, sound } from './look';
import { company, offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
/** A Thursday morning, 09:40 in Berlin. */
const morning = new Date('2026-05-14T07:40:00.000Z');
const today = '2026-05-14' as Day;
const later = (minutes: number) => new Date(morning.getTime() + minutes * 60_000);
const path = `users/${uid}/modules/journal/items`;
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('main').getByRole('button', { name, exact: typeof name === 'string' });
const mood = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Mood', exact: true }).getByRole('button', { name });
const energy = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Energy', exact: true }).getByRole('button', { name });
const line = (page: Page) => page.getByLabel(/^One line about/);
const thread = (page: Page) => page.getByRole('region', { name: 'Moments of this day' });

/** Pages as they lie in the store, with the numbers of their months. */
function diary(pages: Record<string, Partial<DayPage>>) {
  const docs = new Map<string, Record<string, unknown>>();
  for (const [day, page] of Object.entries(pages)) {
    const blank = blankDay(uid, day as Day);
    const item = { ...blank, revision: 1, payload: { ...blank.payload, ...page } };
    docs.set(`${path}/${day}`, item as never);
    for (const { path: at, data } of moodIndex(path, item)) {
      const known = docs.get(at) as unknown as Moods | undefined;
      const marks = { ...known?.marks, ...(data as Moods).marks };
      docs.set(at, { ...base(at.split('/').at(-1) ?? ''), ...data, marks, revision: 1 });
    }
  }
  return [...docs] as [string, unknown][];
}
const spring = () =>
  diary({
    // Written by the first version: no moments, no answers.
    '2025-05-14': { mood: 4, energy: 3, line: 'Lilac on the way home', body: 'A long walk.' },
    '2026-05-03': { mood: 2, energy: 4, line: 'Too many things at once' },
    '2026-05-04': { body: 'Only words today, about the **harbour**.' },
    '2026-05-05': { mood: 5, energy: 5, gratitude: ['Bread from the neighbour', '', ''] },
    '2026-05-06': { mood: 4, energy: 2, gratitude: ['Quiet', 'Rain', ''] },
  });
async function open(
  page: Page,
  docs: [string, unknown][] = [],
  size = { width: 1440, height: 900 },
  theme = 'light',
) {
  await page.clock.setFixedTime(morning);
  await page.setViewportSize(size);
  await offlineRates(page);
  await settle(page, docs, theme);
  await page.goto('/p/journal');
  await expect(page.getByRole('heading', { name: 'How is today?', level: 1 })).toBeVisible();
  await expect(mood(page, 'Good')).toBeVisible();
}
const stored = (page: Page, part = '/modules/journal/items/') =>
  page.evaluate(
    (at) =>
      (JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, never][])
        .filter(([key]) => key.includes(at))
        .map(([, doc]) => doc as { id: string; deletedAt: string | null; payload: DayPage }),
    part,
  );
const pageOf = async (page: Page, day = today as string) =>
  (await stored(page)).find((d) => d.id === day)?.payload;
/** The list of switches at the top of the room. */
async function flip(page: Page, name: string) {
  await button(page, 'Module options').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('switch', { name, exact: true }).click();
  await sheet.getByRole('button', { name: /close/i }).first().click();
  await expect(sheet).toHaveCount(0);
}

test('two taps on a phone, and an evening that leaves the morning alone', async ({ page }) => {
  await open(page, [], { width: 390, height: 844 });
  let taps = 0;
  const tap = async (target: ReturnType<typeof mood>) => {
    taps++;
    await target.click();
  };
  // Mood, energy and the line are on the first screen, with nothing to scroll.
  for (const part of [mood(page, 'Good'), energy(page, 'Low'), line(page)])
    expect((await part.boundingBox())?.y).toBeLessThan(700);
  await tap(mood(page, 'Good'));
  await tap(energy(page, 'Low'));
  expect(taps).toBe(2);
  await expect.poll(async () => (await pageOf(page))?.energy).toBe(2);
  expect((await pageOf(page))?.moments).toMatchObject([{ at: '09:40', mood: 4, energy: 2 }]);

  // Half past eight in the evening. The row is empty again, and a new moment begins with a tap.
  await page.clock.setFixedTime(later(650));
  await page.reload();
  await expect(mood(page, 'Good')).toHaveAttribute('aria-pressed', 'false');
  await mood(page, 'Low').click();
  await line(page).fill('A long queue');
  await expect.poll(async () => (await pageOf(page))?.moments?.length).toBe(2);
  await expect
    .poll(async () => (await pageOf(page))?.moments)
    .toMatchObject([
      { at: '09:40', mood: 4, energy: 2 },
      { at: '20:30', mood: 2, text: 'A long queue' },
    ]);
  expect(await pageOf(page)).toMatchObject({ mood: 3, line: 'A long queue' });
  // The first is still there to be opened and corrected.
  await thread(page).getByRole('button', { name: /09:40/ }).click();
  await expect(mood(page, 'Good')).toHaveAttribute('aria-pressed', 'true');
  await thread(page).getByRole('button', { name: 'Take this one away' }).click();
  await expect(thread(page).getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(thread(page).getByRole('listitem')).toHaveCount(2);
});

test('an evening at the desk without a mouse', async ({ page }) => {
  await open(page, spring());
  await page.keyboard.press('n');
  await expect(mood(page, 'Rough')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(mood(page, 'Steady')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('e');
  const body = page.getByRole('textbox', { name: 'Your page' });
  await expect(body).toBeFocused();
  await page.keyboard.type('Grüße aus Köln. வணக்கம், நன்றி.');
  // While writing the calendar steps back.
  await expect(page.getByRole('region', { name: 'Journal calendar' })).toHaveCSS('opacity', '0');
  // Closing the page in the middle of a sentence loses nothing.
  await page.goto('about:blank');
  await page.goto('/p/journal');
  await expect(body).toHaveValue('Grüße aus Köln. வணக்கம், நன்றி.');
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('j');
  await expect(page.getByRole('heading', { name: /Wednesday/ })).toBeVisible();
  await page.keyboard.press('t');
  await expect(page.getByRole('heading', { name: /Thursday/ })).toBeVisible();
  await page.keyboard.press('/');
  await expect(page.getByLabel('Search in everything you wrote')).toBeFocused();
  await page.keyboard.type('வணக்கம்');
  await expect(page.getByRole('status').filter({ hasText: '1 page' })).toBeVisible();
});

test('two devices without a connection, and both moments stay', async ({ page, context }) => {
  await open(page);
  const second = await context.newPage();
  await second.goto('/p/journal');
  await expect(mood(second, 'Good')).toBeVisible();
  await context.setOffline(true);
  await mood(page, 'Bright').click();
  // One clock for both windows, so it moves on between the two.
  await second.clock.setFixedTime(later(200));
  await mood(second, 'Low').click();
  await line(second).fill('Second device');
  await expect(page.getByText('Draft saved on this device')).toBeVisible();
  await expect(second.getByText('Draft saved on this device')).toBeVisible();
  await context.setOffline(false);
  await expect
    .poll(async () => (await pageOf(page))?.moments?.map((m) => [m.at, m.mood, m.text]))
    .toEqual([
      ['09:40', 5, undefined],
      ['13:00', 2, 'Second device'],
    ]);
  expect(await stored(page)).toHaveLength(1);
});

test('two texts that clash are both kept, found again and put together', async ({
  page,
  context,
}) => {
  await open(page);
  const second = await context.newPage();
  await second.clock.setFixedTime(morning);
  await second.goto('/p/journal');
  const body = (p: Page) => p.getByRole('textbox', { name: 'Your page' });
  await expect(body(second)).toBeVisible();
  await context.setOffline(true);
  await body(page).fill('Written at the desk');
  await body(second).fill('Written on the train');
  await expect(page.getByText('Draft saved on this device')).toBeVisible();
  await expect(second.getByText('Draft saved on this device')).toBeVisible();
  await context.setOffline(false);
  await expect.poll(async () => (await stored(page)).length).toBe(2);
  const texts = (await stored(page)).map((d) => d.payload.body).sort();
  expect(texts).toEqual(['Written at the desk', 'Written on the train']);
  // Weeks later the page still says so.
  await second.close();
  await page.reload();
  await expect(page.getByText('Two versions.')).toBeVisible();
  await button(page, 'Look at both').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Written at the desk');
  await expect(sheet).toContainText('Written on the train');
  await sheet.getByRole('button', { name: /^Keep all: The other version/ }).click();
  await sheet.getByRole('button', { name: /^Save/ }).click();
  await sheet.getByRole('button', { name: 'Move to Trash' }).click();
  await expect(page.getByText('Two versions.')).toHaveCount(0);
  // One page is left with the chosen words. The other waits in Trash and is not destroyed.
  await expect.poll(async () => (await stored(page)).filter((d) => !d.deletedAt).length).toBe(1);
  expect(await stored(page)).toHaveLength(2);
  const copy = (await stored(page)).find((d) => d.deletedAt);
  expect(['Written at the desk', 'Written on the train']).toContain(copy?.payload.body);
  await expect.poll(async () => (await pageOf(page))?.body).toBe(copy?.payload.body);
});

test('the third of May opens the third of May', async ({ page }) => {
  await open(page, spring());
  // From the calendar.
  await button(page, /3 May 2026, mood low, energy good/).click();
  await expect(page.getByRole('heading', { name: 'How was this day?', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sunday 3 May' })).toBeVisible();
  await expect(line(page)).toHaveValue('Too many things at once');
  // A page of an earlier version is not rewritten by being looked at.
  expect(await pageOf(page, '2026-05-03')).not.toHaveProperty('moments');
  // From the year.
  await button(page, 'Year').click();
  await expect(page.getByText('You wrote on 4 days in 2026.')).toBeVisible();
  await page.getByText('Show as a table').first().click();
  // By its address, and by one that leads nowhere.
  await page.goto('/p/journal/item/2026-05-04');
  await expect(page.getByRole('heading', { name: 'Monday 4 May' })).toBeVisible();
  await page.goto('/p/journal/item/2026-06-01');
  await expect(page.getByText('That day has not come yet. This is today.')).toBeVisible();
  await page.goto('/p/journal/item/nothing');
  await expect(page.getByText('There is no page at this address.')).toBeVisible();
  // From the River, which says that there is a page and not what is on it.
  await page.goto('/river');
  const entry = page.getByRole('main').getByText('A page in your journal').first();
  await expect(entry).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('Too many things');
  await expect(page.getByRole('main')).not.toContainText('harbour');
  await entry.click();
  await expect(page.getByRole('heading', { name: /How was this day/ })).toBeVisible();
});

test('words are found in the Journal and nowhere else', async ({ page }) => {
  await open(page, spring());
  await expect(page.getByRole('region', { name: 'A year ago' })).toContainText('Lilac');
  await button(page, 'Pages').click();
  await page.getByLabel('Search in everything you wrote').fill('harb');
  const found = button(page, /4 May.*harbour/);
  await expect(found).toBeVisible();
  await button(page, 'Grateful for').click();
  await expect(page.getByText('Gratitude on 2 days')).toBeVisible();
  await expect(button(page, /Quiet · Rain/)).toBeVisible();

  const palette = async (query: string) => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('dialog').getByRole('combobox').fill(query);
  };
  await palette('harbour');
  await expect(page.getByRole('dialog')).toContainText('harbour');
  await expect(page.getByRole('dialog')).not.toContainText('Only words today');
  await expect(page.getByRole('dialog')).not.toContainText('Search my journal');
  await page.keyboard.press('Escape');
  await flip(page, 'Show my journal in the palette');
  await palette('harbour');
  await expect(page.getByRole('dialog')).toContainText('Only words today');
  await page.getByRole('option', { name: /Search my journal/ }).click();
  await expect(page.getByLabel('Search in everything you wrote')).toHaveValue('harbour');
  // And off again, without a trace.
  await flip(page, 'Show my journal in the palette');
  await palette('harbour');
  await expect(page.getByRole('dialog')).not.toContainText('Only words today');
});

test('a line from the palette is added to the page that is open', async ({ page }) => {
  await open(page);
  await mood(page, 'Good').click();
  await line(page).fill('Written by hand');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog').getByRole('combobox').fill('mood 4/5, energy 3 great call');
  await page.getByRole('option', { name: /^Capture “mood/ }).click();
  await page.getByLabel('Universal quick capture').press('Enter');
  await expect
    .poll(async () => JSON.stringify((await pageOf(page))?.moments))
    .toContain('great call');
  expect(JSON.stringify((await pageOf(page))?.moments)).toContain('Written by hand');
});

test('the week begins on the chosen day and names what it does not know', async ({ page }) => {
  await open(page, spring());
  await button(page, 'Week').click();
  await expect(page.getByRole('heading', { name: '11 May to 17 May' })).toBeVisible();
  await page.getByLabel('What gave you life this week?').fill('The garden');
  await expect
    .poll(async () => (await stored(page)).some((d) => d.id === 'w_2026-05-11'))
    .toBe(true);
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Region', exact: true }).click();
  await page.getByRole('button', { name: 'sunday', exact: false }).first().click();
  await page.goto('/p/journal');
  await button(page, 'Week').click();
  await expect(page.getByRole('heading', { name: '10 May to 16 May' })).toBeVisible();
  // The same week, begun on the other day. Its words are shown and stay one page.
  await expect(page.getByLabel('What gave you life this week?')).toHaveValue('The garden');
  await expect(page.getByRole('listitem').getByRole('button').first()).toHaveAccessibleName(
    /^Sun 10 May/,
  );
  await expect(page.getByText('Gathering your week…')).toHaveCount(0);
});

test('a part that is switched off leaves nothing behind', async ({ page }) => {
  await open(page, spring());
  await mood(page, 'Good').click();
  await expect(thread(page)).toBeVisible();
  const parts = [
    ['Energy meter', page.getByRole('group', { name: 'Energy', exact: true })],
    ['Words for feelings', page.getByText('A word for how it feels')],
    ['Daily gratitude lines', page.getByLabel('Gratitude 1')],
    ['On-this-day flashbacks', page.getByRole('region', { name: 'A year ago' })],
    ['Moments', thread(page)],
  ] as const;
  for (const [name, part] of parts) {
    await expect(part).toBeVisible();
    await flip(page, name);
    await expect(part).toHaveCount(0);
  }
  // Without moments the day is one page with one mood, as it always was.
  await mood(page, 'Bright').click();
  await expect.poll(async () => (await pageOf(page))?.mood).toBe(5);
  await expect.poll(async () => (await pageOf(page))?.moments?.length ?? 1).toBe(1);
});

test('questions of one’s own, a word, a help line and a cover', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('region', { name: 'A question of yours' })).toHaveCount(0);
  await button(page, 'Module options').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Where you find help on a heavy day').fill('Call Anna');
  await sheet.getByText('Questions of your own').last().click();
  for (const question of ['What did I dream?', 'What waits today?']) {
    await sheet.getByLabel('Question for the morning').fill(question);
    await page.keyboard.press('Enter');
    await expect(sheet.getByRole('button', { name: `Remove “${question}”` })).toBeVisible();
  }
  await sheet.getByRole('switch', { name: 'Cover the page' }).click();
  await sheet.getByRole('button', { name: /close/i }).first().click();
  await expect(page.getByText('Call Anna')).toBeVisible();
  const asked = page.getByRole('region', { name: 'A question of yours' });
  await expect(asked.getByRole('textbox')).toHaveCount(1);
  // Passing over a question keeps nothing.
  await asked.getByRole('button', { name: 'Another question' }).click();
  expect(await pageOf(page)).toBeUndefined();
  await asked.getByRole('textbox').fill('A letter');
  await expect.poll(async () => (await pageOf(page))?.answers?.length).toBe(1);
  await page.getByText('A word for how it feels').click();
  await button(page, 'uneasy').click();
  await page.getByLabel('Your own word').fill('Fernweh');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await pageOf(page))?.moments?.[0]?.feelings)
    .toEqual(['uneasy', 'fernweh']);
  // Six minutes later nobody has touched anything.
  await page.clock.setFixedTime(later(6));
  const cover = page.getByRole('region', { name: 'Covered page' });
  await expect(cover).toBeVisible({ timeout: 15_000 });
  await expect(asked).toHaveCount(0);
  await cover.getByRole('button', { name: 'Open the page' }).click();
  await expect(asked.getByRole('textbox')).toHaveValue('A letter');
});

test('what was going on stays outside until a line is put on the page', async ({ page }) => {
  await open(page, [
    [
      `users/${uid}/modules/notes/items/n1`,
      {
        ...base('n1'),
        author: uid,
        shared: false,
        revision: 1,
        createdAt: morning.toISOString(),
        updatedAt: morning.toISOString(),
        payload: {
          title: 'Balcony plan',
          body: '',
          folder: 'General',
          tags: [],
          links: [],
          activity: {},
          pinned: false,
        },
      },
    ],
  ]);
  // A link leads to the note, also when no other room has been opened on this device.
  const body = page.getByRole('textbox', { name: 'Your page' });
  await body.pressSequentially('See [[Balc');
  await page.getByRole('option', { name: /Balcony plan/ }).click();
  const linked = page.getByRole('region', { name: 'Linked on this page' });
  await expect(linked.getByRole('button', { name: 'Balcony plan' })).toBeVisible();
  await body.fill('');
  await expect(linked).toHaveCount(0);
  await page.getByText('What was going on').click();
  const put = button(page, /Put “.*Balcony plan.*” on the page/);
  await expect(put).toBeVisible();
  expect((await pageOf(page))?.body ?? '').toBe('');
  await put.click();
  await expect(body).toHaveValue(/- .*Balcony plan/);
  await body.fill('');
  await body.pressSequentially('See [[Balc');
  await page.getByRole('option', { name: /Balcony plan/ }).click();
  await linked.getByRole('button', { name: 'Balcony plan' }).click();
  await expect(page).toHaveURL(/\/p\/notes/);
});

test('a circle sees questions and never a page', async ({ page }) => {
  await open(page, [...spring(), ...(company(today) as [string, unknown][])]);
  await line(page).fill('For nobody else');
  await expect.poll(async () => (await pageOf(page))?.line).toBe('For nobody else');
  // The bar went away while the line was written.
  await lookUp(page);
  await page.getByRole('button', { name: /Switch space/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Garden/ })
    .click();
  await expect(page.getByLabel('Your answer')).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('For nobody else');
  await expect(mood(page, 'Good')).toHaveCount(0);
  const shared = await page.evaluate(() =>
    (JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, unknown][])
      .filter(([key]) => !/^users\/[^/]+\/(modules\/journal|trash)/.test(key))
      .map((row) => JSON.stringify(row))
      .filter((row) => /For nobody else|Lilac|harbour|Too many things/.test(row)),
  );
  expect(shared).toEqual([]);
});

test('earlier answers come newest first, as far back as there are any', async ({ page }) => {
  const answers = Array.from({ length: 70 }).flatMap((_, i) => {
    // Every other day, and a long silence before the oldest ones.
    const back = i < 60 ? 2 + i * 2 : 300 + i;
    const prompt = new Date(Date.UTC(2026, 4, 14) - back * 864e5).toISOString().slice(0, 10);
    const id = answerId(prompt, uid);
    const answer = {
      ...base(id),
      revision: 1,
      prompt,
      author: uid,
      question: `Q ${i}`,
      body: `A ${i}`,
    };
    return ['answers', 'receipts'].map(
      (kind) => [`circles/garden/${kind}/${id}`, answer] as [string, unknown],
    );
  });
  await open(page, [...(company(today) as [string, unknown][]), ...answers]);
  await page.getByRole('button', { name: /Switch space/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Garden/ })
    .click();
  const row = button(page, /^Q \d+/);
  await expect(row.first()).toHaveAccessibleName(/^Q 0/);
  const before = await row.count();
  await button(page, 'Load earlier').click();
  await expect.poll(() => row.count()).toBeGreaterThan(before);
  for (let i = 0; i < 6 && (await row.count()) < 70; i++) {
    const now = await row.count();
    await button(page, 'Load earlier').click();
    await expect.poll(() => row.count()).toBeGreaterThan(now);
  }
  await expect(row).toHaveCount(70);
  await expect(row.last()).toHaveAccessibleName(/^Q 69/);
  await expect(button(page, 'Load earlier')).toHaveCount(0);
  await row.last().click();
  await expect(page.getByText('A 69')).toBeVisible();
});

test('the card on the first screen and the sheet write on the same page', async ({ page }) => {
  await open(page);
  await page.goto('/');
  const card = page.locator('.widget').filter({ hasText: '10-Second Check-In' });
  await card.getByRole('group', { name: 'Mood' }).getByRole('button', { name: 'Good' }).click();
  await card.getByRole('group', { name: 'Energy' }).getByRole('button', { name: 'Low' }).click();
  // Leaving at once loses nothing.
  await page.goto('/p/journal');
  await expect(mood(page, 'Good')).toHaveAttribute('aria-pressed', 'true');
  await expect(energy(page, 'Low')).toHaveAttribute('aria-pressed', 'true');
  await expect(thread(page).getByRole('listitem')).toHaveCount(1);
  // The sheet over the open page takes the same moment further.
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog').getByRole('combobox').fill('Add a moment');
  await page
    .getByRole('option', { name: /Add a moment/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Add a moment', exact: true }).click();
  await sheet.getByLabel(/^One line about/).fill('From the sheet');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(line(page)).toHaveValue('From the sheet');
  await expect.poll(async () => (await pageOf(page))?.moments?.length).toBe(1);
});

/** Five weeks with moods, feelings and words, so every picture has something to draw. */
const full = () =>
  diary(
    Object.fromEntries(
      Array.from({ length: 36 }, (_, i) => {
        const day = new Date(Date.UTC(2026, 3, 9 + i)).toISOString().slice(0, 10);
        return [
          day,
          {
            mood: 1 + ((i * 7) % 5),
            energy: 1 + ((i * 3) % 5),
            line: i % 3 ? '' : 'A line',
            moments: [
              {
                id: `m${i}`,
                at: '08:00',
                mood: 1 + ((i * 7) % 5),
                energy: 1 + ((i * 3) % 5),
                feelings: i % 2 ? ['calm'] : ['tired', 'sad'],
                ...(i % 3 ? {} : { text: 'A line' }),
              },
            ],
          },
        ];
      }),
    ),
  );
test('the year answers when a picture is touched', async ({ page }) => {
  await open(page, full());
  await button(page, 'Year').click();
  await expect(page.getByText(/Chosen most often: \w+, on 18 days/)).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: /^calm/ }).last().click();
  await expect(
    page.getByRole('region', { name: 'Days with calm' }).getByRole('button'),
  ).toHaveCount(18);
  await page.getByLabel('Read a month').selectOption('2026-04');
  await expect(button(page, /^Open Thu 9 Apr/)).toBeVisible();
  const download = page.waitForEvent('download');
  await button(page, 'Book of 2026').click();
  expect((await download).suggestedFilename()).toBe('trifena-journal-2026.html');
});
for (const { width, height, theme } of screens)
  test(`sound at ${width} in ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, full(), { width, height }, theme);
    await page.getByText('A word for how it feels').click();
    await page.getByText('What was going on').click();
    await sound(page);
    for (const tab of ['Week', 'Year', 'Pages']) {
      await button(page, tab).click();
      await expect(page.getByText('Gathering your week…')).toHaveCount(0);
      await sound(page);
    }
    await button(page, 'Module options').click();
    await sound(page);
  });
