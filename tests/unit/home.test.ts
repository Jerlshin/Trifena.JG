import { MemoryDocuments } from '@adapters/memory/documents';
import { type CoreEventPayload, subscribeCoreEvents } from '@core/automations/engine';
import { type Change, change } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { type Log, logChange, readLog } from '@core/data/logs';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { CaptureContext, SearchableItem, SpaceContext } from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { commit, findDone, findMonths, match, root } from '@plugins/home/capture';
import { careOf, type HomeEntry, helpFields, type Work } from '@plugins/home/engine';
import {
  digest,
  exportCsv,
  facts,
  metrics,
  readMetric,
  series,
  timeline,
} from '@plugins/home/insights';
import { markDone, reach } from '@plugins/home/work';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const manifest = defaultPluginRegistry.getById('home');
if (!manifest) throw Error('Upkeep is not registered');
const zone = 'Europe/Berlin';
const path = 'users/me/modules/home/items';
const now = getTodayLocalDate(zone);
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
const entry = (payload: Partial<HomeEntry>): HomeEntry => ({
  kind: 'chore',
  title: 'Descale the kettle',
  room: 'Kitchen',
  body: '',
  tags: [],
  links: [],
  activity: {},
  ...payload,
});
const item = (payload: Partial<HomeEntry>, author = 'me') => makeItem(author, entry(payload));
const holding = (rows: Item<HomeEntry>[], patch: Partial<SpaceContext> = {}) =>
  context({ records: { home: rows }, complete: { home: true }, ...patch });
const range = (startDate: string, endDate: string) => ({ startDate, endDate });

// 10 June 2026 is a Wednesday.
const titles = [
  'Descale the kettle',
  'Clean the oven',
  'Clean the extractor filter',
  'Washing machine',
  'Mow the lawn',
  'Change the sheets',
];
const index = titles.map(
  (title, i): SearchableItem => ({
    id: `h${i}`,
    pluginId: 'home',
    entityType: 'items',
    title,
    tags: [],
    routePath: '/p/home',
    updatedAt: '',
  }),
);
const line = (raw: string, patch: Partial<CaptureContext> = {}) =>
  match(raw, {
    today: '2026-06-10',
    timezone: zone,
    currency: 'EUR',
    spaceType: 'personal',
    weekStart: 'monday',
    index,
    ...patch,
  });
const chips = (raw: string, patch: Partial<CaptureContext> = {}) =>
  line(raw, patch)?.previewChips.map((c) => c.label);

describe('one line of text', () => {
  it('says that something was done', () => {
    expect(line('descaled kettle')).toMatchObject({
      previewTitle: 'Descale the kettle',
      parsedPayload: { as: 'done', id: 'h0', day: '2026-06-10' },
    });
    expect(chips('descaled the kettle yesterday 20 min 12€')).toEqual([
      'Done yesterday',
      '20 min',
      '€12.00',
    ]);
    expect(line('mown the lawn')?.previewTitle).toBe('Mow the lawn');
    expect(line('Changed sheets')?.previewTitle).toBe('Change the sheets');
    expect(line('done: clean the oven')?.previewTitle).toBe('Clean the oven');
  });
  it('never guesses which chore was meant', () => {
    for (const raw of [
      'cleaned',
      'cleaned up my inbox',
      'cleaned the car',
      'descale kettle',
      'descaled kettle tomorrow',
      'changed my mind about the sheets',
      'needed milk',
      'met Bea',
    ])
      expect(line(raw), raw).toBeNull();
    const twins = [{ title: 'Clean oven left' }, { title: 'Clean oven right' }];
    expect(findDone('cleaned oven', twins)).toBeUndefined();
  });
  it('adds a chore with the rhythm that was named', () => {
    expect(line('chore clean oven every 90 days')).toMatchObject({
      previewTitle: 'Clean oven',
      parsedPayload: { every: { n: 90, unit: 'day' }, room: 'Home' },
    });
    expect(chips('chore clean oven in the kitchen every 3 months 45 min')).toEqual([
      'Every 3 months',
      'Kitchen',
      'Not yet done',
      '45 min',
    ]);
    expect(chips('clean oven every 45 days')?.[0]).toBe('Every 45 days');
    expect(chips('chore bleed the radiators each october')).toEqual([
      'Each October',
      'First on 1 October',
    ]);
    expect(chips('chore water the ferns every monday')).toEqual(['Every week', 'First on 15 June']);
    expect(chips('chore wipe the shelves')?.[0]).toBe('Every 14 days');
    expect(chips('chore dust in the Blue Room', { settings: { rooms: ['Blue room'] } })).toContain(
      'Blue room',
    );
  });
  it('adds a thing with its price and day', () => {
    expect(line('asset boiler')).toMatchObject({
      previewTitle: 'Boiler',
      parsedPayload: { as: 'asset', room: 'Home' },
    });
    expect(chips('asset espresso machine 450€ bought 3 May 2024 in the kitchen')).toEqual([
      'Asset',
      'Kitchen',
      '€450.00',
      'Bought on 3 May 2024',
    ]);
  });
  it('leaves everything else to other rooms', () => {
    for (const raw of [
      'home insurance renewal',
      'home insurance renewal every year',
      'asset allocation review',
      'asset management course',
      'clean oven',
      'maintenance window at 5pm',
      'homework every day',
      'buy a new kettle',
      'call the landlord every month',
      'chore',
    ])
      expect(line(raw), raw).toBeNull();
  });
  it('is silent for parts that are off', () => {
    const settings = { features: { chores: false } };
    expect(line('chore clean oven', { settings })).toBeNull();
    expect(line('descaled kettle', { settings })).toBeNull();
    expect(line('asset boiler', { settings: { features: { assets: false } } })).toBeNull();
    expect(chips('asset boiler 900€', { settings: { features: { costs: false } } })).toEqual([
      'Asset',
    ]);
  });
  it('knows months and the root of a verb', () => {
    expect(findMonths('each april and november')?.value).toEqual([4, 11]);
    expect(findMonths('in october')).toBeNull();
    expect(findMonths('in april, june and sept')?.value).toEqual([4, 6, 9]);
    expect(findMonths('marching band')).toBeNull();
    for (const [a, b] of [
      ['descaled', 'descale'],
      ['swept', 'sweeping'],
      ['mopped', 'mop'],
      ['tidied', 'tidy'],
      ['filters', 'filter'],
      ['washed', 'wash'],
      ['glasses', 'glass'],
      ['replaced', 'replacing'],
    ])
      expect(root(a ?? ''), a).toBe(root(b ?? ''));
  });
});

const logOf = (ctx: SpaceContext) => readLog<Work>(ctx, 'home', range('2020-01-01', '2099-12-31'));
const stored = (id: string, at = path) => repo.read<Item<HomeEntry>>(`${at}/${id}`);
const parsed = (raw: string, id?: string) => {
  const found = line(raw, { today: now });
  return { ...found?.parsedPayload, ...(id ? { id } : {}) };
};

describe('storing a line', () => {
  it('keeps a chore that nobody has done yet', async () => {
    const ctx = context();
    const kept = await commit(ctx, parsed('chore clean oven every 90 days'));
    expect(kept).toMatchObject({ ok: true, label: 'Clean oven · Every 90 days' });
    const [row] = await repo.page<Item<HomeEntry>>(path);
    expect(row?.payload).toMatchObject({
      kind: 'chore',
      notYet: true,
      cadenceDays: 90,
      every: { n: 90, unit: 'day' },
      activity: {},
    });
    expect(row?.payload.lastDone).toBeUndefined();
    // Adding is not doing (F-14).
    expect((await series(ctx, range(add(now, -7), now)))[0]?.points).toEqual([]);
  });
  it('marks a chore as done, with one way back for both', async () => {
    const five = item({
      every: { n: 5, unit: 'year' },
      cadenceDays: 1825,
      lastDone: '2021-06-01',
      activity: { '2021-06-01': 1 },
      soon: '2026-06-01',
    });
    await repo.write([change(path, five)]);
    const ctx = context();
    const kept = await commit(ctx, parsed('descaled kettle 20 min 12€', five.id));
    expect(kept).toMatchObject({
      ok: true,
      label: 'Descale the kettle · Done today · 20 min · €12.00',
    });
    expect((await stored(five.id))?.payload).toMatchObject({
      lastDone: now,
      activity: { '2021-06-01': 1, [now]: 1 },
      cost: { minor: 1200, currency: 'EUR', day: now },
    });
    expect(Object.values(await logOf(ctx))).toEqual([
      { by: 'me', kind: 'done', mins: 20, minor: 1200, currency: 'EUR', was: '2021-06-01' },
    ]);
    expect(events.map((e) => e.on)).toEqual([undefined, 'chore.done', 'chore.cost']);
    if (kept.ok) kept.undo?.();
    await vi.waitFor(async () =>
      expect((await stored(five.id))?.payload.lastDone).toBe('2021-06-01'),
    );
    const back = (await stored(five.id))?.payload;
    expect(back).toMatchObject({ activity: { '2021-06-01': 1 }, soon: '2026-06-01' });
    expect(back?.cost).toBeUndefined();
    await vi.waitFor(async () => expect(await logOf(ctx)).toEqual({}));
    // Taking it back is no event.
    expect(events).toHaveLength(3);
  });
  it('says so when it cannot', async () => {
    const thing = item({ kind: 'asset', title: 'Washing machine' });
    await repo.write([change(path, thing)]);
    const as = { as: 'done', day: now, title: 'x' };
    expect(await commit(context(), { ...as, id: thing.id })).toMatchObject({ ok: false });
    expect(await commit(context(), { ...as, id: 'gone' })).toEqual({
      ok: false,
      why: '“x” is not here any more.',
    });
    const mine = item({});
    await repo.write([change(path, mine)]);
    const look = context({ readOnly: true, effectiveScope: 'view_only' });
    expect(await commit(look, { ...as, id: mine.id })).toMatchObject({ ok: false });
  });
});

describe('in a circle', () => {
  const at = 'circles/c1/modules/home/items';
  const circle = (scope: SpaceContext['effectiveScope']) =>
    context({ spaceType: 'circle', spaceId: 'c1', effectiveScope: scope });
  it('a helper marks a chore of someone else as done and changes nothing more', async () => {
    const chore = {
      ...item({ turns: ['me', 'bea'], turn: 'me', notYet: true, asset: undefined }, 'bea'),
      shared: true,
    };
    await repo.write([change(at, chore)]);
    const ctx = circle('contribute');
    expect(reach(ctx, chore)).toBe('help');
    markDone(
      ctx,
      chore,
      { day: now, cost: { minor: 500, currency: 'EUR' } },
      { active: ['me', 'bea'] },
    );
    await vi.waitFor(async () => expect((await stored(chore.id, at))?.revision).toBe(2));
    const next = (await stored(chore.id, at))?.payload as unknown as Record<string, unknown>;
    const before = chore.payload as unknown as Record<string, unknown>;
    const touched = [...new Set([...Object.keys(next), ...Object.keys(before)])].filter(
      (name) => JSON.stringify(next[name]) !== JSON.stringify(before[name]),
    );
    // The rules refuse the whole commit if anything else is among them (R-3).
    for (const name of touched) expect(helpFields).toContain(name);
    expect(next).toMatchObject({ lastBy: 'me', turn: 'bea', lastDone: now });
    // The cost stands in the history, which everyone may write to.
    expect(Object.values(await logOf(ctx))).toMatchObject([{ by: 'me', minor: 500 }]);
  });
  it('says the same as the manifest about what a helper may change', () => {
    const helps = manifest.helps as unknown as (p: HomeEntry, uid: string) => readonly string[];
    expect(helps(entry({}), 'me')).toEqual([...helpFields]);
    expect(helps(entry({ kind: 'asset' }), 'me')).toEqual([]);
  });
  it('a viewer and a thing are left alone', () => {
    expect(reach(circle('comment'), item({}, 'bea'))).toBe('look');
    expect(reach(circle('contribute'), item({ kind: 'asset' }, 'bea'))).toBe('look');
    expect(reach(circle('contribute'), item({}, 'me'))).toBe('edit');
    expect(reach(circle('full_edit'), item({}, 'bea'))).toBe('edit');
    const capped = { ...item({}), cap: 'view_only' as const };
    expect(reach(context(), capped)).toBe('edit');
  });
});

describe('the manifest', () => {
  const { happened, finished, soon, payloadSchema } = manifest as unknown as {
    happened: (a: unknown, b: unknown) => string[];
    finished: (a: unknown, b: unknown) => boolean;
    soon: (p: unknown, today: string) => string | undefined;
    payloadSchema: { safeParse: (p: unknown) => { success: boolean } };
  };
  it('tells done from moved, taken back and added', () => {
    const p = entry({ activity: { '2026-06-01': 1 } });
    const more = entry({ activity: { '2026-06-01': 1, '2026-06-09': 1 } });
    expect(happened(p, more)).toEqual(['chore.done']);
    expect(finished(p, more)).toBe(true);
    expect(happened(more, p)).toEqual([]);
    expect(happened(p, entry({ activity: { '2026-06-02': 1 } }))).toEqual([]);
    expect(happened(undefined, more)).toEqual([]);
  });
  it('speaks of a cost once, and again when the amount changes', () => {
    const cost = { minor: 500, currency: 'EUR', day: '2026-06-01' };
    const p = entry({ activity: { '2026-06-01': 1 }, cost });
    expect(happened(entry({}), p)).toEqual(['chore.done', 'chore.cost']);
    expect(happened(p, { ...p, title: 'Kettle' })).toEqual([]);
    expect(happened(p, { ...p, cost: { ...cost, day: '2026-06-02' } })).toEqual([]);
    expect(happened(p, { ...p, cost: { ...cost, minor: 600 } })).toEqual(['chore.cost']);
  });
  it('reads records of earlier versions', () => {
    const old = {
      kind: 'chore',
      title: 'Descale the kettle',
      room: 'Kitchen',
      cadenceDays: 45,
      lastDone: '2026-05-01',
      body: '',
      tags: [],
      links: [],
      activity: { '2026-05-01': 1 },
    };
    expect(payloadSchema.safeParse(old).success).toBe(true);
    expect(soon(old, '2026-06-10')).toBe('2026-06-15');
    const thing = { ...old, kind: 'asset', warrantyUntil: '2026-08-01', serial: 'X' };
    expect(payloadSchema.safeParse(thing).success).toBe(true);
    expect(soon(thing, '2026-06-10')).toBe('2026-06-02');
    expect(payloadSchema.safeParse({ ...old, months: [13] }).success).toBe(false);
  });
});

describe('what other rooms hear', () => {
  const kettle = item({
    cadenceDays: 30,
    lastDone: add(now, -40),
    activity: { [add(now, -40)]: 1, [add(now, -3)]: 0 },
    tags: ['tea'],
  });
  const oven = item({
    title: 'Clean the oven',
    every: { n: 20, unit: 'day' },
    lastDone: add(now, -5),
    activity: { [add(now, -5)]: 2 },
    mins: 45,
  });
  const boiler = item({
    kind: 'asset',
    title: 'Boiler',
    room: 'Cellar',
    warrantyUntil: add(now, 70),
    // Earlier versions counted the day it was added.
    activity: { [add(now, -4)]: 1 },
  });
  const rows = [kettle, oven, boiler];
  const place = { root: 'users/me', plugin: 'home', uid: 'me' };
  const noted = (day: Day, id: string, work: Work) =>
    logChange<Work>(place, day, `${id}_${day}_n1`, work);
  const month = range(add(now, -30), now);
  async function setting(patch: Partial<SpaceContext> = {}) {
    const euro = { minor: 18_000, currency: 'EUR' };
    for (const c of [
      noted(add(now, -5), oven.id, { kind: 'done', mins: 50, minor: 450, currency: 'EUR' }),
      noted(add(now, -8), boiler.id, { kind: 'repair', ...euro, line: 'New pump' }),
      noted(add(now, -9), boiler.id, { kind: 'done', minor: 9000, currency: 'CHF' }),
      noted(add(now, -7), kettle.id, { kind: 'skip' }),
    ])
      await repo.write([c]);
    return holding(rows, patch);
  }
  it('counts jobs, not things that were added', async () => {
    const ctx = await setting();
    // The oven twice and one service of the boiler.
    const [done] = await series(ctx, month);
    expect(done?.points.map((p) => p.value)).toEqual([1, 2]);
    expect((await metrics?.(ctx))?.map((m) => m.id)).toEqual(['home.done', 'home.spent']);
    expect(await readMetric?.(ctx, 'home.done', month)).toEqual({ value: 3, asOf: now });
    // 4.50 and 180 in the home currency. The francs are not mixed in.
    expect(await readMetric?.(ctx, 'home.spent', month)).toEqual({ value: 18_450, asOf: now });
    expect(await readMetric?.(ctx, 'home.other', month)).toBeNull();
    const told = await digest?.(ctx, month, [done ?? ({} as never)]);
    expect(told?.headline).toBe('3 jobs done around the house');
    expect(told?.highlights).toEqual(['In 2 rooms', '€184.50 noted for upkeep']);
  });
  it('tells The River what was done, what is due and when a warranty ends', async () => {
    const ctx = await setting();
    const all = (await timeline?.(ctx, range(add(now, -10), add(now, 80)))) ?? [];
    const on = (kind: string) =>
      all.filter((e) => e.kind === kind).map((e) => [e.date, e.title, e.subtitle]);
    expect(on('log')).toEqual([
      [add(now, -5), 'Done · Clean the oven', 'Kitchen · 50 min · €4.50'],
      [add(now, -5), 'Done · Clean the oven', 'Kitchen'],
      [add(now, -8), 'Repaired · Boiler', 'Cellar · €180.00 · New pump'],
      [add(now, -9), 'Done · Boiler', `Cellar · ${cash(9000, 'CHF')}`],
    ]);
    // Ten days late, so it waits today. A day that has passed never says what was not done.
    expect(on('schedule').map(([day, title]) => [day, title])).toEqual([
      [now, 'Descale the kettle'],
      [add(now, 15), 'Clean the oven'],
      [add(now, 10), 'Warranty of Boiler ends in 60 days'],
    ]);
    expect(on('milestone')).toEqual([[add(now, 70), 'Warranty ends · Boiler', 'Cellar']]);
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
  });
  it('answers for a tag, a record and a day', async () => {
    const chore = item({
      title: 'Bleed the boiler',
      asset: { targetPlugin: 'home', targetId: boiler.id, label: 'Boiler' },
    });
    await setting();
    const ctx = holding([...rows, chore]);
    const ask = async (about: Parameters<NonNullable<typeof facts>>[1]['about']) =>
      (await facts?.(ctx, { about }))?.map((f) => f.label);
    expect(await ask({ tag: 'tea' })).toEqual(['Descale the kettle']);
    expect(await ask({ tag: 'boiler' })).toEqual(['Boiler']);
    expect(await ask({ uri: `trifena://users/me/home/items/${boiler.id}` })).toEqual([
      'Bleed the boiler',
    ]);
    expect(await ask({ day: add(now, -8) })).toEqual(['Boiler']);
    expect(await ask({ day: add(now, -7) })).toEqual([]);
  });
  it('leaves no trace of parts that are off', async () => {
    const off = (features: Record<string, boolean>) => setting({ settings: { features } });
    const wide = range(add(now, -50), add(now, 80));
    const titlesOf = async (ctx: SpaceContext) => JSON.stringify(await timeline?.(ctx, wide));
    expect(await titlesOf(await off({ assets: false }))).not.toContain('Boiler');
    expect(await titlesOf(await off({ chores: false }))).not.toContain('oven');
    expect(await titlesOf(await off({ costs: false }))).not.toContain('€');
    const ctx = await off({ costs: false });
    expect((await metrics?.(ctx))?.map((m) => m.id)).toEqual(['home.done']);
    expect(await readMetric?.(ctx, 'home.spent', month)).toBeNull();
  });
  it('leaves as three tables', async () => {
    const files = (await exportCsv?.(await setting())) ?? [];
    expect(files.map((f) => f.filename)).toEqual([
      'trifena-upkeep-chores.csv',
      'trifena-upkeep-assets.csv',
      'trifena-upkeep-history.csv',
    ]);
    expect(files[2]?.csvContent).toContain('Boiler,Cellar,Repair,1,,180.00,EUR,New pump');
    expect(await exportCsv?.(holding(rows, { spaceType: 'circle' }))).toEqual([]);
  });
});
it('keeps one log document a year', async () => {
  const chore = item({ lastDone: '2025-12-01', activity: { '2025-12-01': 1 } });
  await repo.write([change(path, chore)]);
  const undo = markDone(context(), chore, { day: '2025-12-31' }, { active: [] });
  markDone(context(), chore, { day: '2026-01-01' }, { active: [] });
  await vi.waitFor(async () => {
    const logs = await repo.page<Log<Work>>('users/me/modules/home/logs');
    expect(logs.map((l) => l.id).sort()).toEqual(['2025', '2026']);
  });
  expect((await stored(chore.id))?.payload.lastDone).toBe('2026-01-01');
  undo();
  // The first of the two is taken back. The second one stays the last time.
  await vi.waitFor(async () =>
    expect((await stored(chore.id))?.payload.activity).toEqual({
      '2025-12-01': 1,
      '2026-01-01': 1,
    }),
  );
  expect((await stored(chore.id))?.payload.lastDone).toBe('2026-01-01');
});

it('two phones mark the same chore, one of them offline, and both times stay', async () => {
  const server = new MemoryDocuments();
  let connect = () => {};
  const connected = new Promise<void>((resolve) => {
    connect = resolve;
  });
  // Without a connection a write is not refused. It waits.
  const patchy = Object.assign(Object.create(server) as MemoryDocuments, {
    write: (changes: Change[]) => connected.then(() => server.write(changes)),
  });
  const phone = (id: string, store: MemoryDocuments) =>
    new LocalDocuments(id, Promise.resolve(store), { status() {}, refused: vi.fn() });
  const chore = item({ lastDone: '2026-06-01', activity: { '2026-06-01': 1 } });
  await server.write([change(path, chore)]);
  const done = async (store: LocalDocuments, day: Day) => {
    // The list is on the screen of both phones.
    const list = { path, filter: {}, whole: true };
    store.follow(list, () => {});
    await vi.waitFor(() => expect(store.rows(list).rows).toHaveLength(1));
    markDone(context({ repo: store }), chore, { day }, { active: [] });
  };
  await done(phone('cellar', patchy), '2026-06-08');
  await done(phone('kitchen', server), '2026-06-09');
  const both = async () => {
    const [log] = await server.page<Log<Work>>('users/me/modules/home/logs');
    const now = await server.read<Item<HomeEntry>>(`${path}/${chore.id}`);
    if (!now) throw Error('Gone');
    const last = careOf(now, '2026-06-10').item.payload.lastDone;
    return [Object.keys(log?.marks ?? {}).length, last, now.payload.activity];
  };
  await vi.waitFor(async () => expect((await both())[0]).toBe(1));
  connect();
  await vi.waitFor(async () =>
    expect(await both()).toEqual([
      2,
      '2026-06-09',
      { '2026-06-01': 1, '2026-06-08': 1, '2026-06-09': 1 },
    ]),
  );
  // The next day it wants to be seen counts from the later one, too.
  const { payload } = (await server.read<Item<HomeEntry>>(`${path}/${chore.id}`)) ?? chore;
  const { soon } = manifest as unknown as { soon: (p: HomeEntry, day: string) => string };
  expect(soon({ ...payload, cadenceDays: 14 }, '2026-06-10')).toBe('2026-06-23');
});
