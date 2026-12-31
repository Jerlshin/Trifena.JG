import { makeItem } from '@core/data/item';
import { expect, type Page, test } from '@playwright/test';
import type { Trip } from '@plugins/travel/engine';
import { newTrip } from '@plugins/travel/engine';
import { addDaysLocalDate as add, getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { screens, sound } from './look';
import { offlineRates, settle, uid, zone } from './seed';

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
  trip('japan', 'Autumn in Japan', 60, 74, {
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
    await press(page, /^Autumn in Japan/);
    await expect(page.getByRole('heading', { name: 'Autumn in Japan' })).toBeVisible();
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
