import { MemoryDocuments } from '@adapters/memory/documents';
import { type CoreEventPayload, subscribeCoreEvents } from '@core/automations/engine';
import { change } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { entriesOfLog, type Log } from '@core/data/logs';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { CaptureContext, SearchableItem, SpaceContext } from '@core/plugins/types';
import { commit, match, whoIs } from '@plugins/people/capture';
import { type Note, newPerson, type Person, type Row } from '@plugins/people/engine';
import { digest, exportCsv, metrics, readMetric, series, timeline } from '@plugins/people/insights';
import { noteContact } from '@plugins/people/store';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const today = getTodayLocalDate('Europe/Berlin');
const manifest = createDefaultPluginRegistry().getById('people');
let server: MemoryDocuments;
let repo: LocalDocuments;
let events: CoreEventPayload[];
let stop = () => {};
const context = (patch: Partial<SpaceContext> = {}): SpaceContext => ({
  repo,
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  timezone: 'Europe/Berlin',
  manifest,
  ...patch,
});
const circle = (patch: Partial<SpaceContext> = {}) =>
  context({ spaceType: 'circle', spaceId: 'home', ...patch });
const items = (root = 'users/me') => repo.all<Row>(`${root}/modules/people/items`);
const log = async (root = 'users/me') =>
  Object.values(
    entriesOfLog(await repo.page<Log<Note>>(`${root}/modules/people/logs`, {}, undefined, 24, 0)),
  );
const person = (title: string, patch: Partial<Person> = {}, author = 'me') =>
  makeItem(author, { ...newPerson(title, today), ...patch });
async function seed(list: Item<Person>[], root = 'users/me') {
  for (const item of list) await server.write([change(`${root}/modules/people/items`, item)]);
}
const title = (item: Item<Person>): SearchableItem => ({
  id: item.id,
  pluginId: 'people',
  entityType: 'person',
  title: item.payload.title,
  tags: [],
  routePath: '',
  updatedAt: '',
});
const reading = (list: Item<Person>[], patch: Partial<CaptureContext> = {}): CaptureContext => ({
  today,
  timezone: 'Europe/Berlin',
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index: list.map(title),
  ...patch,
});
const read = (text: string, list: Item<Person>[] = [], patch: Partial<CaptureContext> = {}) =>
  match(text, reading(list, patch));
async function type(text: string, list: Item<Person>[], ctx = context()) {
  const found = read(text, list, { spaceType: ctx.spaceType });
  if (!found) throw Error(`Nobody read "${text}"`);
  return commit(ctx, found.parsedPayload);
}
beforeEach(() => {
  localStorage.clear();
  server = new MemoryDocuments();
  repo = new LocalDocuments('me', Promise.resolve(server), { status() {}, refused: vi.fn() });
  events = [];
  stop = subscribeCoreEvents((e) => events.push(e));
});
afterEach(async () => {
  stop();
  await repo.close(false);
});

it('notes a contact on the right person, with how, when and what about', async () => {
  const mum = person('Mum');
  await seed([mum, person('Maya Lind')]);
  const found = read('called Mum about the garden yesterday', [mum]);
  expect(found?.previewTitle).toBe('Called Mum');
  expect(found?.parsedPayload).toMatchObject({
    how: 'call',
    day: add(today, -1),
    line: 'The garden',
  });
  const result = await type('called Mum about the garden yesterday', [mum]);
  expect(result).toMatchObject({ ok: true, label: 'Mum · Spoke yesterday' });
  const yesterday = add(today, -1);
  expect(await log()).toEqual([{ by: 'me', how: 'call', line: 'The garden' }]);
  const [first] = (await items()).filter((i) => i.id === mum.id);
  expect(first?.payload).toMatchObject({
    lastConnected: yesterday,
    notYet: false,
    activity: { [yesterday]: 1 },
  });
  expect(await items()).toHaveLength(2);
  if (result.ok) result.undo?.();
  expect(await log()).toEqual([]);
  const [back] = (await items()).filter((i) => i.id === mum.id);
  expect(back?.payload).toMatchObject({ lastConnected: today, notYet: true, activity: {} });
});
it('finds a first name, and asks when two people share it', async () => {
  const sams = [person('Sam Berg'), person('Sam Lee'), person('Samira')];
  await seed(sams);
  expect(whoIs('Sam Lee at the park', sams.map(title))).toMatchObject({
    name: 'Sam Lee',
    ids: [sams[1]?.id],
  });
  expect(whoIs('Sami', sams.map(title))).toBeUndefined();
  const both = await type('met Sam yesterday', sams);
  expect(both).toEqual({
    ok: false,
    why: 'Sam could be Sam Berg and Sam Lee. Please write more of the name.',
  });
  expect(await log()).toEqual([]);
  expect(await type('met Sam Lee yesterday', sams)).toMatchObject({ ok: true });
  expect(await log()).toHaveLength(1);
  // Someone called just "Sam" is meant when only that is written.
  const sam = person('Sam');
  expect(whoIs('Sam', [...sams, sam].map(title))?.ids).toEqual([sam.id]);
});
it('offers to add someone it does not know, and takes that back whole', async () => {
  const found = read('met Ines at the market');
  expect(found?.previewChips.map((c) => c.label)).toContain('Adds Ines');
  const result = await type('met Ines at the market', []);
  expect((await items()).map((i) => i.payload.title)).toEqual(['Ines']);
  expect(await log()).toEqual([{ by: 'me', how: 'met', line: 'At the market' }]);
  if (result.ok) result.undo?.();
  expect((await items()).filter((i) => !i.deletedAt)).toEqual([]);
  expect(await log()).toEqual([]);
  expect(read('called mom')?.parsedPayload).toMatchObject({ targets: [{ name: 'Mom' }] });
});
it('notes one meeting for everyone who was there', async () => {
  const two = [person('Sam Lee'), person('Maya')];
  await seed(two);
  expect(await type('had dinner with Sam and Maya', two)).toMatchObject({
    ok: true,
    label: 'Sam Lee and Maya · Spoke today',
  });
  expect(await log()).toEqual([
    { by: 'me', how: 'met' },
    { by: 'me', how: 'met' },
  ]);
});
it('puts a gift on the person it is for, and never makes a person of it', async () => {
  const maya = person('Maya');
  await seed([maya]);
  const result = await type('gift for Maya: vinyl €25 https://shop.example/9900', [maya]);
  expect(result).toMatchObject({ ok: true, label: 'Vinyl · gift idea for Maya' });
  const all = await items();
  expect(all).toHaveLength(1);
  expect(all[0]?.payload.gifts).toMatchObject([
    {
      text: 'Vinyl',
      minor: 2500,
      currency: 'EUR',
      url: 'https://shop.example/9900',
      state: 'idea',
    },
  ]);
  expect(all[0]?.payload.giftIdeas).toEqual(['Vinyl']);
  expect(events.filter((e) => e.on?.startsWith('contact'))).toEqual([]);
});
it('keeps a gift idea for somebody in a circle out of the circle', async () => {
  const maya = person('Maya', {}, 'maya');
  await seed([maya], 'circles/home');
  const result = await type('gift idea for Maya: a surprise trip', [maya], circle());
  expect(result).toMatchObject({ ok: true, label: 'A surprise trip for Maya · kept in Mine' });
  expect(JSON.stringify(await items('circles/home'))).not.toContain('surprise');
  expect((await items()).map((i) => [i.payload.title, i.payload.giftIdeas])).toEqual([
    ['Maya', ['A surprise trip']],
  ]);
  // Someone who was only noted down for a gift is not asked after.
  expect((await items())[0]?.payload.soon).toBeUndefined();
  await type('gift idea for Maya: tea', [maya], circle());
  expect((await items())[0]?.payload.giftIdeas).toEqual(['A surprise trip', 'Tea']);
});
it.each([
  'call Mum tomorrow',
  'called the dentist',
  'met deadline for the report',
  'saw Dune yesterday',
  'visited Rome in May',
  'gift wrap paper',
  'gift for Maya',
  'person of interest',
  'met Mum tomorrow',
  'wrote 500 words',
  'spent 12 on lunch with Mum',
  'Mum called',
])('leaves "%s" to others', (text) => {
  expect(read(text, [person('Mum'), person('Maya')])).toBeNull();
});
it('adds a person by name once', async () => {
  await type('person Maya Lind', []);
  expect((await items())[0]?.payload).toMatchObject({ title: 'Maya Lind', notYet: true });
  expect(await type('person maya lind'.replace('maya', 'Maya'), [])).toMatchObject({ ok: false });
  expect(await items()).toHaveLength(1);
});

it('lets someone who may only contribute add to the history of a circle', async () => {
  const gran = person('Grandma', { asks: [{ id: 'a', text: 'Knee?' }] }, 'sam');
  await seed([gran], 'circles/home');
  await repo.all('circles/home/modules/people/items');
  const ctx = circle({ effectiveScope: 'contribute' });
  const result = noteContact(ctx, gran, { day: today, how: 'call' });
  expect(result.ok).toBe(true);
  expect(await log('circles/home')).toEqual([{ by: 'me', how: 'call' }]);
  expect((await items('circles/home'))[0]?.revision).toBe(1);
  if (result.ok) result.undo?.();
  expect(await log('circles/home')).toEqual([]);
  expect(noteContact(circle({ effectiveScope: 'view_only' }), gran, { day: today }).ok).toBe(false);
});
it('touches no log in the space of another person', async () => {
  const sam = person('Sam', {}, 'you');
  await seed([sam], 'users/you');
  await repo.all('users/you/modules/people/items');
  const result = noteContact(context({ spaceId: 'you' }), sam, { day: today, line: 'Secret' });
  expect(result.ok).toBe(true);
  expect(await log('users/you')).toEqual([]);
  expect(await log()).toEqual([]);
  expect((await items('users/you'))[0]?.payload.lastConnected).toBe(today);
});
it('says that there was more to ask, unless questions are switched off', async () => {
  const open = person('Mum', { asks: [{ id: 'a', text: 'Exam?' }] });
  await seed([open]);
  await items();
  const names = () => events.flatMap((e) => (e.on ? [e.on] : []));
  noteContact(context({ settings: { features: { asks: false } } }), open, { day: today });
  expect(names()).toEqual([]);
  noteContact(context(), open, { day: today });
  expect(names()).toEqual(['contact.logged', 'contact.asks']);
  events = [];
  noteContact(context(), open, { day: today, asked: ['a'] });
  expect(names()).toEqual(['contact.logged']);
  expect((await items())[0]?.payload).toMatchObject({
    activity: { [today]: 3 },
    asks: [{ id: 'a', done: today }],
  });
});

const span = (from: number, to: number) => ({
  startDate: add(today, from),
  endDate: add(today, to),
});
it('counts as before for old records, and adds what only the log of a circle knows', async () => {
  const { notYet: _, ...before } = newPerson('Mum', today);
  const old = makeItem('me', { ...before, activity: { [today]: 1, [add(today, -3)]: 2 } });
  await seed([old]);
  await seed([{ ...old, id: 'gran' }], 'circles/home');
  const sum = async (c: SpaceContext) =>
    (await series(c, span(-7, 0)))[0]?.points.reduce((n, p) => n + p.value, 0);
  expect(await sum(context())).toBe(3);
  await repo.all('circles/home/modules/people/items');
  noteContact(
    circle({ effectiveScope: 'contribute' }),
    { ...old, id: 'gran', author: 'sam' },
    {
      day: add(today, -1),
    },
  );
  expect(await sum(circle())).toBe(4);
  // Signed and counted on the page of the person: still one contact.
  noteContact(circle(), { ...old, id: 'gran' }, { day: add(today, -2) });
  expect(await sum(circle())).toBe(5);
});
it('measures contacts and different people', async () => {
  const mum = person('Mum', { cadenceDays: 7 });
  await seed([mum, person('Bo'), person('Cy', { noRhythm: true })]);
  await items();
  noteContact(context(), mum, { day: today });
  noteContact(context(), mum, { day: today });
  noteContact(context(), mum, { day: add(today, -30) });
  const value = async (id: string) => (await readMetric?.(context(), id, span(-7, 0)))?.value;
  expect(await value('people.contacts')).toBe(2);
  expect(await value('people.reached')).toBe(1);
  expect(await value(`people.with:${mum.id}`)).toBe(2);
  expect(await value('people.with:nobody')).toBeUndefined();
  expect((await metrics?.(context()))?.map((m) => m.label)).toEqual([
    'Contacts with people',
    'Different people reached',
    'Contacts with Mum',
    'Contacts with Bo',
  ]);
  const said = await digest?.(context(), span(-7, 0), await series(context(), span(-7, 0)));
  expect(said?.highlights).toEqual(['In touch with Mum']);
});
it('tells The River every contact, birthday and quiet day', async () => {
  const at = (n: number) => {
    const [, m, d] = add(today, n).split('-').map(Number);
    return { m: m ?? 1, d: d ?? 1 };
  };
  const mum = person('Mum', {
    born: at(1),
    dates: [{ id: 'q', label: 'The last summer', ...at(2), quiet: true }],
  });
  await seed([mum]);
  await items();
  noteContact(context(), mum, { day: today, how: 'call', line: 'The garden' });
  const events = await timeline?.(context(), span(-1, 5));
  expect(events?.map((e) => [e.date, e.title, e.subtitle])).toEqual([
    [today, 'Called Mum', 'The garden'],
    [add(today, 1), 'Mum’s birthday', 'Close Friend'],
    [add(today, 2), 'Remembering Mum', 'The last summer'],
  ]);
  const off = context({ settings: { features: { remembrance: false } } });
  expect(await timeline?.(off, span(-1, 5))).toHaveLength(2);
  const files = await exportCsv?.(context());
  expect(files?.map((f) => f.filename)).toEqual(['people.csv', 'contacts.csv']);
  expect(files?.[1]?.csvContent).toContain(`${today},Mum,call,The garden`);
});
it('puts the next hello first, whatever the list is sorted by otherwise', () => {
  const { soon, dashboardQuery } = manifest as unknown as {
    soon: (p: Person, today: string) => string | undefined;
    dashboardQuery: (today: string) => { size: number; order: { by: string } };
  };
  const everyone = Array.from({ length: 150 }, (_, i) => ({
    ...newPerson(`Person ${i}`, today),
    lastConnected: add(today, -((i * 37) % 150)) as Day,
    cadenceDays: 60,
  }));
  const first = everyone
    .map((p) => ({ p, soon: soon(p, today) ?? '' }))
    .sort((a, b) => (a.soon < b.soon ? -1 : 1))
    .slice(0, 3)
    .map(({ p }) => p.lastConnected);
  expect(first).toEqual([-149, -148, -147].map((n) => add(today, n)));
  expect(dashboardQuery(today)).toMatchObject({ size: 4, order: { by: 'payload.soon' } });
});
