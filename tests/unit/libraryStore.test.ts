import { MemoryDocuments } from '@adapters/memory/documents';
import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import { type CoreEventPayload, subscribeCoreEvents } from '@core/automations/engine';
import {
  commitImportPersonalBackup,
  computeSha256Hex,
  dryRunImportPersonalBackup,
  exportPersonalBackupJson,
  parseAndVerifyBackupJson,
} from '@core/backup/backupService';
import { change, revise } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { entriesOfLog, type Log } from '@core/data/logs';
import { deskOf, keepItem } from '@core/data/save';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { CaptureContext, SearchableItem, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/library/capture';
import {
  byWork,
  type Ending,
  type Entry,
  formatFields,
  newWork,
  type Past,
  pastOf,
  type Row,
  standingFor,
  timesOf,
  type Work,
} from '@plugins/library/engine';
import { keyOf, parseWorks, twinOf, whenRead } from '@plugins/library/file';
import {
  digest,
  exportCsv,
  facts,
  metrics,
  readMetric,
  series,
  timeline,
} from '@plugins/library/insights';
import {
  addWork,
  dropRead,
  dropTime,
  finishWork,
  mayEdit,
  noteProgress,
  notFinished,
  readAgain,
  saveRead,
  saveTime,
  shelve,
} from '@plugins/library/store';
import { minutesOf } from '@plugins/library/timer';
import { addDaysLocalDate as add, getTodayLocalDate } from '@shared/dates/localDate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const today = getTodayLocalDate('Europe/Berlin');
const ago = (n: number) => add(today, -n);
const year = today.slice(0, 4);
const manifest = createDefaultPluginRegistry().getById('library');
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
const items = (root = 'users/me') => repo.all<Row>(`${root}/modules/library/items`);
const get = async (id = 'dune', root = 'users/me') => {
  const row = (await items(root)).find((r) => r.id === id);
  if (!row) throw Error(`No work ${id}`);
  return row;
};
const marks = async (root = 'users/me') =>
  entriesOfLog(await repo.page<Log<Entry>>(`${root}/modules/library/logs`, {}, undefined, 90, 0));
const past = async (root = 'users/me', id = 'dune'): Promise<Past> =>
  pastOf(await get(id, root), byWork(await marks(root)));
const work = (title: string, patch: Partial<Work> = {}, author = 'me', id?: string): Row => ({
  ...makeItem(author, newWork(title, { total: 412, ...patch })),
  id: id ?? title.toLowerCase(),
});
/** Exactly what an app from before v3 wrote. */
const old = (patch: object = {}, id = 'dune'): Row =>
  ({
    ...makeItem('me', {
      title: 'Dune',
      mediaType: 'Book',
      creator: 'Frank Herbert',
      status: 'In Progress',
      progress: 100,
      total: 412,
      unit: 'pages',
      rating: 0,
      mood: 'Reflective',
      quotes: ['A lamp for the moths'],
      body: '',
      tags: [],
      links: [],
      activity: { [ago(3)]: 4 },
      ...patch,
    }),
    id,
  }) as unknown as Row;
async function seed(list: Row[], root = 'users/me') {
  for (const item of list) await server.write([change(`${root}/modules/library/items`, item)]);
  await items(root);
}
beforeEach(() => {
  localStorage.clear();
  server = new MemoryDocuments();
  repo = new LocalDocuments('me', Promise.resolve(server), { status() {}, refused: vi.fn() });
  events = [];
  stop = subscribeCoreEvents((e) => events.push(e));
});
afterEach(() => {
  stop();
  repo.close(false);
});
const names = () => events.map((e) => (e.on ? `${e.event} ${e.on}` : e.event));

describe('one evening of reading', () => {
  it('writes the place and one entry, and grows that entry on the same day', async () => {
    await seed([work('Dune', { status: 'In Progress', progress: 100 })]);
    const first = noteProgress(context(), await get(), { to: 120 }, { past: await past() });
    expect(first).toMatchObject({ ok: true, label: 'Dune · Page 120 of 412' });
    noteProgress(context(), await get(), { to: 131, mins: 20 }, { past: await past() });
    expect((await get()).payload).toMatchObject({ progress: 131, activity: { [today]: 1 } });
    expect((await past()).reads).toMatchObject([{ day: today, from: 100, to: 131, mins: 20 }]);
    // Reading is no event. Only the end is one.
    expect(names()).toEqual([]);
  });
  it('takes everything back with one undo', async () => {
    await seed([work('Dune', { status: 'In Progress', progress: 100 })]);
    const done = noteProgress(context(), await get(), { to: 120 });
    expect(done.ok && done.undo).toBeTruthy();
    if (done.ok) done.undo?.();
    const { payload } = await get();
    expect([payload.progress, payload.activity]).toEqual([100, {}]);
    expect(await marks()).toEqual({});
  });
  it('stores no reading days when they are switched off, but keeps the place', async () => {
    await seed([work('Dune', { status: 'In Progress' })]);
    noteProgress(context({ settings: { features: { sessions: false } } }), await get(), { to: 20 });
    expect((await get()).payload.progress).toBe(20);
    expect(await marks()).toEqual({});
  });
  it('knows a series by season and episode', async () => {
    const fields = { ...formatFields('Series'), unit: 'episodes', total: 0 };
    await seed([work('Glass', { ...fields, status: 'In Progress' })]);
    const note = async (season: number, episode: number) =>
      noteProgress(
        context(),
        await get('glass'),
        { to: 0, season, episode },
        { past: await past('users/me', 'glass') },
      );
    await note(1, 8);
    await note(2, 3);
    expect((await get('glass')).payload).toMatchObject({ progress: 11, season: 2, episode: 3 });
    expect((await past('users/me', 'glass')).reads.at(-1)).toMatchObject({ season: 2, episode: 3 });
  });
});

describe('the end of a work', () => {
  it('is said once, with what was left, and can be taken back', async () => {
    await seed([work('Dune', { status: 'In Progress', progress: 400 })]);
    finishWork(context(), await get(), { rating: 4, line: 'Sand everywhere' });
    expect((await get()).payload).toMatchObject({
      status: 'Finished',
      progress: 412,
      finishedOn: today,
      rating: 4,
      times: 1,
    });
    expect((await past()).times).toMatchObject([
      { end: today, rest: 12, rating: 4, line: 'Sand everywhere' },
    ]);
    expect(names().sort()).toEqual(['record.completed', 'record.completed book.finished']);
    notFinished(context(), await get(), { past: await past() });
    const { payload } = await get();
    expect(payload).toMatchObject({ status: 'In Progress', progress: 400, times: 0 });
    expect(payload.finishedOn).toBeUndefined();
    expect((await past()).times).toEqual([]);
    expect(events).toHaveLength(2);
  });
  it('keeps each time it was read, also one from before there was a history', async () => {
    await seed([old({ status: 'Finished', progress: 412, finishedOn: '2019-05-03', rating: 5 })]);
    readAgain(context(), await get(), 'In Progress');
    expect((await get()).payload).toMatchObject({ status: 'In Progress', progress: 0, times: 1 });
    finishWork(context(), await get(), { rating: 3 }, { past: await past() });
    const times = timesOf(await get(), await past());
    expect(times.map((t) => [t.end, t.rating])).toEqual([
      ['2019-05-03', 5],
      [today, 3],
    ]);
    // 2019 stays in the document of its own year.
    const years = await repo.page<Log<Entry>>('users/me/modules/library/logs', {}, undefined, 9, 0);
    expect(years.map((l) => l.id).sort()).toEqual(['2019', year]);
  });
  it('says nothing about a time from years ago', async () => {
    await seed([work('Dune', { status: 'Finished', finishedOn: today, times: 1 })]);
    saveTime(context(), await get(), { end: '2015', rating: 2 });
    expect((await get()).payload).toMatchObject({ finishedOn: today, times: 2 });
    expect(events).toEqual([]);
  });
  it('changes a day and removes a time, and the record follows the latest', async () => {
    const done = addWork(context(), newWork('Dune', { total: 412 }), { end: '2021-03-01' });
    const { id } = done.item;
    const now = async () => ({ row: await get(id), past: await past('users/me', id) });
    let s = await now();
    saveTime(context(), s.row, { end: '2020', rating: 4 }, s, s.past.times[0]);
    s = await now();
    expect(s.row.payload).toMatchObject({ finishedYear: 2020, rating: 4, times: 1 });
    expect(s.row.payload.finishedOn).toBeUndefined();
    expect(s.past.times).toMatchObject([{ end: '2020', rest: 412 }]);
    saveTime(context(), s.row, { end: '2023-01-01' }, s);
    s = await now();
    expect(s.row.payload).toMatchObject({ finishedOn: '2023-01-01', times: 2 });
    dropTime(context(), s.row, s.past.times[1] as Ending, s);
    s = await now();
    expect(s.row.payload).toMatchObject({ finishedYear: 2020, times: 1, rating: 4 });
  });
  it('is read on after its only end was removed, and one call brings that end back', async () => {
    await seed([work('Dune', { status: 'In Progress', progress: 200, total: 412 })]);
    finishWork(context(), await get(), { rating: 4 }, { past: await past() });
    const held = await past();
    expect(held.times).toHaveLength(1);
    const result = dropTime(context(), await get(), held.times[0] as Ending, { past: held });
    const { payload } = await get();
    expect(payload).toMatchObject({ status: 'In Progress', progress: 200, times: 0, rating: 0 });
    expect(payload.finishedOn).toBeUndefined();
    expect((await past()).times).toEqual([]);
    if (result.ok) result.undo?.();
    expect((await get()).payload).toMatchObject({ status: 'Finished', finishedOn: today });
    expect((await past()).times).toHaveLength(1);
  });
  it('moves the place only with the last day, and counts no day that is gone', async () => {
    await seed([work('Dune', { status: 'In Progress' })]);
    noteProgress(context(), await get(), { to: 50 }, { past: await past() });
    saveRead(context(), await get(), { day: ago(4), from: 0, to: 20 }, { past: await past() });
    expect((await get()).payload.progress).toBe(50);
    const [first, last] = (await past()).reads;
    expect([first?.day, last?.day]).toEqual([ago(4), today]);
    if (last) dropRead(context(), await get(), last, { past: await past() });
    const { payload } = await get();
    expect(payload.progress).toBe(0);
    expect(payload.activity).toEqual({ [ago(4)]: 1 });
  });
});

describe('two people and one work', () => {
  const maya = () => circle({ viewerUid: 'maya', effectiveScope: 'contribute' });
  it('gives each a page, a day and a rating of their own', async () => {
    await seed([work('Dune', { status: 'In Progress' })], 'circles/home');
    noteProgress(circle(), await get('dune', 'circles/home'), { to: 80 });
    const before = await get('dune', 'circles/home');
    expect(mayEdit(maya(), before)).toBe(false);
    expect(noteProgress(maya(), before, { to: 200 }).ok).toBe(true);
    // Maya may only add to its history, so the record is as it was.
    expect((await get('dune', 'circles/home')).payload.progress).toBe(80);
    const both = await past('circles/home');
    const at = (uid: string) => standingFor(before, both, uid, true).progress;
    expect([at('me'), at('maya')]).toEqual([80, 200]);
    finishWork(maya(), before, { rating: 2 }, { past: both });
    const after = await past('circles/home');
    expect(standingFor(before, after, 'maya', true)).toMatchObject({
      status: 'Finished',
      rating: 2,
    });
    expect(standingFor(before, after, 'me', true)).toMatchObject({ progress: 80, rating: 0 });
  });
  it('writes nothing for someone who may only look', async () => {
    await seed([work('Dune', { status: 'In Progress' })], 'circles/home');
    const looking = circle({ viewerUid: 'guest', effectiveScope: 'view_only', readOnly: true });
    const item = await get('dune', 'circles/home');
    expect(noteProgress(looking, item, { to: 9 }).ok).toBe(false);
    expect(shelve(looking, item, 'Shelved').ok).toBe(false);
    expect(await marks('circles/home')).toEqual({});
  });
});

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, v]) => [k, sorted(v)]),
        )
      : value;
describe('records and backups of older versions', () => {
  it('stay readable, and an unrelated edit adds nothing to them', async () => {
    const before = old({ status: 'Finished', progress: 412, finishedOn: '2024-02-03', rating: 4 });
    expect(manifest?.payloadSchema?.safeParse(before.payload).success).toBe(true);
    await seed([before]);
    const tagged = revise(before, { payload: { ...before.payload, tags: ['desert'] } });
    keepItem(deskOf(context(), 'library'), tagged, before);
    expect((await get()).payload).toEqual({ ...before.payload, tags: ['desert'] });
    expect(events).toEqual([]);
  });
  it('keep the counts of edits, and say from when on they are days of reading', async () => {
    await seed([old()]);
    noteProgress(context(), await get(), { to: 110 });
    const { payload } = await get();
    expect(payload.activity).toEqual({ [ago(3)]: 4, [today]: 1 });
    expect(payload.since).toBe(today);
  });
  /** Version 1 is older than this module. Its records are kept apart and hold no works. */
  it.each([2, 3, 4, 5])('come out of a backup of version %i as they went in', async (version) => {
    const user = {
      uid: 'me',
      displayName: 'Ana',
      email: null,
      photoUrl: null,
      provider: 'local-sandbox' as const,
    };
    const registry = createDefaultPluginRegistry();
    const from = new InMemoryDataStore({ persistToBrowserStorage: false });
    await loadOrBootstrapWorkspace(from, user);
    const item = old({ status: 'Finished', progress: 412, finishedOn: '2024-02-03', rating: 4 });
    await from.documents.write([change('users/me/modules/library/items', item)]);
    const archive = await exportPersonalBackupJson(from, registry, 'me');
    const { customPlugins, ...rest } = archive.data;
    const data = version < 4 ? rest : { ...rest, customPlugins };
    const text = JSON.stringify({
      ...archive,
      data,
      format: `trifena-backup-v${version}`,
      schemaVersion: version,
      sha256Checksum: await computeSha256Hex(JSON.stringify(sorted(data))),
    });
    const read = await parseAndVerifyBackupJson(text);
    expect(read.checksumVerified).toBe(true);
    const to = new InMemoryDataStore({ persistToBrowserStorage: false });
    await loadOrBootstrapWorkspace(to, user);
    const { archive: checked } = await dryRunImportPersonalBackup(to, 'me', text, 'merge_newer');
    await commitImportPersonalBackup(to, 'me', checked, 'merge_newer');
    const back = await to.documents.read<Row>('users/me/modules/library/items/dune');
    expect(back?.payload).toEqual(item.payload);
  });
});

describe('lists from a file', () => {
  const goodreads = [
    'Book Id,Title,Author,My Rating,Number of Pages,Date Read,Date Added,Bookshelves,Exclusive Shelf,My Review',
    '1,"Tide Tables (Shore, #2)",A. Shore,4,210,2019/06/02,2019/01/01,"sea, to-read",read,Salty',
    '2,Glass Garden,Zoe Ahn,0,,,2020/01/01,to-read,to-read,',
    '3,Slow Rivers,M. Andersen,5,300,,2020/01/01,,read,',
    '4,Night Bus,L. Pohl,0,180,,2020/01/01,,currently-reading,',
  ].join('\n');
  it('keeps the day, the stars and the shelves of Goodreads', () => {
    const works = parseWorks(goodreads, today) ?? [];
    expect(works.map((w) => [w.work.title, w.work.status, w.times])).toEqual([
      ['Tide Tables (Shore, #2)', 'Finished', [{ end: '2019-06-02', rating: 4 }]],
      ['Glass Garden', 'Want', []],
      ['Slow Rivers', 'Finished', [{ end: '', rating: 5 }]],
      ['Night Bus', 'In Progress', []],
    ]);
    expect(works[0]?.work).toMatchObject({ total: 210, tags: ['sea'], body: 'Salty' });
    expect(works[1]?.work.total).toBe(0);
  });
  it('keeps every time of StoryGraph, and what someone put down', () => {
    const file = [
      'Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Star Rating,Review,Tags',
      'Tide Tables,A. Shore,,,paperback,read,2020/01/01,2023/01/10,"2023/01/02-2023/01/10, 2019/05/01",2,,4.25,,sea',
      'Night Bus,L. Pohl,,,digital,did-not-finish,2020/01/01,,,0,,,,',
    ].join('\n');
    const [tide, bus] = parseWorks(file, today) ?? [];
    expect(tide?.times).toEqual([
      { end: '2019-05-01' },
      { start: '2023-01-02', end: '2023-01-10', rating: 4 },
    ]);
    expect([bus?.work.status, bus?.times]).toEqual(['Shelved', []]);
  });
  it('knows another file, a day that cannot be, and a work that is here already', () => {
    expect(parseWorks('Date,Amount\n2020-01-01,5', today)).toBeUndefined();
    expect(whenRead('2020/02', today)).toBe('2020');
    expect(whenRead('2020/02/31', today)).toBe('2020');
    expect(whenRead(add(today, 1), today)).toBe('');
    expect(whenRead('', today)).toBe('');
    const [tide] = parseWorks(goodreads, today) ?? [];
    if (!tide) throw Error('No work');
    expect(twinOf(tide.work, [work('Tide Tables', { creator: 'Shore, A.' })])?.id).toBe(
      'tide tables',
    );
    expect(twinOf(tide.work, [work('Tide Tables', { creator: 'Someone Else' })])).toBeUndefined();
    expect(keyOf({ title: 'Tide Tables', creator: 'Shore, A.' })).toBe(keyOf(tide.work));
  });
  it('leaves forty old books in their own years, and none in this month', async () => {
    const rows = Array.from(
      { length: 40 },
      (_, i) => `Book ${i},Someone,3,200,${2000 + (i % 20)}/03/0${1 + (i % 9)},read`,
    );
    const file = ['Title,Author,My Rating,Number of Pages,Date Read,Exclusive Shelf', ...rows];
    const posted = vi.spyOn(repo, 'post');
    for (const { work: w, times } of parseWorks(file.join('\n'), today) ?? [])
      addWork(context(), w, times.at(-1), { quiet: true });
    // One write for each work and one for each time it was read.
    expect(posted.mock.calls.flatMap(([c]) => c)).toHaveLength(80);
    expect(await items()).toHaveLength(40);
    expect(events).toEqual([]);
    const month = { startDate: `${today.slice(0, 7)}-01`, endDate: today };
    expect(await timeline?.(context(), month)).toEqual([]);
    expect(
      await timeline?.(context(), { startDate: '2003-01-01', endDate: '2003-12-31' }),
    ).toHaveLength(2);
  });
});

describe('what others are told', () => {
  const week = { startDate: ago(6), endDate: today };
  it('answers three numbers that were worked out by hand', async () => {
    // Dune: 30 pages today, then finished with 412 - 130 = 282 left. Together 312.
    await seed([
      work('Dune', { status: 'In Progress', progress: 100 }),
      work('Film', { mediaType: 'Film', unit: 'minutes', total: 90, status: 'In Progress' }),
      old({ title: 'Old', status: 'Finished', finishedOn: ago(2), total: 50, progress: 50 }, 'old'),
    ]);
    noteProgress(context(), await get(), { to: 130, mins: 45 });
    finishWork(context(), await get(), {}, { past: await past() });
    noteProgress(context(), await get('film'), { to: 90 });
    const read = async (id: string) => (await readMetric?.(context(), id, week))?.value;
    expect(await read('library.pages')).toBe(312 + 50);
    // 45 minutes with the book and 90 with the film are 2.3 hours, in tenths.
    expect(await read('library.hours')).toBe(23);
    expect(await read('library.finished')).toBe(2);
    expect(await read('library.books_finished')).toBe(2);
    expect(await read('library.unknown')).toBeUndefined();
  });
  it('lists its measures without reading anything', async () => {
    const page = vi.spyOn(repo, 'page');
    const all = vi.spyOn(repo, 'all');
    const list = (await metrics?.(context())) ?? [];
    expect(list.map((m) => m.id)).toEqual([
      'library.finished',
      'library.books_finished',
      'library.pages',
      'library.hours',
    ]);
    const off = context({ settings: { features: { sessions: false } } });
    expect((await metrics?.(off))?.map((m) => m.id)).toEqual([
      'library.finished',
      'library.books_finished',
    ]);
    expect(await series?.(off, week)).toEqual([]);
    expect(page).not.toHaveBeenCalled();
    expect(all).not.toHaveBeenCalled();
  });
  it('counts a work with only a year in a whole year and in no month', async () => {
    addWork(context(), newWork('Dune'), { end: '2019' });
    const count = async (startDate: string, endDate: string) =>
      (await readMetric?.(context(), 'library.finished', { startDate, endDate }))?.value;
    expect(await count('2019-01-01', '2019-12-31')).toBe(1);
    expect(await count('2019-01-01', '2019-06-30')).toBe(0);
    expect(await count(ago(6), today)).toBe(0);
  });
  it('tells beginnings, ends and loans on their own days', async () => {
    await seed([
      work('Dune', { status: 'Finished', startedOn: ago(5), finishedOn: ago(1) }),
      work('Bus', {
        status: 'In Progress',
        startedOn: ago(2),
        borrowed: { from: 'City library', until: add(today, 3) },
      }),
    ]);
    const range = { startDate: ago(9), endDate: add(today, 9) };
    const told = async (ctx = context()) =>
      ((await timeline?.(ctx, range)) ?? []).map((e) => `${e.date} ${e.title}`).sort();
    expect(await told()).toEqual(
      [
        `${ago(5)} Started · Dune`,
        `${ago(1)} Finished · Dune`,
        `${ago(2)} Started · Bus`,
        `${add(today, 3)} Goes back · Bus`,
      ].sort(),
    );
    const off = context({ settings: { features: { borrowed: false } } });
    expect((await told(off)).some((t) => t.includes('Goes back'))).toBe(false);
  });
  it('says when edits were counted too, and only for days before that changed', async () => {
    await seed([old()]);
    const note = 'Before this update, edits were counted too';
    const say = async (range = week) => {
      const all = (await series?.(context(), range)) ?? [];
      return digest?.(context(), range, all);
    };
    expect((await say())?.highlights).toEqual([note]);
    noteProgress(context(), await get(), { to: 140 });
    expect(await say()).toEqual({ headline: 'Reading on 2 days', highlights: [note] });
    expect((await say({ startDate: today, endDate: today }))?.highlights).toEqual([]);
  });
  it('gives facts by tag, by person and by day, and covers no day without reading', async () => {
    const uri = 'trifena://users/me/people/items/maya';
    await seed([
      work('Dune', {
        status: 'In Progress',
        progress: 100,
        tags: ['desert'],
        by: { targetPlugin: 'people', targetId: 'maya', label: 'Maya', uri },
      }),
      work('Bus', { status: 'Want' }),
    ]);
    noteProgress(context(), await get(), { to: 125 });
    const ask = async (about: Parameters<NonNullable<typeof facts>>[1]['about']) =>
      (await facts?.(context(), { about }))?.map((f) => `${f.label}: ${f.formatted}`);
    expect(await ask({ tag: 'desert' })).toEqual(['Dune: Page 125 of 412']);
    expect(await ask({ uri })).toEqual(['Dune: Page 125 of 412']);
    expect(await ask({ day: today })).toEqual(['Dune: 25 pages']);
    const page = vi.spyOn(repo, 'page');
    expect(await ask({ day: ago(2) })).toEqual([]);
    expect(page).not.toHaveBeenCalled();
  });
  it('brings its own table back in', async () => {
    await seed([
      work('Dune', { creator: 'F. H.', status: 'Finished', finishedOn: '2020-05-01', rating: 4 }),
      work('Bus', { status: 'Want', tags: ['night'], why: 'Maya talks about it' }),
    ]);
    const files = (await exportCsv?.(context())) ?? [];
    expect(files.map((f) => f.filename)).toEqual([
      'trifena-library-works.csv',
      'trifena-library-times.csv',
    ]);
    const back = parseWorks(files[0]?.csvContent ?? '', today) ?? [];
    const dune = back.find((b) => b.work.title === 'Dune');
    expect(dune?.work).toMatchObject({ creator: 'F. H.', status: 'Finished', total: 412 });
    expect(dune?.times).toEqual([{ end: '2020-05-01', rating: 4 }]);
    expect(back.find((b) => b.work.title === 'Bus')?.work).toMatchObject({
      status: 'Want',
      tags: ['night'],
      why: 'Maya talks about it',
    });
  });
});

describe('one line of text', () => {
  const shelf = () => [
    work('Dune', { status: 'In Progress', progress: 100 }),
    work('The Winter Kitchen', { status: 'Want' }, 'me', 'winter'),
    work('Glass Garden', { ...formatFields('Series'), unit: 'episodes', total: 0 }, 'me', 'glass'),
    work('Slow Rivers', {}, 'me', 'rivers'),
    work('Slow Rivers North', {}, 'me', 'north'),
  ];
  const title = ({ id, payload }: Row): SearchableItem => ({
    id,
    pluginId: 'library',
    entityType: 'items',
    title: payload.title,
    tags: [],
    routePath: '',
    updatedAt: '',
  });
  const reading = (patch: Partial<CaptureContext> = {}): CaptureContext => ({
    today,
    timezone: 'Europe/Berlin',
    currency: 'EUR',
    spaceType: 'personal',
    weekStart: 'monday',
    index: shelf().map(title),
    held: () => shelf(),
    ...patch,
  });
  const chips = (text: string) =>
    match(text, reading())
      ?.previewChips.map((c) => c.label)
      .join(', ');
  const yes: [string, string, string][] = [
    [
      'read Dune Messiah by Frank Herbert 412p',
      'Dune Messiah',
      'Book, Frank Herbert, 412 pages, Want, Library',
    ],
    ['read Deep Work', 'Deep Work', 'Book, Want, Library'],
    [
      'read Designing Data-Intensive Applications',
      'Designing Data-Intensive Applications',
      'Book, Want, Library',
    ],
    ['book: tide tables', 'tide tables', 'Book, Want, Library'],
    ['book Night Harbour', 'Night Harbour', 'Book, Want, Library'],
    ['film Night Bus 95 min', 'Night Bus', 'Film, 95 minutes, Want, Library'],
    ['watch: the long night', 'the long night', 'Film, Want, Library'],
    ['series Harbour Lights', 'Harbour Lights', 'Series, Want, Library'],
    ['podcast: Small Rooms #calm', 'Small Rooms', 'Podcast, #calm, Want, Library'],
    ['paper: On Slow Water by M. Andersen', 'On Slow Water', 'Paper, M. Andersen, Want, Library'],
    ['dune p120', 'Dune', 'Page 120, Library'],
    ['dune page 120', 'Dune', 'Page 120, Library'],
    ['read 20 pages of dune', 'Dune', '20 more, Library'],
    ['dune 50%', 'Dune', 'Page 206, Library'],
    ['dune p120 yesterday', 'Dune', ''],
    ['glass garden s2e4', 'Glass Garden', 'Season 2, episode 4, Library'],
    ['winter kitchen p12', 'The Winter Kitchen', 'Page 12, Library'],
    ['finished dune', 'Dune', 'Finished, Library'],
    ['finished reading Dune 4 stars', 'Dune', 'Finished, ★★★★, Library'],
    ['finished The Winter Kitchen 3/5', 'The Winter Kitchen', 'Finished, ★★★, Library'],
  ];
  it.each(yes)('reads "%s"', (text, name, said) => {
    expect(match(text, reading())?.previewTitle).toBe(name);
    if (said) expect(chips(text)).toBe(said);
  });
  const no = [
    'book flight to Rome',
    'book a table for two',
    'book the dentist',
    'book hotel in Porto',
    'book train tickets',
    'watch the kids tonight',
    'watch the oven',
    'read the news',
    'read the contract',
    'read emails',
    'read to the children',
    'read the meter',
    'read Dune tomorrow',
    'film the school play',
    'finished the dishes',
    'finished work early',
    'finish the report',
    'play with the dog',
    'show Emma the garden',
    'course of antibiotics',
    'listen to mum',
    'talk to Maya',
    'game night with friends',
    'dune',
    'winter is coming',
    'paper towels',
    'series of calls',
    'article for the newsletter',
  ];
  it.each(no)('leaves "%s" to others', (text) => {
    expect(match(text, reading())).toBeNull();
  });
  it('asks which one is meant, and stores nothing', async () => {
    expect(match('slow p20', reading())?.previewTitle).toBe('Which slow?');
    expect(match('slow riv p20', reading())).toBeNull();
    // A whole title wins over the beginning of another.
    expect(match('slow rivers p20', reading())?.previewTitle).toBe('Slow Rivers');
    const twins = [work('Tides', {}, 'me', 'a'), work('Tides', {}, 'me', 'b')];
    const both = match('tides p20', reading({ index: twins.map(title), held: () => twins }));
    expect(both?.previewTitle).toBe('Which tides?');
    expect(await commit(context(), both?.parsedPayload ?? {})).toMatchObject({ ok: false });
  });
  const type = async (text: string) => {
    const found = match(text, reading());
    if (!found) throw Error(`Nobody read "${text}"`);
    return commit(context(), found.parsedPayload);
  };
  it('stores what its chips say', async () => {
    await seed(shelf());
    expect(await type('dune p120')).toMatchObject({ ok: true, label: 'Dune · Page 120 of 412' });
    expect(await type('read 20 pages of dune')).toMatchObject({ ok: true });
    expect((await get()).payload.progress).toBe(140);
    await type('glass garden s2e4');
    expect((await get('glass')).payload).toMatchObject({ season: 2, episode: 4 });
    await type('finished dune 4 stars');
    expect((await get()).payload).toMatchObject({ status: 'Finished', rating: 4, times: 1 });
    expect(await type('read Dune Messiah by Frank Herbert 412p #desert')).toMatchObject({
      ok: true,
      label: 'Dune Messiah · want',
    });
    const added = (await items()).find((i) => i.payload.title === 'Dune Messiah');
    expect(added?.payload).toMatchObject({
      creator: 'Frank Herbert',
      total: 412,
      status: 'Want',
      tags: ['desert'],
    });
  });
  it('refuses what cannot be true instead of storing something near', async () => {
    await seed([...shelf(), work('Talk', { unit: 'percent', total: 100, status: 'Finished' })]);
    expect(await type('glass garden p40')).toMatchObject({ ok: false });
    expect(await type('dune s1e2')).toMatchObject({ ok: false });
    expect(await type('read Dune')).toMatchObject({ ok: false });
    expect((await get()).payload.progress).toBe(100);
  });
  it('reads nothing while someone types', () => {
    const page = vi.spyOn(repo, 'page');
    const one = vi.spyOn(repo, 'read');
    for (const [text] of yes) match(text, reading());
    expect(page).not.toHaveBeenCalled();
    expect(one).not.toHaveBeenCalled();
  });
});
it('counts no time for a timer that was left on', () => {
  expect(minutesOf(0, 25 * 60_000)).toBe(25);
  expect(minutesOf(0, 20_000)).toBe(0);
  expect(minutesOf(0, 13 * 3_600_000)).toBe(0);
});
