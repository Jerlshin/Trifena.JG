import { MemoryDocuments } from '@adapters/memory/documents';
import { type CoreEventPayload, subscribeCoreEvents } from '@core/automations/engine';
import { change, revise } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { deskOf, keepItem } from '@core/data/save';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { CaptureContext, SearchableItem, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/travel/capture';
import { bookingsOf, newTrip, packingOf, type Trip } from '@plugins/travel/engine';
import { metrics, readMetric, series, timeline } from '@plugins/travel/insights';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const zone = 'Europe/Berlin';
const today = getTodayLocalDate(zone);
const manifest = createDefaultPluginRegistry().getById('travel');
let server: MemoryDocuments;
let repo: LocalDocuments;
let events: CoreEventPayload[];
let stop = () => {};
const local = () =>
  new LocalDocuments('me', Promise.resolve(server), { status() {}, refused: vi.fn() });
const context = (patch: Partial<SpaceContext> = {}): SpaceContext => ({
  repo,
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  timezone: zone,
  currency: 'EUR',
  manifest,
  ...patch,
});
const circle = (patch: Partial<SpaceContext> = {}) =>
  context({ spaceType: 'circle', spaceId: 'home', ...patch });
const path = (root = 'users/me') => `${root}/modules/travel/items`;
const items = (root?: string) => repo.all<Item<Trip>>(path(root));
const trip = (title: string, from: number, to: number, patch: Partial<Trip> = {}) =>
  makeItem('me', {
    ...newTrip(
      {
        title,
        destination: title,
        startDate: add(today, from),
        endDate: add(today, to),
        currency: 'EUR',
      },
      today,
      [],
    ),
    ...patch,
  });
async function seed(list: Item<Trip>[], root?: string) {
  for (const item of list) await server.write([change(path(root), item)]);
}
const title = ({ id, payload }: Item<Trip>): SearchableItem => ({
  id,
  pluginId: 'travel',
  entityType: 'items',
  title: payload.title,
  tags: payload.tags,
  routePath: '',
  updatedAt: '',
});
const reading = (list: Item<Trip>[], patch: Partial<CaptureContext> = {}): CaptureContext => ({
  today: '2027-02-01' as Day,
  timezone: zone,
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index: list.map(title),
  ...patch,
});
const read = (text: string, list: Item<Trip>[] = [], patch: Partial<CaptureContext> = {}) =>
  match(text, reading(list, patch));
async function type(text: string, list: Item<Trip>[] = [], ctx = context()) {
  const found = read(text, list, { today, spaceType: ctx.spaceType });
  if (!found) throw Error(`Nobody read "${text}"`);
  return commit(ctx, found.parsedPayload);
}
beforeEach(() => {
  localStorage.clear();
  server = new MemoryDocuments();
  repo = local();
  events = [];
  stop = subscribeCoreEvents((e) => events.push(e));
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

// ---- The capture line ----

it('reads a trip with its place and days', () => {
  const days = (text: string) => {
    const p = read(text)?.parsedPayload;
    return p && [p.place, p.startDate, p.endDate];
  };
  expect(days('trip Lisbon 12-18 May')).toEqual(['Lisbon', '2027-05-12', '2027-05-18']);
  expect(days('trip to Lisbon from 28 Apr to 3 May')).toEqual([
    'Lisbon',
    '2027-04-28',
    '2027-05-03',
  ]);
  expect(days('plan a trip to são tomé 2027-05-12 to 2027-05-18')).toEqual([
    'São tomé',
    '2027-05-12',
    '2027-05-18',
  ]);
  expect(days('Trip Porto 12 May for 4 days')).toEqual(['Porto', '2027-05-12', '2027-05-15']);
  expect(days('trip Porto 12 May for 4 nights')).toEqual(['Porto', '2027-05-12', '2027-05-16']);
  expect(days('trip Porto 12 May for a week')).toEqual(['Porto', '2027-05-12', '2027-05-18']);
  expect(read('trip Lisbon 12-18 May #family')).toMatchObject({
    previewTitle: 'Lisbon',
    parsedPayload: { place: 'Lisbon', tags: ['family'] },
    previewChips: [{ label: 'New trip' }, {}, { label: '6 nights' }, { label: '#family' }],
  });
});

it('leaves everything alone that is no trip and nothing to pack', () => {
  const list = [trip('Lisbon', 10, 16)];
  for (const text of [
    'trip hazard on the stairs',
    'trip to the dentist tomorrow',
    'trip Lisbon',
    'trip 12-18 May',
    'the trip was wonderful',
    'tripod 12-18 May',
    'journeyman work 12-18 May',
    'pack up the office',
    'pack the car',
    'pack my bags',
    'pack lunch',
    'pack snacks for tomorrow',
    'package from the shop',
    'packing',
  ])
    expect([text, read(text, list)]).toEqual([text, null]);
  // Without any trip there is no list this could belong to.
  expect(read('pack sunscreen')).toBeNull();
});

it('says what it will pack and for which trip', () => {
  const list = [trip('Lisbon in spring', 10, 16), trip('Oslo', 40, 45)];
  expect(read('pack sunscreen', list)).toMatchObject({
    previewTitle: 'Sunscreen',
    previewChips: [{ label: 'To pack' }, { label: 'For your next trip' }],
  });
  expect(read('pack 3 shirts, charger for oslo', list)).toMatchObject({
    previewTitle: 'Shirts × 3 and Charger',
    previewChips: [{}, { label: 'For Oslo' }, { label: '2 things' }],
    parsedPayload: { name: 'oslo' },
  });
  // Nobody goes to "the kids", so the words stay together.
  expect(read('pack snacks for the kids', list)?.previewTitle).toBe('Snacks for the kids');
});

it('stores a trip with a tag of its own', async () => {
  const result = await type('trip Lisbon 12-18 May');
  expect(result).toMatchObject({ ok: true });
  await type('trip Lisbon 12-18 May');
  const tags = (await items()).map((t) => t.payload.envelopeTag).sort();
  expect(tags[0]).toMatch(/^lisbon-\d{4}-05$/);
  expect(tags[1]).toBe(`${tags[0]}-2`);
  if (result.ok) {
    expect(result.label).toMatch(/^Lisbon · /);
    result.undo?.();
  }
  expect((await items()).filter((t) => !t.deletedAt)).toHaveLength(1);
});

it('packs for the next trip, adds nothing twice and takes it back', async () => {
  const over = trip('Oslo', -30, -20);
  const next = trip('Lisbon', 10, 16, {
    packing: [{ label: 'Passport', packed: true }],
  });
  const later = trip('Porto', 40, 45);
  await seed([over, later, next]);
  const list = [over, next, later];
  const result = await type('pack sunscreen, 2 hats', list);
  expect(result).toMatchObject({ ok: true, label: 'Sunscreen and Hats · to pack for Lisbon' });
  const packing = async (id: string) =>
    (await items()).find((t) => t.id === id)?.payload.packing.map((p) => [p.label, p.n, p.packed]);
  expect(await packing(next.id)).toEqual([
    ['Passport', undefined, true],
    ['Sunscreen', undefined, false],
    ['Hats', 2, false],
  ]);
  expect(await type('pack passport', list)).toEqual({
    ok: false,
    why: 'That is on the list for Lisbon already.',
  });
  expect(await type('pack boots for Oslo', list)).toMatchObject({
    ok: false,
    why: 'Oslo is over already, so there is nothing to pack for it.',
  });
  expect(await type('pack umbrella for porto', list)).toMatchObject({
    ok: true,
    label: 'Umbrella · to pack for Porto',
  });
  if (result.ok) result.undo?.();
  expect(await packing(next.id)).toEqual([['Passport', undefined, true]]);
});

it('says why nothing was packed', async () => {
  const over = trip('Oslo', -30, -20);
  await seed([over]);
  expect(await type('pack boots', [over])).toMatchObject({
    ok: false,
    why: expect.stringMatching(/^There is no trip ahead/),
  });
  const off = context({ settings: { features: { packing: false } } });
  expect(await type('pack boots', [over], off)).toEqual({
    ok: false,
    why: 'Packing is switched off in Travel.',
  });
});

it('puts a thing typed in a circle into one’s own bag, and only where that is allowed', async () => {
  const ours = trip('Lisbon', 10, 16);
  await seed([ours], 'circles/home');
  await type('pack sunscreen', [ours], circle());
  const [stored] = await items('circles/home');
  expect(stored?.payload.packing[0]).toMatchObject({ label: 'Sunscreen', who: 'me' });
  const theirs = { ...trip('Oslo', 10, 16), author: 'you' };
  await seed([theirs], 'circles/home');
  const limited = circle({ effectiveScope: 'contribute' });
  expect(await type('pack boots for Oslo', [ours, theirs], limited)).toMatchObject({ ok: false });
});

// ---- Two phones ----

it('keeps the ticks of two phones that were both offline', async () => {
  const shared = trip('Lisbon', 1, 6, {
    packing: ['Passport', 'Charger', 'Boots'].map((label, i) => ({
      id: `p${i}`,
      label,
      packed: false,
    })),
  });
  await seed([shared], 'circles/home');
  const both = [local(), local()];
  const tick = async (store: LocalDocuments, label: string) => {
    const ctx = circle({ repo: store });
    const [item] = await store.all<Item<Trip>>(path('circles/home'));
    if (!item) throw Error('Missing trip');
    const packing = packingOf(item.payload).map((p) =>
      p.label === label ? { ...p, packed: true } : p,
    );
    return () => {
      const next = revise(item, { payload: { ...item.payload, packing } });
      return keepItem(deskOf(ctx, 'travel'), next, item).saved;
    };
  };
  // Both read before either writes, so the second one starts from an old copy.
  const [first, second] = await Promise.all([
    tick(both[0] as LocalDocuments, 'Passport'),
    tick(both[1] as LocalDocuments, 'Boots'),
  ]);
  await first?.();
  // The same stamp would mean the same edit, and a test is fast enough to give both one.
  await new Promise((later) => setTimeout(later, 5));
  await second?.();
  const [stored] = await local().all<Item<Trip>>(path('circles/home'));
  expect(stored?.payload.packing.map((p) => [p.label, p.packed])).toEqual([
    ['Passport', true],
    ['Charger', false],
    ['Boots', true],
  ]);
});

// ---- What other rooms hear ----

it('leaves the stage of a trip out of its ordinary events', async () => {
  await type('trip Lisbon 12-18 May');
  expect(events.map((e) => e.event)).toEqual(['record.created']);
});

it('counts trips by their first day and nights once they are slept', async () => {
  // Away since three days ago: three nights so far, and tonight is not over.
  await seed([trip('Now', -3, 4), trip('Then', -20, -18), trip('Soon', 5, 9)]);
  const range = { startDate: add(today, -30), endDate: add(today, 30) };
  const [trips, nights] = await series(context(), range);
  expect(trips).toMatchObject({ seriesId: 'travel.trips', correlatable: false });
  expect(trips?.points.map((p) => p.date)).toEqual([-20, -3, 5].map((n) => add(today, n)));
  expect(nights?.points.map((p) => p.date)).toEqual(
    [-20, -19, -3, -2, -1].map((n) => add(today, n)),
  );
  expect((await metrics?.(context()))?.map((m) => m.id)).toEqual(['travel.nights']);
  expect(await readMetric?.(context(), 'travel.nights', range)).toMatchObject({ value: 5 });
  expect(await readMetric?.(context(), 'travel.other', range)).toBeNull();
});

it('shows The River a stretch and its bookings on the clocks of their places', async () => {
  const lisbon = trip('Lisbon', 1, 6, {
    phase: 'Planning',
    bookings: [
      {
        id: 'out',
        kind: 'Flight',
        title: 'LH1166',
        code: 'SECRET1',
        date: add(today, 1),
        at: '10:05',
        endAt: '12:10',
        endTz: 'Europe/Lisbon',
      },
      {
        id: 'room',
        kind: 'Stay',
        title: 'Casa',
        code: '',
        date: add(today, 1),
        endDate: add(today, 6),
        endAt: '11:00',
        tz: 'Europe/Lisbon',
      },
    ],
  });
  await seed([lisbon]);
  const range = { startDate: today, endDate: add(today, 10) };
  const all = (await timeline?.(context(), range)) ?? [];
  expect(all.map((e) => [e.title, e.date, e.endDate, e.at, e.minutes])).toEqual([
    ['Lisbon', add(today, 1), add(today, 6), undefined, undefined],
    // 10:05 in Berlin to 12:10 in Lisbon is 3 h 05.
    ['Departs: LH1166', add(today, 1), undefined, '10:05', 185],
    ['Check in: Casa', add(today, 1), undefined, undefined, undefined],
    ['Check out: Casa', add(today, 6), undefined, '11:00', undefined],
  ]);
  expect(JSON.stringify(all)).not.toMatch(/SECRET1|Planning|days? away/);
  expect(all.at(-1)?.subtitle).toBe('Stay · Lisbon time · 5 days later · Lisbon');
  const off = context({ settings: { features: { bookings: false } } });
  expect(await timeline?.(off, range)).toHaveLength(1);
  expect(await timeline?.(context(), { startDate: add(today, 7), endDate: add(today, 9) })).toEqual(
    [],
  );
});

// ---- Older records ----

it('reads a trip of an older app and gives it back unchanged but for one edit', () => {
  const old = {
    title: 'Three weeks at home',
    destination: 'Kochi, India',
    startDate: '2027-05-12',
    endDate: '2027-06-01',
    currency: 'INR',
    phase: 'Planning',
    envelopeTag: 'kochi',
    packing: [{ label: 'Passport & visa', packed: true }],
    bookings: [{ kind: 'Flight', title: 'FRA → COK', code: 'K7TQ2P', date: '2027-05-12' }],
    body: '',
    tags: ['kochi'],
    links: [],
    activity: {},
  };
  const parsed = manifest?.payloadSchema?.parse(old) as Trip;
  expect(parsed).toEqual(old);
  expect(manifest?.payloadSchema?.safeParse({ ...old, phase: 'Someday' }).success).toBe(false);
  expect(bookingsOf(parsed)[0]).toMatchObject({ id: 'b0', code: 'K7TQ2P' });
});
