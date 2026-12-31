import { MemoryDocuments } from '@adapters/memory/documents';
import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import { type CoreEventPayload, subscribeCoreEvents } from '@core/automations/engine';
import { commitImportPersonalBackup, exportPersonalBackupJson } from '@core/backup/backupService';
import { base, type Change, change } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { CaptureContext, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/habits/capture';
import {
  type Check,
  clear,
  consistency,
  type Entry,
  type Habit,
  key,
  type Mark,
  type Month,
  toggle,
  withSteps,
} from '@plugins/habits/engine';
import * as insights from '@plugins/habits/insights';
import { checkIn, type Desk } from '@plugins/habits/store';
import {
  assertLocalDate as d,
  getTodayLocalDate,
  listDaysLocalDate,
} from '@shared/dates/localDate';
import { afterEach, describe, expect, it, vi } from 'vitest';

const zone = 'Asia/Kolkata';
const root = 'users/A';
const day = d('2026-12-30');
const plain: Habit = {
  title: 'Walk',
  mode: 'Binary',
  goal: 1,
  unit: '',
  steps: [],
  start: d('2026-01-01'),
  anchor: 'Morning',
  area: '',
  cue: '',
  schedule: 'Daily',
  days: [0, 1, 2, 3, 4, 5, 6],
  interval: 1,
  state: 'Active',
  summary: false,
};
const habit = (id: string, more: Partial<Habit> = {}): Entry => ({
  ...makeItem('A', { ...plain, ...more }),
  id,
});
class Counted extends MemoryDocuments {
  sent: Change[][] = [];
  override async write(changes: Change[]) {
    this.sent.push(changes);
    await super.write(changes);
  }
}
const month = `${root}/habitRollups/2026-12`;
const marksOf = async (repo: MemoryDocuments) => (await repo.read<Month>(month))?.marks ?? {};
const did: Check = { ...clear, recorded: true, value: 1 };
const setup = () => {
  const repo = new Counted();
  const desk: Desk = { repo, uid: 'A', timezone: zone, root };
  return { repo, desk };
};
afterEach(() => vi.useRealTimers());

describe('a check-in', () => {
  it('is one write, in the month and nowhere else', async () => {
    const { repo, desk } = setup();
    const h = habit('walk');
    await checkIn(desk, h, day, did, undefined, [h], { at: '07:10' }).saved;
    expect(repo.sent.map((batch) => batch.map((c) => c.path))).toEqual([[month]]);
    expect(await repo.page(`${root}/habitLogs`)).toEqual([]);
    expect((await marksOf(repo))[key('walk', day)]).toMatchObject({ score: 1, at: '07:10', root });
  });
  it('is two writes with shared totals, which are counted from all fourteen habits', async () => {
    const { repo, desk } = setup();
    const all = Array.from({ length: 14 }, (_, i) => habit(`h${i}`, { summary: true }));
    let held: Month | undefined;
    for (const h of all.slice(0, 9)) held = checkIn(desk, h, day, did, held, all).next;
    await Promise.resolve();
    expect(repo.sent.every((batch) => batch.length === 2)).toBe(true);
    expect(await repo.read(`${root}/summaries/A_${day}`)).toMatchObject({ done: 9, total: 14 });
  });
  it('writes no totals for a day that asked for nothing, and zero of zero for a rest', async () => {
    const { repo, desk } = setup();
    const quota = habit('run', { summary: true, schedule: 'Weekly quota', interval: 1 });
    const met = checkIn(desk, quota, d('2026-12-28'), did, undefined, [quota]).next;
    checkIn(desk, quota, day, did, met, [quota]);
    expect(await repo.read(`${root}/summaries/A_${day}`)).toBeNull();
    const h = habit('walk', { summary: true });
    await checkIn(desk, h, day, { ...clear, skip: true }, undefined, [h]).saved;
    expect(await repo.read(`${root}/summaries/A_${day}`)).toMatchObject({ done: 0, total: 0 });
  });
  it('counts for others only from everything, never from the part a widget holds', async () => {
    const { repo, desk } = setup();
    const all = Array.from({ length: 5 }, (_, i) => habit(`h${i}`, { summary: true }));
    const [h0, h1] = all as [Entry, Entry];
    // Another device noted one that this one has not heard of.
    checkIn(desk, h1, day, did, undefined, all);
    const every = async () => all;
    const { saved, undo } = checkIn(desk, h0, day, did, undefined, [h0], { known: false, every });
    await saved;
    const totals = () => repo.read(`${root}/summaries/A_${day}`);
    await vi.waitFor(async () => expect(await totals()).toMatchObject({ done: 2, total: 5 }));
    // No batch on the way ever said one of one.
    const said = repo.sent.flat().filter((c) => c.path.includes('/summaries/'));
    expect(said.map((c) => (c.data as { total?: number }).total)).toEqual([5, 5]);
    undo();
    await vi.waitFor(async () => expect(await totals()).toMatchObject({ done: 1, total: 5 }));
    expect(Object.keys(await marksOf(repo))).toContain(key('h1', day));
  });
  it('undoes everything, the time and the low battery included', async () => {
    const { repo, desk } = setup();
    const h = habit('water', { mode: 'Target', goal: 8, minGoal: 3, unit: 'glasses' });
    const half = { ...did, value: 2 };
    const first = checkIn(desk, h, day, half, undefined, [h], { at: '07:10' });
    const before = (await marksOf(repo))[key('water', day)];
    const low = { at: '21:00', lowBattery: true };
    const second = checkIn(desk, h, day, toggle(h.payload, half, true), first.next, [h], low);
    expect((await marksOf(repo))[key('water', day)]).toMatchObject({
      value: 3,
      score: 1,
      low: true,
    });
    second.undo();
    expect((await marksOf(repo))[key('water', day)]).toEqual(before);
  });
  it('stays kept after a low-battery day, when it is read again with a full one', async () => {
    const { repo, desk } = setup();
    const h = habit('water', { mode: 'Target', goal: 9, minGoal: 3, unit: 'glasses' });
    await checkIn(desk, h, day, { ...did, value: 3 }, undefined, [h], { lowBattery: true }).saved;
    const saved = await repo.read<Month>(month);
    expect(consistency([h], [day], saved?.marks ?? {})).toBe(1);
    // A glass more on the same day, with the battery full again.
    checkIn(
      desk,
      h,
      day,
      { ...(saved?.marks[key('water', day)] as Mark), value: 4 },
      saved ?? undefined,
      [h],
    );
    expect((await marksOf(repo))[key('water', day)]).toMatchObject({
      value: 4,
      score: 1,
      low: true,
    });
  });
  it('says once that a habit was kept, and that a routine is finished', () => {
    const { desk } = setup();
    const said: CoreEventPayload[] = [];
    const stop = subscribeCoreEvents((e) => said.push(e));
    const h = habit('morning', { mode: 'Routine', steps: ['Wash', 'Read'], stepIds: ['w', 'r'] });
    const one = checkIn(desk, h, day, withSteps(h.payload, clear, ['w']), undefined, [h]);
    const two = checkIn(desk, h, day, withSteps(h.payload, clear, ['w', 'r']), one.next, [h]);
    checkIn(desk, h, day, { ...withSteps(h.payload, clear, ['w', 'r']), note: 'Slow' }, two.next, [
      h,
    ]);
    stop();
    expect(said.map((e) => e.on ?? e.event)).toEqual(['habit.logged', 'habit.routine_finished']);
    expect(said[1]).toMatchObject({
      itemId: 'morning',
      day,
      data: { title: 'Walk', anchor: 'Morning' },
    });
  });
});

it('keeps what two devices noted offline, for different habits and for one', async () => {
  const server = new MemoryDocuments();
  const [walk, read] = [habit('walk'), habit('read')];
  const desk: Desk = { repo: server, uid: 'A', timezone: zone, root };
  const { next } = checkIn(desk, walk, day, { ...did, note: 'By the river' }, undefined, [
    walk,
    read,
  ]);
  // Both devices know the month as it was. One adds another habit, the other rests nothing but a value.
  await checkIn(desk, read, day, did, next, [walk, read]).saved;
  await checkIn(
    desk,
    walk,
    day,
    { ...did, value: 0, recorded: false, note: 'By the river' },
    next,
    [walk, read],
  ).saved;
  const marks = await marksOf(server);
  expect(marks[key('read', day)]?.score).toBe(1);
  expect(marks[key('walk', day)]).toMatchObject({ score: 0, note: 'By the river' });
});
it('leaves a note alone that this device has not seen yet', async () => {
  const server = new MemoryDocuments();
  const desk: Desk = { repo: server, uid: 'A', timezone: zone, root };
  const h = habit('walk');
  await checkIn(desk, h, day, { ...clear, note: 'Rain' }, undefined, [h]).saved;
  await checkIn(desk, h, day, did, undefined, [h], { known: false }).saved;
  expect((await marksOf(server))[key('walk', day)]).toMatchObject({ note: 'Rain', score: 1 });
});
it('survives closing the page, through the copy on this device', async () => {
  const server = new MemoryDocuments();
  const report = { status: vi.fn(), refused: vi.fn() };
  const local = new LocalDocuments('A', Promise.resolve(server), report);
  const h = habit('walk');
  await checkIn({ repo: local, uid: 'A', timezone: zone, root }, h, day, did, undefined, [h]).saved;
  await vi.waitFor(async () => expect((await marksOf(server))[key('walk', day)]?.score).toBe(1));
});

it('still carries and restores logs of earlier versions, and reads old months the same', async () => {
  const old = {
    root,
    value: 1,
    steps: [],
    skip: false,
    note: 'Before the change',
    recorded: true,
    timezone: zone,
    score: 1,
  };
  const h = habit('walk');
  const store = new InMemoryDataStore({ persistToBrowserStorage: false });
  await loadOrBootstrapWorkspace(store, {
    uid: 'A',
    displayName: 'Ana',
    email: null,
    photoUrl: null,
    provider: 'local-sandbox',
  });
  const first = d('2026-12-28');
  const log = { ...base(`walk_${first}`), habitId: 'walk', localDate: first, ...old };
  await store.documents.write([
    change(`${root}/modules/habits/items`, h),
    change(`${root}/habitLogs`, log as never),
    change(`${root}/habitRollups`, {
      ...base('2026-12'),
      marks: { [key('walk', first)]: old },
    } as never),
  ]);
  // Then the new version takes over, in the same month.
  const held = await store.documents.read<Month>(month);
  const desk: Desk = { repo: store.documents, uid: 'A', timezone: zone, root };
  await checkIn(desk, h, day, did, held ?? undefined, [h]).saved;
  const archive = await exportPersonalBackupJson(store, defaultPluginRegistry, 'A');
  const fresh = new InMemoryDataStore({ persistToBrowserStorage: false });
  await commitImportPersonalBackup(fresh, 'A', archive, 'skip_existing');
  const logs = await fresh.documents.page(`${root}/habitLogs`);
  expect(logs).toMatchObject([{ id: `walk_${first}`, note: 'Before the change', score: 1 }]);
  const marks = (await fresh.documents.read<Month>(month))?.marks ?? {};
  expect(marks[key('walk', first)]).toEqual(old);
  expect(Object.keys(marks)).toHaveLength(2);
  expect(consistency([h], listDaysLocalDate(first, day), marks)).toBeCloseTo(2 / 3);
});

describe('one line', () => {
  const rows = [
    habit('med', { title: 'Meditate' }),
    habit('water', { title: 'Drink water', mode: 'Target', goal: 8, unit: 'glasses' }),
    habit('read', { title: 'Reading', mode: 'Target', goal: 20, unit: 'pages' }),
    habit('wine', { title: 'Wine', mode: 'Limit', goal: 1, unit: 'glasses' }),
    habit('five', { title: 'Couch to 5' }),
    habit('run', { title: 'Running', state: 'Paused' }),
    habit('t1', { title: 'Stretch arms' }),
    habit('t2', { title: 'Stretch legs' }),
  ];
  const ctx: CaptureContext = {
    today: day,
    timezone: zone,
    currency: 'EUR',
    spaceType: 'personal',
    weekStart: 'monday',
    index: [],
    held: (c) => (c === 'modules/habits/items' ? rows : []),
  };
  const read = (line: string) => {
    const found = match(line, ctx);
    return found && [found.previewTitle, found.previewChips[0]?.label];
  };
  it.each([
    ['done meditate', ['Meditate', 'Kept']],
    ['Did Meditate', ['Meditate', 'Kept']],
    ['water 3', ['Drink water', '+3 glasses']],
    ['water 1 glass', ['Drink water', '+1 glasses']],
    ['log reading 20', ['Reading', '+20 pages']],
    ['log reading 2,5 pages', ['Reading', '+2.5 pages']],
    ['wine 1', ['Wine', '+1 glasses']],
    ['done couch to 5', ['Couch to 5', 'Kept']],
  ])('reads %s', (line, says) => expect(read(line)).toEqual(says));
  it.each([
    'meditate',
    'meditate 10',
    'done',
    'done running',
    'running 5',
    'done stretch',
    'done wine',
    'log reading',
    'reading 20 km',
    'water 3 plants',
    'water the plants',
    'done report',
    'read 20',
    'reading 0',
    'done meditate tomorrow',
    'buy water 3',
    'spent 12 lunch',
    '',
    '3',
  ])('leaves alone: %s', (line) => expect(read(line)).toBeNull());
  it('knows nothing where nothing is held', () =>
    expect(match('done meditate', { ...ctx, held: undefined })).toBeNull());

  const space = (repo: MemoryDocuments): SpaceContext => ({
    repo,
    spaceType: 'personal',
    spaceId: 'A',
    viewerUid: 'A',
    timezone: zone,
    effectiveScope: 'full_edit',
    readOnly: false,
  });
  it('stores it, says what was stored, and takes it back', async () => {
    const repo = new Counted();
    const now = getTodayLocalDate(zone);
    await repo.write(rows.map((h) => change(`${root}/modules/habits/items`, h)));
    const three = await commit(space(repo), match('water 3', ctx)?.parsedPayload ?? {});
    const more = await commit(space(repo), match('water 2', ctx)?.parsedPayload ?? {});
    expect(three).toMatchObject({ ok: true, label: 'Drink water · 3 of 8 glasses' });
    expect(more).toMatchObject({ ok: true, label: 'Drink water · 5 of 8 glasses' });
    const marks = async () =>
      (await repo.read<Month>(`${root}/habitRollups/${now.slice(0, 7)}`))?.marks ?? {};
    expect((await marks())[key('water', now)]?.value).toBe(5);
    if (more.ok) more.undo?.();
    expect((await marks())[key('water', now)]?.value).toBe(3);
    const done = match('done meditate', ctx)?.parsedPayload ?? {};
    expect(await commit(space(repo), done)).toMatchObject({ ok: true, label: 'Meditate · kept' });
    expect(await commit(space(repo), done)).toMatchObject({ ok: false });
    expect(await commit(space(repo), { id: 'run' })).toMatchObject({ ok: false });
  });
});

describe('numbers for other rooms', () => {
  async function filled() {
    const repo = new Counted();
    const [walk, read] = [
      habit('walk'),
      habit('read', { title: 'Reading', mode: 'Target', goal: 20, unit: 'pages' }),
    ];
    await repo.write([walk, read].map((h) => change(`${root}/modules/habits/items`, h)));
    const mark = (score: number | null, value: number, at = root): Mark => ({
      ...clear,
      root: at,
      score,
      value,
      timezone: zone,
      recorded: true,
      skip: score === null,
    });
    const marks = {
      [key('walk', d('2026-12-28'))]: mark(1, 1),
      [key('walk', d('2026-12-29'))]: mark(null, 0),
      [key('read', d('2026-12-28'))]: mark(1, 25),
      [key('read', d('2026-12-29'))]: mark(0.5, 10),
      [key('duo', d('2026-12-29'))]: mark(1, 1, 'circles/pair'),
    };
    await repo.write([change(`${root}/habitRollups`, { ...base('2026-12'), marks } as never)]);
    const ctx: SpaceContext = {
      repo,
      spaceType: 'personal',
      spaceId: 'A',
      viewerUid: 'A',
      timezone: zone,
      effectiveScope: 'full_edit',
      readOnly: false,
    };
    return { repo, ctx, range: { startDate: '2026-12-28', endDate: '2026-12-29' } };
  }
  it('measures all, one, its pages, and what is kept with others', async () => {
    const { ctx, range } = await filled();
    const ids = (await insights.metrics?.(ctx))?.map((m) => m.id);
    expect(ids).toEqual(['all', 'habit:read', 'habit:walk', 'amount:read', 'circles']);
    const values = await Promise.all(
      (ids ?? []).map(async (id) => (await insights.readMetric?.(ctx, id, range))?.value),
    );
    // Two kept in full; one walk; one full day of reading; 25 + 10 pages; one with the circle.
    expect(values).toEqual([2, 1, 1, 35, 1]);
  });
  it('gives a line of its own only to habits someone chose', async () => {
    const { ctx, range } = await filled();
    const ids = async (settings?: object) =>
      (await insights.series?.({ ...ctx, settings } as SpaceContext, range))?.map(
        (s) => s.seriesId,
      );
    expect(await ids()).toEqual(['habits.done']);
    expect(await ids({ compare: ['read', 'gone'] })).toEqual(['habits.done', 'habits.read']);
  });
});
