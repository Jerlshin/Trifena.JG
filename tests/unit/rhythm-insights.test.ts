import { MemoryDocuments } from '@adapters/memory/documents';
import { type Item, makeItem } from '@core/data/item';
import { NotHereYet } from '@core/plugins/live';
import type { SpaceContext } from '@core/plugins/types';
import { type RhythmEntry, timed } from '@plugins/rhythm/engine';
import * as insights from '@plugins/rhythm/insights';
import { assertLocalDate as day } from '@shared/dates/localDate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const home = 'Europe/Berlin';
type Row = Item<RhythmEntry>;
const row = (id: string, more: Partial<RhythmEntry>): Row => ({
  ...makeItem<RhythmEntry>('me', {
    kind: 'event',
    title: id,
    date: day('2026-06-15'),
    body: '',
    tags: [],
    links: [],
    activity: {},
    ...more,
  }),
  id,
});
const at = (date: string, time: string, end: string, tz?: string) =>
  timed({ day: day(date), time, end, tz }, home);
const rows = [
  row('standup', {
    ...at('2026-06-15', '09:00', '09:30'),
    every: { n: 1, unit: 'week', days: [0, 2] },
  }),
  row('trip', {
    date: day('2026-06-19'),
    endDate: day('2026-06-22'),
    place: 'Lisbon',
    tags: ['trip'],
  }),
  row('exam', { kind: 'countdown', date: day('2026-06-20'), tags: ['study'] }),
  // An hour and a half on Monday, and two hours across midnight on Saturday.
  row('writing', { kind: 'timeblock', tags: ['study'], ...at('2026-06-15', '10:00', '11:30') }),
  row('night', {
    kind: 'timeblock',
    tags: ['study', 'night'],
    ...at('2026-06-20', '23:00', '01:00'),
    links: [{ targetPlugin: 'tasks', targetId: 't1', label: 'Essay' }],
  }),
  row('later', { kind: 'timeblock', tags: ['study'], ...at('2026-06-25', '10:00', '12:00') }),
];
const context = (more: Partial<SpaceContext> = {}): SpaceContext => ({
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  timezone: home,
  records: { rhythm: rows },
  complete: { rhythm: true },
  ...more,
});
const week = { startDate: '2026-06-15', endDate: '2026-06-21' };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // 10:00 in Berlin on a Sunday.
  vi.setSystemTime(new Date('2026-06-21T08:00:00Z'));
});
afterEach(() => vi.useRealTimers());

it('counts what begins on each day, countdowns left out', async () => {
  const [events] = await insights.series(context(), week);
  // By hand: Monday stand-up and writing, Wednesday stand-up, Friday trip, Saturday night block.
  expect(events?.points).toEqual([
    { date: '2026-06-15', value: 2 },
    { date: '2026-06-17', value: 1 },
    { date: '2026-06-19', value: 1 },
    { date: '2026-06-20', value: 1 },
  ]);
});
it('gives other rooms real times, lengths and last days', async () => {
  const events = (await insights.timeline?.(context(), week)) ?? [];
  const of = (id: string) => events.find((e) => e.id === id);
  expect(events).toHaveLength(6);
  expect(of('writing')).toMatchObject({
    date: '2026-06-15',
    at: '10:00',
    minutes: 90,
    kind: 'schedule',
  });
  expect(of('trip')).toMatchObject({
    date: '2026-06-19',
    endDate: '2026-06-22',
    subtitle: 'Lisbon',
  });
  expect(of('trip')).not.toHaveProperty('at');
  expect(of('exam')).toMatchObject({ kind: 'milestone', tone: 'shared' });
});
it('sums the week up in one line', async () => {
  const digest = await insights.digest?.(context(), week, []);
  // Two stand-ups, the trip and two blocks. 1 h + 1 h 30 min + 2 h.
  expect(digest?.headline).toBe('5 entries in your calendar, 4 h 30 min booked');
  expect(digest?.highlights).toEqual(['Fullest day: Monday, 2', 'exam on Saturday']);
});
describe('hours for a goal', () => {
  it('are measured by tag, in tenths', async () => {
    const options = (await insights.metrics?.(context())) ?? [];
    expect(options.map((o) => [o.id, o.unit, o.scale, o.better])).toEqual([
      ['hours', 'h', 1, 'more'],
      ['hours:night', 'h', 1, 'more'],
      ['hours:study', 'h', 1, 'more'],
    ]);
  });
  it('count only what has been, day by day', async () => {
    const value = async (id: string, startDate: string, endDate: string) =>
      (await insights.readMetric?.(context(), id, { startDate, endDate }))?.value;
    expect(await value('hours:study', '2026-06-15', '2026-06-21')).toBe(35);
    expect(await value('hours:night', '2026-06-20', '2026-06-20')).toBe(10);
    // The block on the 25th is still a plan.
    expect(await value('hours:study', '2026-06-15', '2026-06-30')).toBe(35);
    expect(await value('hours', '2026-06-22', '2026-06-30')).toBe(0);
    expect(await insights.readMetric?.(context(), 'other', week)).toBeNull();
  });
  it('knows an ordinary week', async () => {
    const weekly = row('weekly', {
      kind: 'timeblock',
      ...at('2026-01-05', '10:00', '12:30'),
      every: { n: 1, unit: 'week' },
    });
    const [all] = (await insights.metrics?.(context({ records: { rhythm: [weekly] } }))) ?? [];
    expect(all?.usual).toBe(25);
  });
});
describe('answers for other rooms', () => {
  const ask = async (about: Parameters<NonNullable<typeof insights.facts>>[1]['about']) =>
    ((await insights.facts?.(context(), { about })) ?? []).map((f) => [f.label, f.formatted]);
  it('about a day', async () => {
    expect(await ask({ day: day('2026-06-20') })).toEqual([
      ['trip', 'All day'],
      ['exam', 'All day'],
      ['night', 'From 23:00'],
    ]);
  });
  it('about a tag: what comes next, and hours so far', async () => {
    expect(await ask({ tag: 'study' })).toEqual([
      ['later', '4 days to go'],
      ['Booked in the last 90 days', '3 h 30 min'],
    ]);
  });
  it('about something that is under way', async () => {
    expect(await ask({ tag: 'trip' })).toEqual([['trip', 'Going on now']]);
  });
  it('about a record that a block belongs to', async () => {
    expect(await ask({ uri: 'trifena://users/me/tasks/items/t1' })).toEqual([
      ['Booked in the last 90 days', '2 h'],
    ]);
  });
});
describe('a part that is switched off', () => {
  const off = (key: string) => context({ settings: { features: { [key]: false } } });
  it('leaves no countdown and no block behind', async () => {
    const ids = async (c: SpaceContext) =>
      ((await insights.timeline?.(c, week)) ?? []).map((e) => e.id);
    expect(await ids(off('countdowns'))).not.toContain('exam');
    expect(await ids(off('blocks'))).not.toContain('writing');
    expect(await insights.metrics?.(off('blocks'))).toEqual([]);
    expect(await insights.facts?.(off('blocks'), { about: { tag: 'night' } })).toEqual([]);
  });
});
it('takes everything out as a calendar file, whatever is switched off', async () => {
  const [file] =
    (await insights.exportCsv?.(context({ settings: { features: { countdowns: false } } }))) ?? [];
  expect(file?.filename).toBe('trifena-time.ics');
  expect(file?.csvContent.match(/BEGIN:VEVENT/g)).toHaveLength(rows.length);
});
it('makes no number from a part of the list', async () => {
  const repo = Object.assign(new MemoryDocuments(), { holds: () => false });
  const part = context({ repo, complete: { rhythm: false }, thrifty: true });
  await expect(insights.metrics?.(part)).rejects.toBeInstanceOf(NotHereYet);
});
