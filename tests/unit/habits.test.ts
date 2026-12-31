import { MemoryDocuments } from '@adapters/memory/documents';
import { base } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import {
  clear,
  consistency,
  credit,
  days,
  type Habit,
  key,
  logBatch,
  type Summary,
  scheduled,
  together,
  year,
} from '@plugins/habits/engine';
import { expect, it } from 'vitest';

const day = '2026-12-30';
const habit: Habit = {
  title: 'Morning',
  mode: 'Binary',
  goal: 8,
  steps: ['a', 'b'],
  anchor: 'Morning',
  area: 'Home',
  cue: '',
  schedule: 'Daily',
  days: [0, 1, 2, 3, 4, 5, 6],
  start: '2026-01-01',
  state: 'Active',
  unit: 'cups',
  summary: false,
  interval: 2,
};
const check = { ...clear, recorded: true, value: 1, steps: [0] };
it('counts binary, target, limit and partial routines without implicit success', () => {
  expect(credit(habit, check)).toBe(1);
  expect(credit({ ...habit, mode: 'Target' }, check)).toBe(0.125);
  expect(credit({ ...habit, mode: 'Limit' }, clear)).toBe(0);
  expect(credit({ ...habit, mode: 'Limit', goal: 0 }, { ...check, value: 0 })).toBe(1);
  expect(credit({ ...habit, mode: 'Routine' }, check)).toBe(0.5);
});
it('excludes rest and grace, respects cadence and caps weekly credit', () => {
  const h = makeItem('a', { ...habit, days: [0, 1, 2] });
  const m = { ...check, score: 1, timezone: 'Asia/Kolkata' };
  const marks = {
    [key(h.id, day)]: m,
    [key(h.id, '2026-12-29')]: { ...m, skip: true, score: null },
  };
  expect(consistency([h], days(day, 4), marks)).toBe(0.5);
  expect(consistency([h], ['2026-12-29'], marks)).toBeNull();
  expect(
    consistency(
      [{ ...h, payload: { ...habit, schedule: 'Weekly quota', interval: 1 } }],
      days(day, 3),
      marks,
    ),
  ).toBe(1);
  expect(scheduled({ ...habit, schedule: 'Every N days' }, '2026-01-02')).toBe(false);
});
it('batches private logs and month, projects only opted-in aggregates', async () => {
  const repo = new MemoryDocuments();
  const h = makeItem('a', habit);
  const first = logBatch('a', 'Asia/Kolkata', 'users/a', h, day, check, undefined, [h]);
  // The month holds the same as a log of its own did, so a check-in is one write.
  expect(first.batch.map((c) => c.path)).toEqual(['users/a/habitRollups/2026-12']);
  await repo.write(first.batch);
  const marks = await year(repo, 'a', '2026');
  expect(marks[key(h.id, day)]?.score).toBe(1);
  h.payload.summary = true;
  const second = logBatch(
    'a',
    'Asia/Kolkata',
    'users/a',
    h,
    day,
    { ...check, note: 'private' },
    first.next,
    [h],
  );
  expect(second.batch).toHaveLength(2);
  expect(second.batch[1]?.data).toMatchObject({ done: 1, total: 1 });
  expect(JSON.stringify(second.batch[1])).not.toContain('private');
});
it('compares local day labels across timezones even on different UTC dates', () => {
  const s: Summary = { ...base(), day, actor: 'a', done: 1, total: 1 };
  const rows = [
    { ...s, timezone: 'Pacific/Auckland' },
    { ...s, actor: 'b', timezone: 'America/Los_Angeles' },
  ];
  expect(together(rows, ['a', 'b'], day)).toBe(1);
  expect(together(rows, ['a', 'b', 'c'], day)).toBeCloseTo(2 / 3);
  expect(together(rows, ['a', 'b'], '2026-12-29')).toBe(0);
});

it('publishes normalized credits only from the active space and date range', async () => {
  const { defaultPluginRegistry } = await import('@core/plugins/catalog');
  const provider = defaultPluginRegistry.getById('habits')?.analyticsProvider;
  const repo = new MemoryDocuments();
  for (const root of ['users/a', 'circles/pair']) {
    const h = makeItem('a', habit);
    await repo.write(logBatch('a', 'Asia/Kolkata', root, h, day, check, undefined, [h]).batch);
  }
  const context = {
    repo,
    spaceType: 'personal',
    viewerUid: 'a',
    spaceId: 'a',
    effectiveScope: 'full_edit',
    readOnly: false,
  } as const;
  const dates = { startDate: '2026-12-01', endDate: day };
  expect((await provider?.getTimeSeries(context, dates))?.[0]?.points).toEqual([
    { date: day, value: 1 },
  ]);
  expect((await provider?.getTimeSeries({ ...context, spaceId: 'b' }, dates))?.[0]?.points).toEqual(
    [],
  );
  expect(
    (await provider?.getKPIs({ ...context, spaceType: 'circle', spaceId: 'pair' }, dates))?.[0]
      ?.value,
  ).toBe(1);
});
