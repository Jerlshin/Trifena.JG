import { makeItem } from '@core/data/item';
import { expect, type Page, test } from '@playwright/test';
import { posting } from '@plugins/money/engine';
import type { Trip } from '@plugins/travel/engine';
import { newTrip } from '@plugins/travel/engine';
import {
  addDaysLocalDate as add,
  diffDaysLocalDate as diff,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { sameCurrency } from '@shared/money/fx';
import type { BaseDocument } from '@shared/schemas/base';
import { screens, sound } from './look';
import { company, offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const today = getTodayLocalDate(zone);
const on = (days: number) => add(today, days);
const lisbon = 'Europe/Lisbon';
type Docs = [string, BaseDocument][];
const trip = (
  id: string,
  title: string,
  from: number,
  to: number,
  more: Partial<Trip> = {},
  root = `users/${uid}`,
): [string, BaseDocument] => [
  `${root}/modules/travel/items/${id}`,
  {
    ...makeItem(
      uid,
      newTrip(
        {
          title,
          destination: title,
          startDate: on(from),
          endDate: on(to),
          currency: 'EUR',
          ...more,
        },
        on(-30),
        [],
      ),
      root !== `users/${uid}`,
    ),
    id,
  },
];
/** Under way today: Lisbon until tomorrow, then Porto. */
const iberia = (root?: string) =>
  trip(
    'iberia',
    'Portugal by train',
    -2,
    5,
    {
      destination: 'Portugal',
      stops: [
        { id: 's1', place: 'Lisbon', from: on(-2), to: on(1), tz: lisbon },
        { id: 's2', place: 'Porto', from: on(1), to: on(5), tz: lisbon },
      ],
      bookings: [
        {
          id: 'b1',
          kind: 'Flight',
          title: 'LH1166 FRA → LIS',
          code: 'K7TQ2P',
          date: on(-2),
          at: '10:05',
          endAt: '12:10',
          endTz: lisbon,
          seat: '14C',
          minor: 18_900,
          paid: true,
        },
        {
          id: 'b2',
          kind: 'Stay',
          title: 'Casa do Bairro',
          code: 'BK-4471',
          date: on(-2),
          at: '15:00',
          endDate: on(1),
          endAt: '11:00',
          tz: lisbon,
          address: 'Rua da Rosa 14, Lisbon',
          minor: 34_200,
        },
        {
          id: 'b3',
          kind: 'Activity',
          sort: 'Restaurant',
          title: 'Taberna da Rua das Flores',
          code: 'TBL-9',
          date: today,
          at: '19:30',
          tz: lisbon,
          address: 'Rua das Flores 103, Lisbon',
        },
        {
          id: 'b4',
          kind: 'Transit',
          title: 'Alfa Pendular to Porto',
          code: 'CP88213',
          date: on(1),
          at: '14:09',
          endAt: '16:58',
          tz: lisbon,
          seat: 'Coach 21, 63',
          minor: 3_250,
        },
        {
          id: 'b5',
          kind: 'Flight',
          title: 'LH1177 OPO → FRA',
          code: 'K7TQ2P',
          date: on(5),
          at: '13:05',
          endAt: '16:55',
          tz: lisbon,
          endTz: zone,
        },
      ],
      plans: [
        { id: 'p1', title: 'Tile museum', day: today, at: '15:00', place: 'Museu do Azulejo' },
        { id: 'p2', title: 'Walk through Alfama', day: today },
        { id: 'p3', title: 'Custard tarts before nine', day: on(1) },
        { id: 'p4', title: 'Bookshop with the red stairs' },
      ],
      packing: [
        { id: 't1', label: 'Passport', packed: true, group: 'Papers' },
        { id: 't2', label: 'Shirts', n: 3, packed: true, group: 'Clothes' },
        { id: 't3', label: 'Rain jacket', packed: false, group: 'Clothes' },
        { id: 't4', label: 'Sunscreen', packed: false, there: true },
      ],
      papers: [
        { id: 'd1', label: 'Passport', until: on(900), where: 'Blue folder' },
        { id: 'd2', label: 'Travel insurance', until: on(3) },
      ],
      budget: 120_000,
      lines: [{ id: 'l1', day: on(-1), by: uid, text: 'The tram that never came.' }],
    },
    root,
  );
const japan = () =>
  trip('japan', 'Two weeks in Japan', 60, 74, {
    destination: 'Tokyo and Kyoto',
    currency: 'JPY',
    budget: 400_000,
    budgetCurrency: 'EUR',
    stops: [
      { id: 's1', place: 'Tokyo', from: on(61), to: on(67), tz: 'Asia/Tokyo' },
      { id: 's2', place: 'Kyoto', from: on(67), to: on(74), tz: 'Asia/Tokyo' },
    ],
    bookings: [
      {
        id: 'b1',
        kind: 'Flight',
        title: 'LH716 FRA → HND',
        code: 'QX83LM',
        date: on(60),
        at: '13:45',
        endDate: on(61),
        endAt: '09:20',
        endTz: 'Asia/Tokyo',
        minor: 84_000,
        currency: 'EUR',
      },
      {
        id: 'b2',
        kind: 'Stay',
        title: 'Ryokan Asakusa',
        code: '',
        date: on(61),
        endDate: on(67),
        tz: 'Asia/Tokyo',
        minor: 96_000,
      },
    ],
    plans: [
      { id: 'p1', title: 'Fish market', day: on(62) },
      { id: 'p2', title: 'Garden of moss', day: on(68), at: '10:00' },
      { id: 'p3', title: 'Paper shop in Nihonbashi' },
      { id: 'p4', title: 'A day in Nara', url: 'https://www.example.org/nara' },
    ],
    packing: [
      { id: 't1', label: 'Passport & visa', packed: true, group: 'Papers' },
      { id: 't2', label: 'Adapter', packed: false },
    ],
  });
const been = (): Docs => [
  trip('alps', 'Above the trees', -100, -97, {
    destination: 'Mittenwald',
    body: 'Fog until noon, then everything at once.',
    bookings: [{ kind: 'Transit', title: 'Regional train', code: '', date: on(-100) }],
    packing: [{ label: 'Boots', packed: true }],
    lines: [{ id: 'l1', day: on(-99), by: uid, text: 'We counted eleven marmots.' }],
    after: 'Thinner socks',
  }),
  trip('rome', 'Rome', -480, -474),
  trip('oslo', 'Oslo', -900, -893),
];
/** Two in the afternoon at home, so the hour of the test run does not decide what comes next. */
const afternoon = new Date(`${today}T13:00:00.000Z`);
async function arrive(page: Page, docs: Docs, theme = 'light', path = '/p/travel') {
  await offlineRates(page);
  await page.clock.setFixedTime(afternoon);
  await settle(page, docs, theme);
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Travel', level: 1 })).toBeVisible();
}
const press = (page: Page, name: string | RegExp) =>
  page
    .getByRole('button', { name, exact: typeof name === 'string' })
    .first()
    .click();

for (const { width, height, theme } of screens)
  test(`every part of Travel is sound, ${width} ${theme}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await arrive(page, [iberia(), japan(), ...been()], theme);
    const look = async (name: string) => {
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/travel-${width}-${theme}-${name}.png`,
          fullPage: !(await page.getByRole('dialog').count()),
        });
      await expect.soft(sound(page), name).resolves.toBeUndefined();
    };
    const phone = width < 700;
    await look('way');
    if (phone)
      for (const tab of ['Today', 'Packing', 'All']) {
        await press(page, tab);
        await look(`way-${tab}`);
      }
    await press(page, /^Two weeks in Japan/);
    await expect(page.getByRole('heading', { name: 'Two weeks in Japan' })).toBeVisible();
    await look('plan');
    if (phone)
      for (const tab of ['Bookings', 'Packing', 'Money']) {
        await press(page, tab);
        await look(`plan-${tab}`);
      }
    await press(page, 'Trip details');
    await look('details');
    await press(page, 'Edit');
    await look('form');
    await page.keyboard.press('Escape');
    await press(page, /^Above the trees/);
    await expect(page.getByText('We counted eleven marmots.')).toBeVisible();
    await look('memory');
    expect(errors).toEqual([]);
  });

const ledger = (tag: string, minor: number, root = `users/${uid}`): Docs => {
  const day = on(-1);
  const rows = posting(root, `spent-${tag}`, {
    kind: 'expense',
    day,
    tz: zone,
    at: `${day}T18:00:00.000Z`,
    by: uid,
    title: 'Tram, tiles and lunch',
    category: 'Travel',
    wallet: 'main',
    amount: -minor,
    currency: 'EUR',
    home: 'EUR',
    homeAmount: -minor,
    fx: sameCurrency(today),
    tags: [tag],
  });
  const wallet = {
    kind: 'wallet',
    title: 'Everyday',
    type: 'Bank',
    currency: 'EUR',
    archived: false,
    tags: [],
    links: [],
    activity: {},
  };
  return [
    [`${root}/modules/money/items/main`, { ...makeItem(uid, wallet, false), id: 'main' }],
    ...rows.map(({ path, data }) => [path, data] as [string, BaseDocument]),
  ];
};
const stored = (page: Page, path: string) =>
  page.evaluate((wanted) => {
    const rows = JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]');
    return rows.find(([at]: [string]) => at === wanted)?.[1]?.payload;
  }, path) as Promise<Trip | undefined>;
const kept = (page: Page, id: string) => stored(page, `users/${uid}/modules/travel/items/${id}`);
const payloadOf = (doc: BaseDocument) => Reflect.get(doc, 'payload') as Trip;
const withPayload = (doc: BaseDocument, payload: Trip): BaseDocument =>
  Object.assign({ ...doc }, { payload });
const part = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
/** "Friday, 1 March" as the page writes it. */
const day = (days: number) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${on(days)}T12:00:00Z`));

test.describe('on a phone, on the way', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  test('the next booking is there without a tap, and its code with one', async ({ page }) => {
    await arrive(page, [iberia(), japan()]);
    const next = part(page, 'Next');
    await expect(next).toContainText('19:30');
    await expect(next).toContainText('Taberna da Rua das Flores');
    await expect(next.getByRole('link', { name: 'Open Rua das Flores 103' })).toBeVisible();
    await expect(next.getByText('TBL-9')).toBeInViewport();
    await next.getByRole('button', { name: /^Copy code/ }).click();
    await expect(next.getByRole('button', { name: /^Copied code/ })).toContainText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('TBL-9');
    // Two taps put something into the bag.
    await press(page, 'Packing');
    await page.getByLabel('Rain jacket').check();
    await expect(part(page, 'Packing')).toContainText(
      'Everything is packed. 1 thing to buy there.',
    );
    await press(page, 'Now');
    await page.getByLabel('A line about today').fill('Tiles in every blue.');
    await press(page, 'Today');
    await expect(page.getByLabel('A line about today')).toHaveValue('Tiles in every blue.');
    await expect
      .poll(async () => (await kept(page, 'iberia'))?.lines?.map((l) => l.text))
      .toEqual(['The tram that never came.', 'Tiles in every blue.']);
  });
  test('starts on Now without a connection', async ({ page, context }) => {
    await arrive(page, [iberia()]);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await expect(part(page, 'Next')).toBeVisible();
    await context.setOffline(true);
    await page.goto('/p/travel');
    await expect(part(page, 'Next')).toContainText('TBL-9');
    await expect(page.getByText('No connection. Everything for today is here.')).toBeVisible();
    await expect(part(page, 'Rest of today')).toContainText('Tile museum');
    await page.getByRole('button', { name: 'Tile museum is done', exact: true }).click();
    await expect(part(page, 'Rest of today')).not.toContainText('Tile museum');
    await context.setOffline(false);
    await expect
      .poll(async () => (await kept(page, 'iberia'))?.plans?.find((p) => p.id === 'p1')?.done)
      .toBe(true);
  });
  test('“Where next?” needs a place and two dates', async ({ page }) => {
    await arrive(page, []);
    await expect(page.getByRole('heading', { name: 'Where next?' })).toBeVisible();
    await sound(page);
    await page.getByLabel('Place').fill('Lisbon');
    await page.getByLabel('First day').fill(on(20));
    await page.getByLabel('Last day').fill(on(18));
    await expect(page.getByText('The last day is before the first one.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Plan this trip' })).toBeDisabled();
    await page.getByLabel('Last day').fill(on(26));
    await press(page, 'Plan this trip');
    await expect(page.getByRole('heading', { name: 'Lisbon' })).toBeVisible();
    await expect(page.getByText('20 days to go')).toBeVisible();
    await expect(page.getByText('Lisbon, 6 nights.')).toBeVisible();
  });
});

test.describe('on a laptop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('a planning evening without a mouse', async ({ page }) => {
    await arrive(page, [japan()]);
    const ideas = part(page, 'Ideas without a day');
    const days = part(page, 'Days');
    const slot = (d: number) => days.locator(`[data-day="${on(d)}"]`);
    await page.getByLabel('Add an idea for Two weeks in Japan').fill('Onsen');
    await page.keyboard.press('Enter');
    const onsen = ideas.getByRole('button', { name: 'Onsen', exact: true });
    await onsen.focus();
    await page.keyboard.press('d');
    await expect(page.getByRole('dialog', { name: 'Which day for Onsen?' })).toBeVisible();
    await page.keyboard.type(String(Number(on(62).slice(8))));
    await page.keyboard.press('Enter');
    await expect(slot(62)).toContainText('Onsen');
    await expect(ideas).not.toContainText('Onsen');
    await expect(page.getByText(`Onsen is on ${day(62)}`).last()).toBeVisible();
    // By hand it goes in front of the fish market.
    await slot(62).getByRole('button', { name: 'Onsen', exact: true }).focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expect(slot(62).locator('.plan-line strong')).toHaveText(['Onsen', 'Fish market']);
    await expect
      .poll(async () =>
        (await kept(page, 'japan'))?.plans?.filter((p) => p.day === on(62)).map((p) => p.title),
      )
      .toEqual(['Onsen', 'Fish market']);
  });
  test('an idea is carried to a day, and back again', async ({ page }) => {
    await arrive(page, [japan()]);
    const drag = async (name: string, target: string) => {
      const grip = page.getByRole('button', { name: `Move ${name}`, exact: true });
      await grip.scrollIntoViewIfNeeded();
      const from = await grip.boundingBox();
      if (!from) throw new Error('nothing to hold');
      await page.mouse.move(from.x + 20, from.y + 20);
      await page.mouse.down();
      await page.mouse.move(from.x + 40, from.y + 30, { steps: 3 });
      const to = await page.locator(target).boundingBox();
      if (!to) throw new Error('nowhere to put it');
      await page.mouse.move(to.x + to.width / 2, to.y + 20, { steps: 8 });
      await page.mouse.up();
    };
    const first = page.locator(`[data-day="${on(60)}"]`);
    await drag('Paper shop in Nihonbashi', `[data-day="${on(60)}"]`);
    await expect(first).toContainText('Paper shop in Nihonbashi');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await drag('Paper shop in Nihonbashi', '.idea-slot');
    await expect(first).not.toContainText('Paper shop in Nihonbashi');
    await expect(part(page, 'Ideas without a day')).toContainText('Paper shop in Nihonbashi');
  });
  test('a pasted confirmation is read here, checked and kept', async ({ page }) => {
    const asked: string[] = [];
    await arrive(page, [japan()]);
    page.on('request', (r) => {
      if (r.method() !== 'GET' || new URL(r.url()).origin !== new URL(page.url()).origin)
        asked.push(r.url());
    });
    await press(page, 'Paste a confirmation');
    const sheet = page.getByRole('dialog', { name: 'Paste a confirmation' });
    const [y, m, d] = on(74).split('-');
    await sheet
      .getByLabel('Text of the confirmation')
      .fill(
        `Your booking reference: ZK4P9T\nLH717 Tokyo Haneda (HND) to Frankfurt (FRA)\nDeparture ${d}.${m}.${y} 12:35\nArrival ${d}.${m}.${y} 19:05`,
      );
    await sheet.getByRole('button', { name: 'Read it' }).click();
    await expect(sheet.getByText('Nothing is saved yet.')).toBeVisible();
    await expect(sheet).toContainText('Code ZK4P9T');
    await sound(page);
    await sheet.getByRole('button', { name: 'Save booking' }).click();
    const ticket = part(page, 'Bookings').getByRole('article').filter({ hasText: 'ZK4P9T' });
    await expect(ticket).toContainText('12:35, Tokyo time');
    await expect(ticket).toContainText('19:05');
    await expect
      .poll(async () => (await kept(page, 'japan'))?.bookings.at(-1))
      .toMatchObject({ code: 'ZK4P9T', tz: 'Asia/Tokyo', endTz: zone, at: '12:35' });
    expect(asked).toEqual([]);
  });
  test('a booking changes and goes, and Undo brings it back', async ({ page }) => {
    await arrive(page, [japan()]);
    const bookings = part(page, 'Bookings');
    await bookings.getByRole('button', { name: /^Ryokan Asakusa \d/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Change booking' });
    await sheet.getByRole('group', { name: 'Check out' }).getByLabel('Day').fill(on(59));
    await expect(sheet.getByText('This ends before it begins.')).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Save booking' })).toBeDisabled();
    await sheet.getByRole('group', { name: 'Check out' }).getByLabel('Day').fill(on(66));
    await sheet.getByRole('button', { name: 'Save booking' }).click();
    await expect(bookings).toContainText('5 nights');
    await bookings.getByRole('button', { name: /^Ryokan Asakusa \d/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
    await expect(bookings).not.toContainText('Ryokan Asakusa');
    await press(page, 'Undo');
    await expect(bookings).toContainText('Ryokan Asakusa');
  });
  test('the days decide where a trip stands, and a person may overrule them', async ({ page }) => {
    // Saved as planned weeks ago, and nobody touched it since.
    const [path, doc] = iberia();
    await arrive(page, [[path, withPayload(doc, { ...payloadOf(doc), phase: 'Planning' })]]);
    await expect(page.getByText('Day 3 of 8')).toBeVisible();
    await expect(page.getByText('Your trip is active.')).toBeVisible();
    await page
      .getByRole('button', { name: /dismiss/i })
      .first()
      .click();
    await page.reload();
    await expect(page.getByText('Day 3 of 8')).toBeVisible();
    await expect(page.getByText('Your trip is active.')).toHaveCount(0);
    await press(page, 'Trip details');
    const stands = page.getByLabel('Where this trip stands');
    await expect(stands).toHaveValue('');
    await stands.selectOption('Memory');
    await page.keyboard.press('Escape');
    await expect(part(page, 'For next time')).toBeVisible();
    await expect
      .poll(() => kept(page, 'iberia'))
      .toMatchObject({ phase: 'Memory', phaseSet: true });
  });
  test('what was spent comes from Money, and without Money there is no word of it', async ({
    page,
  }) => {
    const [path, doc] = iberia();
    const t = payloadOf(doc);
    await arrive(page, [[path, doc], ...ledger(t.envelopeTag, 8_740)]);
    const money = part(page, 'Money');
    // Planned: 342.00 for the room and 32.50 for the train. The flight is paid.
    await expect(money).toContainText('€87.40 spent and €374.50 still planned of €1,200.00.');
    await expect(money).toContainText('€738.10 left.');
    await money.getByRole('button', { name: 'Add expense' }).click();
    await expect(page.getByRole('button', { name: `Remove tag ${t.envelopeTag}` })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.goto('/plugins');
    await page.getByRole('switch', { name: /Money/ }).click();
    await page.goto('/p/travel');
    await expect(money).toContainText('€374.50 of €1,200.00 planned in bookings.');
    await expect(money).not.toContainText('spent');
    await expect(money).not.toContainText('Add expense');
  });
  test('what is switched off leaves no trace', async ({ page }) => {
    await arrive(page, [iberia()]);
    await press(page, 'Module options');
    const menu = page.getByRole('dialog');
    const on = menu.getByRole('switch', { checked: true });
    await expect(on).toHaveCount(6);
    for (let left = 6; left; left--) {
      await on.first().click();
      await expect(on).toHaveCount(left - 1);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByText('Day 3 of 8')).toBeVisible();
    for (const word of ['TBL-9', 'Tile museum', 'Passport', '€', 'tram', 'A line about'])
      await expect(page.locator('.journey')).not.toContainText(word);
    for (const name of ['Packing', 'Bookings', 'Money', 'Papers', 'Ideas without a day'])
      await expect(part(page, name)).toHaveCount(0);
  });
  test('an address opens one trip, and says when there is none', async ({ page }) => {
    await arrive(page, [iberia(), japan()], 'light', '/p/travel/item/japan');
    await expect(page.getByRole('heading', { name: 'Two weeks in Japan' })).toBeVisible();
    await page.goto('/p/travel/item/nowhere');
    await expect(page.getByText('This trip is not here any more.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Portugal by train' })).toHaveCount(0);
  });
  test('the capture line plans a trip and packs for it', async ({ page }) => {
    await arrive(page, []);
    const type = async (text: string) => {
      await page.locator('h1').click();
      await page.keyboard.press('n');
      await page.getByLabel('Universal quick capture').fill(text);
      await expect(page.getByRole('dialog')).toContainText('Travel');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    };
    await type(`trip Oslo ${on(30)} for 4 days`);
    await expect(page.getByRole('heading', { name: 'Oslo' })).toBeVisible();
    await type('pack 3 shirts, charger for Oslo');
    await expect(part(page, 'Packing').getByLabel('shirts × 3')).toBeVisible();
    await expect(part(page, 'Packing').getByLabel('charger')).toBeVisible();
  });
  test('in a circle everybody begins with their own bag, and lines are signed', async ({
    page,
  }) => {
    const circle = 'circles/garden';
    const shared = company().map(([path, doc]) => {
      const scopes = Reflect.get(doc, 'scopes') as Record<string, string> | undefined;
      const { money: _, ...others } = scopes ?? {};
      if (!scopes) return [path, doc];
      // Bea owns this circle, and she keeps its money to herself.
      const role = path.endsWith('_Bea') ? 'owner' : 'editor';
      return [path, { ...doc, role, scopes: { ...others, travel: 'full_edit' } }];
    }) as Docs;
    const [path, doc] = iberia(circle);
    const t = payloadOf(doc);
    const payload: Trip = {
      ...t,
      packing: [
        { id: 'a', label: 'Tent pegs', packed: false, who: uid },
        { id: 'b', label: 'Gas stove', packed: false, who: 'Bea' },
        { id: 'c', label: 'First aid', packed: false },
      ],
      lines: [{ id: 'l', day: today, by: 'Bea', text: 'Rain, and nobody minded.' }],
    };
    await arrive(page, [
      ...shared,
      [path, withPayload(doc, payload)],
      ...ledger(t.envelopeTag, 8_740),
      ...ledger(t.envelopeTag, 5_120, circle),
    ]);
    await press(page, /^Switch space/);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Garden/ })
      .click();
    const bag = part(page, 'Packing');
    await expect(bag.getByLabel('Tent pegs')).toBeVisible();
    await expect(bag.getByLabel('Gas stove')).toHaveCount(0);
    await bag.getByRole('button', { name: 'All', exact: true }).click();
    await expect(bag.locator('.tick-row', { hasText: 'Gas stove' })).toContainText('Bea');
    const line = page.locator('.diary-lines', { hasText: 'nobody minded' });
    await expect(line).toContainText('Bea');
    // Nobody here sees the money of the circle, and what is in Mine stays there.
    await expect(part(page, 'Money')).not.toContainText('spent');
    await expect(part(page, 'Money').getByRole('button', { name: 'Add expense' })).toHaveCount(0);
    await sound(page);
  });
  test('each size of the widget answers its own question', async ({ page }) => {
    await arrive(page, [iberia()]);
    await page.goto('/');
    await press(page, 'Customize');
    const tile = page.locator('.tile').filter({ hasText: 'Portugal by train' });
    if (!(await tile.count())) {
      await press(page, 'Add widget');
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Upcoming & Active Trips/ })
        .click();
      await page.keyboard.press('Escape');
    }
    const answers = {
      '1x1': ['Day 3', 'of 8'],
      '2x1': ['Day 3 of 8', 'Taberna da Rua das Flores', 'Table today, 19:30', 'TBL-9'],
      '2x2': ['Day 3 of 8', 'Lisbon, day 3 of 4.', 'TBL-9'],
      '4x1': ['Lisbon', 'Porto'],
      '4x2': ['Lisbon', 'Porto'],
    };
    for (const [size, words] of Object.entries(answers)) {
      await tile.getByRole('button', { name: size, exact: true }).click();
      for (const word of words) await expect(tile).toContainText(word);
      if (process.env.SHOTS)
        await tile.screenshot({ path: `${process.env.SHOTS}/widget-${size}.png` });
    }
    await sound(page);
  });
  test('on the last day of a year its chart still says Today in one piece', async ({ page }) => {
    const until = (d: string) => diff(today, d as typeof today);
    await offlineRates(page);
    await page.clock.setFixedTime(new Date('2026-12-31T13:00:00.000Z'));
    await settle(page, [trip('alps', 'Above the trees', until('2026-12-29'), until('2027-01-02'))]);
    await page.goto('/p/travel');
    const word = part(page, 'Where you have been').locator('.spans-today');
    await expect(word).toHaveText('Today');
    const lines = await word.evaluate(
      (e) => e.clientHeight / Number.parseFloat(getComputedStyle(e).lineHeight),
    );
    expect(Math.round(lines)).toBe(1);
  });
});
