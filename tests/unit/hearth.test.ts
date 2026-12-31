import { MemoryDocuments } from '@adapters/memory/documents';
import { type CoreEventPayload, subscribeCoreEvents } from '@core/automations/engine';
import { type Change, change } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { type Log, logChange, readLog } from '@core/data/logs';
import { keep } from '@core/data/save';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { CaptureContext, SearchableItem, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/hearth/capture';
import { type HearthEntry, type Meal, ticked, tickFields } from '@plugins/hearth/engine';
import { digest, facts, readMetric, series, timeline } from '@plugins/hearth/insights';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const manifest = defaultPluginRegistry.getById('hearth');
if (!manifest) throw Error('Hearth is not registered');
const zone = 'Europe/Berlin';
const path = 'users/me/modules/hearth/items';
let repo: LocalDocuments;
let events: CoreEventPayload[];
let stop = () => {};
beforeEach(() => {
  localStorage.clear();
  repo = new LocalDocuments('me', Promise.resolve(new MemoryDocuments()), {
    status() {},
    refused: vi.fn(),
  });
  events = [];
  stop = subscribeCoreEvents((e) => void events.push(e));
});
afterEach(() => stop());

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
const entry = (payload: Partial<HearthEntry>): HearthEntry => ({
  kind: 'grocery',
  title: 'Milk',
  body: '',
  tags: [],
  links: [],
  activity: {},
  ...payload,
});
const item = (payload: Partial<HearthEntry>, author = 'me') => makeItem(author, entry(payload));
const holding = (rows: Item<HearthEntry>[], patch: Partial<SpaceContext> = {}) =>
  context({ records: { hearth: rows }, complete: { hearth: true }, ...patch });

// 10 June 2026 is a Wednesday.
const line = (raw: string, patch: Partial<CaptureContext> = {}) =>
  match(raw, {
    today: '2026-06-10',
    timezone: zone,
    currency: 'EUR',
    spaceType: 'personal',
    weekStart: 'monday',
    index: [],
    ...patch,
  });
const off = (...names: string[]) => ({
  settings: { features: Object.fromEntries(names.map((n) => [n, false])) },
});
const chips = (raw: string) => line(raw)?.previewChips.map((c) => c.label);

describe('the capture line', () => {
  it('reads groceries, meals and wishes and says what will be stored', () => {
    expect(line('buy milk, eggs, 2 bread')?.previewTitle).toBe('Milk, Eggs, 2 Bread');
    expect(chips('buy milk, eggs, 2 bread')).toEqual(['Groceries · 3 things']);
    expect(chips('groceries: oat milk')).toEqual(['Groceries']);
    expect(chips('dinner fri: lasagne')?.[0]).toMatch(/^Dinner Fri.*12/);
    expect(chips('lunch tomorrow: soup')).toEqual(['Lunch tomorrow']);
    expect(chips('wish: kettle 45€')?.[0]).toBe('Wishlist');
    expect(chips('wish: kettle 45€')?.[1]).toMatch(/45/);
    expect(chips('buy milk tomorrow')).toEqual(['Groceries', 'Needed tomorrow']);
  });
  it.each([
    'buy tickets tomorrow',
    'buy tickets for friday',
    'groceries 45€',
    'buy-in meeting',
    'dinner with Sam friday',
    'dinner 32€',
    'wish Sam a happy birthday',
    'wished for rain',
    'milk',
    'grocery',
    'read about bread',
    'home insurance renewal',
  ])('leaves “%s” to other rooms', (raw) => expect(line(raw)).toBeNull());
  it('knows a household by what it has bought before', () => {
    const index = [
      { id: 'a', pluginId: 'hearth', title: 'Kimchi', tags: [] },
    ] as unknown as SearchableItem[];
    expect(line('buy kimchi tomorrow')).toBeNull();
    expect(line('buy kimchi tomorrow', { index })).not.toBeNull();
    expect(line('buy a tent')?.confidence).toBeLessThan(line('buy milk')?.confidence ?? 0);
  });
  it('stays silent for parts that are switched off', () => {
    expect(line('buy milk', off('groceries'))).toBeNull();
    expect(line('dinner fri: soup', off('meals'))).toBeNull();
    expect(line('wish: kettle', off('wishlists'))).toBeNull();
  });
  it('stores one row for each thing, on its shelf, and undoes all of them', async () => {
    const there = item({ title: 'Eggs', checked: false });
    await repo.write([change(path, there)]);
    const found = line('buy milk, eggs, 2 bread');
    const done = await commit(holding([there]), found?.parsedPayload ?? {});
    if (!done.ok) throw Error(done.why);
    // The eggs were on the list, so the answer does not claim to have added them.
    expect(done.label).toBe('Milk, 2 Bread · Groceries');
    const news = (row: Item<HearthEntry>) => row.id !== there.id;
    const rows = (await repo.all<Item<HearthEntry>>(path)).filter(news);
    expect(rows.map((r) => [r.payload.title, r.payload.aisle, r.payload.qty]).sort()).toEqual([
      ['Bread', 'Bakery', 2000],
      ['Milk', 'Dairy & Cold', undefined],
    ]);
    // Writing something down is no activity. Buying it is.
    expect(rows.every((r) => !Object.keys(r.payload.activity).length)).toBe(true);
    expect(rows.every((r) => r.payload.checked === false)).toBe(true);
    done.undo?.();
    const after = (await repo.all<Item<HearthEntry>>(path)).filter(news);
    expect(after.every((r) => r.deletedAt)).toBe(true);
    const twice = await commit(holding([there]), line('buy eggs')?.parsedPayload ?? {});
    expect(twice).toEqual({ ok: false, why: 'Already on the list: Eggs.' });
  });
  it('plans a meal into the log, with the recipe of that name', async () => {
    const soup = item({ kind: 'recipe', title: 'Lentil soup' });
    const ctx = holding([soup]);
    const today = getTodayLocalDate(zone);
    const done = await commit(ctx, {
      as: 'meal',
      slot: 'dinner',
      day: today,
      title: 'lentil soup',
    });
    expect(done).toMatchObject({ ok: true, label: 'Lentil soup · Dinner today' });
    const log = await readLog<Meal>(ctx, 'hearth', { startDate: today, endDate: today });
    expect(Object.values(log)).toEqual([
      { by: 'me', title: 'Lentil soup', state: 'planned', recipe: soup.id },
    ]);
    if (done.ok) done.undo?.();
    expect(await readLog(ctx, 'hearth', { startDate: today, endDate: today })).toEqual({});
    const visitor = { ...ctx, viewerUid: 'guest', effectiveScope: 'full_edit' as const };
    expect(await commit(visitor, { as: 'meal', slot: 'dinner', day: today, title: 'x' })).toEqual({
      ok: false,
      why: 'You can look here, but not add anything.',
    });
  });
});

describe('what a save says', () => {
  it('speaks of a purchase when something is ticked, and only then', () => {
    const milk = item({ checked: false });
    keep(context(), 'hearth', milk);
    expect(events.map((e) => e.event)).toEqual(['record.created']);
    const day = getTodayLocalDate(zone);
    const bought = {
      ...milk,
      revision: 2,
      payload: { ...milk.payload, ...ticked(milk.payload, true, day, 'me') } as HearthEntry,
    };
    keep(context(), 'hearth', bought, { before: milk });
    expect(events.map((e) => e.event)).toEqual(['record.created', 'record.completed']);
    expect(bought.payload).toMatchObject({ boughtOn: day, boughtBy: 'me', activity: { [day]: 1 } });
    expect(ticked(bought.payload, false, day, 'me')).toEqual({
      checked: false,
      boughtOn: undefined,
      boughtBy: undefined,
      activity: {},
    });
  });
  it('lets others tick a grocery and nothing else', () => {
    const helps = manifest.helps as unknown as (p: HearthEntry, uid: string) => string[];
    expect(helps(entry({}), 'x')).toEqual([...tickFields]);
    expect(helps(entry({ kind: 'recipe' }), 'x')).toEqual([]);
    expect(helps(entry({ kind: 'wishlist' }), 'x')).toEqual([]);
    const changed = Object.keys(ticked(entry({}), true, '2026-06-10', 'me'));
    expect(changed.every((f) => (tickFields as readonly string[]).includes(f))).toBe(true);
  });
  it('wants to see a wish on its day and nothing else', () => {
    const soon = manifest.soon as unknown as (p: HearthEntry, today: string) => string | undefined;
    expect(soon(entry({ kind: 'wishlist', revealAt: '2026-12-24' }), '2026-06-10')).toBe(
      '2026-12-24',
    );
    expect(soon(entry({ kind: 'wishlist', revealAt: '2026-06-09' }), '2026-06-10')).toBeUndefined();
    expect(soon(entry({ kind: 'grocery', revealAt: '2026-12-24' }), '2026-06-10')).toBeUndefined();
  });
  it('accepts every record of earlier versions unchanged', () => {
    for (const old of [
      entry({ aisle: 'Pantry', checked: true }),
      entry({ kind: 'recipe', dayOfWeek: 'Friday', ingredients: ['2 lemons', 'thyme'] }),
      entry({ kind: 'recipe', dayOfWeek: 'Unplanned', ingredients: [] }),
      entry({ kind: 'wishlist', recipientUid: 'me', priceHint: '~€45', revealAt: 'someday' }),
    ])
      expect(manifest.payloadSchema?.safeParse(old).data).toEqual(old);
    expect(manifest.payloadSchema?.safeParse(entry({ qty: 1.5 })).success).toBe(false);
  });
});

describe('what other rooms learn', () => {
  const range = { startDate: '2026-06-01', endDate: '2026-06-30' };
  const soup = item({ kind: 'recipe', title: 'Soup', tags: ['winter'] });
  const rows = [
    soup,
    item({ title: 'Milk', checked: true, boughtOn: '2026-06-03', activity: { '2026-06-03': 1 } }),
    item({ title: 'Rice', checked: false, tags: ['winter'] }),
    item({ kind: 'wishlist', title: 'Lamp', revealAt: '2026-06-20' }),
  ];
  beforeEach(async () => {
    const place = { root: 'users/me', plugin: 'hearth', uid: 'me' };
    const meals: [string, Meal][] = [
      ['2026-06-03_dinner_a', { title: 'Soup', recipe: soup.id, state: 'cooked' }],
      ['2026-06-03_lunch_b', { title: 'Rolls', state: 'cooked' }],
      ['2026-06-04_dinner_c', { title: 'Soup', recipe: soup.id, state: 'left' }],
      ['2026-06-05_dinner_d', { title: 'Out', state: 'out' }],
      ['2026-06-06_dinner_e', { title: 'Soup', recipe: soup.id, state: 'planned' }],
      ['2026-07-01_dinner_f', { title: 'Soup', recipe: soup.id, state: 'cooked' }],
    ];
    let logs: Log<Meal>[] = [];
    for (const [key, meal] of meals) {
      await repo.write([logChange(place, key.slice(0, 10), key, meal, { logs })]);
      logs = await repo.page<Log<Meal>>('users/me/modules/hearth/logs');
    }
  });
  it('counts meals cooked at home, by hand: two on the third', async () => {
    const [all, cooked] = await series(holding(rows), range);
    expect(all?.points).toEqual([{ date: '2026-06-03', value: 3 }]);
    expect(cooked?.points).toEqual([{ date: '2026-06-03', value: 2 }]);
    expect(await readMetric?.(holding(rows), 'hearth.cooked', range)).toEqual({
      value: 2,
      asOf: '2026-06-30',
    });
    expect(
      await digest?.(
        holding(rows),
        range,
        [all, cooked].filter((s) => !!s),
      ),
    ).toEqual({
      headline: '2 meals cooked at home',
      highlights: ['1 thing bought'],
    });
  });
  it('tells The River what was cooked and when a wish has its day', async () => {
    const told = (await timeline?.(holding(rows), range)) ?? [];
    expect(told.map((e) => [e.date, e.title]).sort()).toEqual([
      ['2026-06-03', 'Cooked · Rolls'],
      ['2026-06-03', 'Cooked · Soup'],
      ['2026-06-20', 'Wish day · Lamp'],
    ]);
  });
  it('answers about a day and a tag', async () => {
    const day = await facts?.(holding(rows), { about: { day: '2026-06-06' } });
    expect(day?.map((f) => [f.label, f.formatted])).toEqual([['Soup', 'Dinner']]);
    const tag = await facts?.(holding(rows), { about: { tag: 'winter' } });
    expect(tag?.map((f) => [f.label, f.formatted])).toEqual([
      ['Soup', 'Recipe'],
      ['Rice', 'To buy'],
    ]);
  });
  it('leaves no trace of a part that is off', async () => {
    const none = holding(rows, off('groceries', 'meals', 'wishlists'));
    expect((await series(none, range)).flatMap((s) => s.points)).toEqual([]);
    expect(await timeline?.(none, range)).toEqual([]);
    expect(await facts?.(none, { about: { tag: 'winter' } })).toEqual([]);
    expect(await facts?.(none, { about: { day: '2026-06-03' } })).toEqual([]);
    expect(await readMetric?.(none, 'hearth.cooked', range)).toBeNull();
  });
  it('never asks whether a wish is taken care of', async () => {
    const read = vi.spyOn(repo, 'read');
    const page = vi.spyOn(repo, 'page');
    const ctx = holding(rows, { spaceType: 'circle', spaceId: 'c' });
    await Promise.all([series(ctx, range), timeline?.(ctx, range)]);
    await facts?.(ctx, { about: { tag: 'winter' } });
    await manifest.exportAdapter?.exportJson(ctx);
    const asked = [...read.mock.calls, ...page.mock.calls].map(([p]) => p);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.some((p) => /claim/i.test(p))).toBe(false);
  });
});

describe('two phones', () => {
  it('keep each other’s ticks and plans, also when one of them was offline', async () => {
    const server = new MemoryDocuments();
    // Without a connection a write is not refused. It waits.
    let connect = () => {};
    const connected = new Promise<void>((resolve) => {
      connect = resolve;
    });
    const patchy = Object.assign(Object.create(server) as MemoryDocuments, {
      write: (changes: Change[]) => connected.then(() => server.write(changes)),
    });
    const phone = (id: string, store: MemoryDocuments) =>
      new LocalDocuments(id, Promise.resolve(store), { status() {}, refused: vi.fn() });
    const [milk, eggs] = [item({ title: 'Milk' }), item({ title: 'Eggs' })];
    await server.write([change(path, milk), change(path, eggs)]);
    const at = phone('home', server);
    const shop = phone('shop', patchy);
    const buy = (repo: LocalDocuments, row: Item<HearthEntry>) =>
      repo.post([
        change(path, {
          ...row,
          revision: 2,
          payload: { ...row.payload, ...ticked(row.payload, true, '2026-06-10', 'me') },
        }),
      ]);
    const planned = (repo: LocalDocuments, key: string, title: string) =>
      repo.post([
        logChange<Meal>({ root: 'users/me', plugin: 'hearth', uid: 'me' }, '2026-06-11', key, {
          title,
          state: 'planned',
        }),
      ]);
    buy(shop, milk);
    planned(shop, '2026-06-11_dinner_a', 'Soup');
    buy(at, eggs);
    planned(at, '2026-06-11_dinner_b', 'Tart');
    const both = async () => {
      const rows = await server.page<Item<HearthEntry>>(path);
      const [log] = await server.page<Log<Meal>>('users/me/modules/hearth/logs');
      return [
        rows.filter((r) => r.payload.checked).length,
        Object.values(log?.marks ?? {})
          .map((m) => m.title)
          .sort(),
      ];
    };
    await vi.waitFor(async () => expect(await both()).toEqual([1, ['Tart']]));
    connect();
    await vi.waitFor(async () => expect(await both()).toEqual([2, ['Soup', 'Tart']]));
  });
});
