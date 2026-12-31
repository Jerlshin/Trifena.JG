import { MemoryDocuments } from '@adapters/memory/documents';
import {
  type CoreEventPayload,
  evaluateAutomations,
  subscribeCoreEvents,
} from '@core/automations/engine';
import { change, marksOf } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { entriesOfLog, type Log, logChange, logKey, readLog } from '@core/data/logs';
import { type Desk, keep, keepItem, takeBack } from '@core/data/save';
import type { SpaceContext, TrifenaPluginManifest } from '@core/plugins/types';
import { AutomationRuleSchema } from '@shared/schemas/base';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';

interface Book {
  title: string;
  state: 'Reading' | 'Finished';
  due?: string;
  soon?: string;
  pages?: number;
}
const manifest = {
  id: 'library',
  payloadSchema: z.object({
    title: z.string().min(1),
    state: z.enum(['Reading', 'Finished']),
    due: z.string().optional(),
    soon: z.string().optional(),
    pages: z.number().int().optional(),
  }),
  soon: (b: Book) => (b.state === 'Reading' ? b.due : undefined),
  finished: (a: Book | undefined, b: Book) => a?.state !== 'Finished' && b.state === 'Finished',
  happened: (a: Book | undefined, b: Book) =>
    a?.state !== 'Finished' && b.state === 'Finished' ? ['book.finished'] : [],
} as unknown as TrifenaPluginManifest;
const path = 'users/me/modules/library/items';
let repo: LocalDocuments;
let server: MemoryDocuments;
let events: CoreEventPayload[];
let stop = () => {};
const pause = () => new Promise((resolve) => setTimeout(resolve, 15));
const desk = (): Desk => ({
  repo,
  root: 'users/me',
  plugin: 'library',
  uid: 'me',
  timezone: 'Europe/Berlin',
  owner: true,
  personal: true,
  manifest,
});
const context = (patch: Partial<SpaceContext> = {}): SpaceContext => ({
  repo,
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  manifest,
  ...patch,
});
const book = (payload: Partial<Book> = {}) =>
  makeItem<Book>('me', { title: 'Dune', state: 'Reading', ...payload });
const next = (item: Item<Book>, patch: Partial<Book>): Item<Book> => ({
  ...item,
  revision: item.revision + 1,
  updatedAt: new Date().toISOString(),
  payload: { ...item.payload, ...patch },
});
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

it('stores the day a record wants to be seen, and clears it when that is over', async () => {
  const first = keepItem(desk(), book({ due: '2027-03-04' })).item;
  expect(first.payload.soon).toBe('2027-03-04');
  const done = keepItem(desk(), next(first, { state: 'Finished' }), first).item;
  expect('soon' in done.payload).toBe(false);
  await pause();
  expect(await server.read(`${path}/${first.id}`)).not.toHaveProperty('payload.soon');
});
it('says finished once: not when created, edited, undone or saved again', () => {
  const first = keepItem(desk(), book()).item;
  const edited = keepItem(desk(), next(first, { pages: 20 }), first).item;
  const done = keepItem(desk(), next(edited, { state: 'Finished' }), edited).item;
  keepItem(desk(), next(done, { pages: 400 }), done);
  takeBack(desk(), edited, done);
  expect(events.map((e) => e.on ?? e.event)).toEqual([
    'record.created',
    'record.completed',
    'book.finished',
  ]);
});
it('undo takes back what one tap changed and keeps what came after', async () => {
  const first = keepItem(desk(), book({ pages: 1 })).item;
  repo.follow({ path, whole: true }, () => {});
  await pause();
  const done = keepItem(desk(), next(first, { state: 'Finished' }), first).item;
  const later = keepItem(desk(), next(done, { pages: 99 }), done).item;
  takeBack(desk(), first, done);
  expect(repo.find<Item<Book>>(`${path}/${first.id}`)?.payload).toMatchObject({
    state: 'Reading',
    pages: 99,
  });
  await pause();
  expect((await server.read<Item<Book>>(`${path}/${later.id}`))?.revision).toBe(4);
});
it('refuses an incomplete record before it can disappear from every list', async () => {
  const result = keep(context(), 'library', book({ title: '' }));
  expect(result).toMatchObject({ ok: false, why: expect.stringContaining('title') });
  await pause();
  expect(await server.page(path)).toEqual([]);
});
it('answers a typed line with what was stored and a way back', async () => {
  const result = keep(context(), 'library', book(), { label: 'Dune · Reading' });
  if (!result.ok) throw Error(result.why);
  expect(result.label).toBe('Dune · Reading');
  expect(result.uri).toMatch(/^trifena:\/\/users\/me\/library\/items\//);
  result.undo?.();
  await pause();
  const [stored] = await server.page<Item<Book>>(path);
  expect(stored?.deletedAt).toBeTruthy();
});
it('adds nothing for someone who may only look', () => {
  const looking = context({ effectiveScope: 'view_only', readOnly: true });
  expect(keep(looking, 'library', book())).toMatchObject({ ok: false });
});

it('a finer event reaches only the rule that asks for it', () => {
  const rule = (on?: string) =>
    AutomationRuleSchema.parse({
      id: `r-${on}`,
      name: 'Rule',
      trigger: { event: 'record.completed', pluginId: 'library', on },
      action: { type: 'show_calm_card', title: 'x', body: 'y' },
      cooldown: 'always',
    });
  const rules = [rule(), rule('book.finished')];
  const event = { event: 'record.completed', pluginId: 'library' } as const;
  expect(evaluateAutomations(rules, event).map((r) => r.id)).toEqual(['r-undefined']);
  expect(evaluateAutomations(rules, { ...event, on: 'book.finished' }).map((r) => r.id)).toEqual([
    'r-book.finished',
  ]);
});

const place = { root: 'users/me', plugin: 'people', uid: 'me' };
interface Contact {
  day: string;
  person: string;
  how?: string;
}
it('keeps a year in one document, and an entry taken back can return', async () => {
  const logs = 'users/me/modules/people/logs';
  const key = logKey('2026-05-01', 'a/b.c');
  expect(key).toBe('2026-05-01_a-b-c');
  const mark: Contact = { day: '2026-05-01', person: 'maya', how: 'call' };
  await server.write([logChange(place, mark.day, key, mark)]);
  await server.write([logChange(place, mark.day, 'other', { ...mark, person: 'sam' })]);
  const year = async () => (await server.read<Log<Contact>>(`${logs}/2026`)) as Log<Contact>;
  expect(Object.keys((await year()).marks)).toEqual([key, 'other']);
  await server.write([logChange<Contact>(place, mark.day, key, null, { logs: [await year()] })]);
  expect(Object.keys(entriesOfLog([await year()]))).toEqual(['other']);
  expect(marksOf(await year())[key]).toEqual({ by: 'me', gone: true });
  await server.write([logChange(place, mark.day, key, mark, { logs: [await year()] })]);
  expect(entriesOfLog([await year()])[key]).toEqual({ ...mark, by: 'me' });
});
it('a correction keeps the name of whoever wrote the entry', () => {
  const log = { id: '2026', revision: 3, marks: { k: { person: 'maya', by: 'other' } } };
  const { data } = logChange(
    place,
    '2026-05-01',
    'k',
    { person: 'Maya' },
    {
      logs: [log as unknown as Log<{ person: string }>],
    },
  );
  expect(marksOf(data).k).toEqual({ person: 'Maya', by: 'other' });
});
it('starts a second document before a year grows too large to load', () => {
  const heavy = {
    id: '2026',
    revision: 9,
    marks: { old: { note: 'x'.repeat(600_001), by: 'me' } },
  };
  const logs = [heavy as unknown as Log<{ note: string }>];
  expect(logChange(place, '2026-05-01', 'new', { note: 'y' }, { logs }).path).toMatch(/2026b$/);
  expect(logChange(place, '2026-05-01', 'old', { note: 'y' }, { logs }).path).toMatch(/2026$/);
});
it('never reads the log of another person', async () => {
  const page = vi.spyOn(repo, 'page');
  const theirs = context({ spaceId: 'other' });
  expect(
    await readLog(theirs, 'people', { startDate: '2026-01-01', endDate: '2026-12-31' }),
  ).toEqual({});
  expect(page).not.toHaveBeenCalled();
});
it('reads only the years of a range', async () => {
  for (const year of ['2024', '2025', '2025b', '2026'])
    await server.write([
      change('users/me/modules/people/logs', {
        ...book(),
        id: year,
        marks: { [`k${year}`]: { by: 'me' } },
      } as never),
    ]);
  const found = await readLog(context(), 'people', {
    startDate: '2025-02-01',
    endDate: '2025-12-31',
  });
  expect(Object.keys(found)).toEqual(['k2025', 'k2025b']);
});
