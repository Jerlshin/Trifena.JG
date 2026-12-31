import { MemoryDocuments } from '@adapters/memory/documents';
import { type Item, makeItem } from '@core/data/item';
import type { Log, Mark } from '@core/data/logs';
import { NotHereYet } from '@core/plugins/live';
import type { Measure, SpaceContext } from '@core/plugins/types';
import { type Goal, percent, type Step } from '@plugins/goals/engine';
import * as insights from '@plugins/goals/insights';
import { readDays, readWeeks, stand, standings } from '@plugins/goals/reading';
import { assertLocalDate as day } from '@shared/dates/localDate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Item<Goal>;
const row = (id: string, more: Partial<Goal>): Row => ({
  ...makeItem<Goal>('me', {
    title: id,
    body: '',
    tags: [],
    links: [],
    activity: {},
    start: day('2026-01-01'),
    due: day('2026-06-19'),
    target: 0,
    unit: '',
    currency: '',
    metric: null,
    progress: { value: 0, asOf: '' },
    milestones: [],
    state: 'Active',
    ...more,
  }),
  id,
});
const meditate = { plugin: 'habits', id: 'habit:h1', label: 'Meditate kept' };
const rows = [
  row('sit', {
    title: 'Sit for 100 days',
    target: 100,
    unit: 'days',
    metric: meditate,
    // Saved in spring. The habit has gone on since.
    progress: { value: 40, asOf: '2026-04-01T08:00:00Z' },
  }),
  row('books', {
    title: 'Read 24 books',
    due: day('2026-12-31'),
    target: 24,
    unit: 'books',
    tags: ['reading'],
    // Two people added, and only one of them reached this field.
    progress: { value: 12, asOf: '2026-05-01T08:00:00Z', base: 10 },
    milestones: [
      {
        id: 'a',
        title: 'Half of it',
        done: true,
        due: day('2026-06-30'),
        doneOn: day('2026-06-16'),
      },
      { id: 'b', title: 'A long one', done: false, due: day('2026-06-18') },
    ],
    nextReview: day('2026-06-20'),
    reviewedOn: day('2026-06-16'),
    links: [{ targetPlugin: 'library', targetId: 'dune', label: 'Dune' }],
  }),
  row('rest', { due: day('2026-06-18'), state: 'Resting', target: 5 }),
  row('won', {
    title: 'Learn to swim',
    due: day('2026-12-31'),
    state: 'Reached',
    target: 10,
    unit: 'lengths',
    finish: { day: day('2026-06-17'), value: 11 },
  }),
];
const mark = (more: Partial<Step>, by = 'me'): Mark<Step> => ({
  kind: 'add',
  t: Date.parse('2026-05-01T08:00:00Z') / 1000,
  by,
  ...more,
});
const marks = {
  'books_2026-05-01_me_a': mark({ add: 2, note: 'Dune, both parts' }),
  'books_2026-05-02_you_b': mark({ add: 3 }, 'you'),
  'books_2026-06-16_me_c': mark({ kind: 'review', said: 'kept' }),
  'sit_2026-06-16_me_d': mark({ kind: 'review', said: 'changed' }),
};
let repo: MemoryDocuments;
/** The habit says 90 of 100 up to now, and one for each day asked about. */
const habit: Measure = {
  option: { id: 'habit:h1', label: 'Meditate kept', unit: 'days' },
  read: async (r) => ({
    value: r.startDate === '2026-01-01' ? 90 : 4,
    asOf: '2026-06-21T08:00:00Z',
  }),
};
const measure = vi.fn(async (): Promise<Measure | null> => habit);
const context = (more: Partial<SpaceContext> = {}): SpaceContext => ({
  repo,
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  timezone: 'Europe/Berlin',
  records: { goals: rows },
  complete: { goals: true },
  measure,
  ...more,
});
const week = { startDate: '2026-06-15', endDate: '2026-06-21' };
const today = day('2026-06-21');
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-21T08:00:00Z'));
  measure.mockReset();
  measure.mockImplementation(async () => habit);
  localStorage.clear();
  repo = new MemoryDocuments(true);
  const log: Log<Step> = {
    id: '2026',
    schemaVersion: 1,
    revision: 1,
    createdAt: '2026-05-01T08:00:00Z',
    updatedAt: '2026-05-01T08:00:00Z',
    deletedAt: null,
    deletedBy: null,
    purgeAfter: null,
    marks,
    last: 'books_2026-05-01_me_a',
  };
  await repo.write([{ path: 'users/me/modules/goals/logs/2026', data: log }]);
});
afterEach(() => vi.useRealTimers());

describe('one number everywhere', () => {
  it('reads what the page reads, live or added up, and never the old copy', async () => {
    const now = await standings(context(), rows, today);
    expect(now.map((n) => [n.value, n.how])).toEqual([
      [90, 'live'],
      [15, 'counted'],
      [0, 'counted'],
      [11, 'counted'],
    ]);
  });
  it('gives The River and the digest the same number as the page', async () => {
    const events = (await insights.timeline?.(context(), week)) ?? [];
    expect(events.find((e) => e.id === 'sit')?.subtitle).toBe('Its date · 90 of 100 days');
    const digest = await insights.digest?.(context(), week, []);
    expect(digest).toEqual({
      headline: '2 active goals',
      highlights: [
        'Reached: Learn to swim',
        'Milestones: Half of it',
        'Closest: Sit for 100 days, 90%',
      ],
    });
    const [now] = await standings(context(), rows, today);
    expect(percent(rows[0]?.payload as Goal, now?.value)).toBe(90);
  });
  it('keeps the last number and its day when a measure is gone, late or not theirs to read', async () => {
    const [sit] = rows as [Row];
    const saved = { value: 40, asOf: '2026-04-01T08:00:00Z' };
    measure.mockResolvedValue(null);
    expect(await stand(context(), sit.payload, today)).toEqual({ ...saved, how: 'gone' });
    measure.mockRejectedValue(new NotHereYet('later'));
    expect(await stand(context({ thrifty: true }), sit.payload, today)).toEqual({
      ...saved,
      how: 'later',
    });
    measure.mockClear();
    // Someone else's goal must never be filled with the habits of whoever looks at it.
    expect(await stand(context({ spaceId: 'you' }), sit.payload, today)).toEqual({
      ...saved,
      how: 'theirs',
    });
    expect(measure).not.toHaveBeenCalled();
  });
  it('asks a dashboard for no history', async () => {
    const page = vi.spyOn(repo, 'page');
    const now = await standings(context({ thrifty: true }), rows, today);
    expect(now[1]).toEqual({ value: 12, asOf: '2026-05-01T08:00:00Z', how: 'later' });
    expect(page).not.toHaveBeenCalled();
  });
  it('reads earlier days and weeks for a path', async () => {
    const [sit] = rows as [Row];
    expect(await readDays(context(), sit.payload, [today])).toEqual([{ day: today, value: 90 }]);
    const weeks = [{ from: day('2026-06-15'), to: day('2026-06-21'), whole: false, running: true }];
    expect((await readWeeks(context(), sit.payload, weeks, today))[0]?.value).toBe(4);
    expect(await readDays(context({ spaceId: 'you' }), sit.payload, [today])).toEqual([]);
  });
});

describe('what The River shows', () => {
  it('has dates, milestones, reviews and what was reached, each on its own day', async () => {
    const events = (await insights.timeline?.(context(), week)) ?? [];
    expect(
      events.map((e) => [e.date, e.title, e.subtitle]).sort((a, b) => (`${a}` < `${b}` ? -1 : 1)),
    ).toEqual([
      ['2026-06-16', 'Half of it', 'Milestone reached · Read 24 books'],
      ['2026-06-16', 'Looked back on 2 goals', 'Sit for 100 days, Read 24 books'],
      ['2026-06-17', 'Learn to swim', 'Reached · 11 of 10 lengths'],
      ['2026-06-18', 'A long one', 'Milestone · Read 24 books'],
      ['2026-06-18', 'rest', 'Resting · 0 of 5'],
      ['2026-06-19', 'Sit for 100 days', 'Its date · 90 of 100 days'],
      ['2026-06-20', 'Read 24 books', 'Time to look at this goal again'],
    ]);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  });
  it('leaves no trace of a part that is switched off', async () => {
    const settings = { features: { milestones: false, reviews: false } };
    const events = (await insights.timeline?.(context({ settings }), week)) ?? [];
    expect(events.map((e) => e.id).sort()).toEqual(['rest', 'sit', 'won']);
  });
});

it('answers about a tag, a record it follows or is linked with, and a day', async () => {
  const ask = async (about: Parameters<NonNullable<typeof insights.facts>>[1]['about']) =>
    ((await insights.facts?.(context(), { about })) ?? []).map((f) => [f.label, f.formatted]);
  expect(await ask({ tag: 'reading' })).toEqual([['Read 24 books', '15 of 24 books']]);
  expect(await ask({ uri: 'trifena://users/me/library/items/dune' })).toEqual([
    ['Read 24 books', '15 of 24 books'],
  ]);
  expect(await ask({ uri: 'trifena://users/me/habits/items/h1' })).toEqual([
    ['Sit for 100 days', '90 of 100 days'],
  ]);
  expect(await ask({ day: day('2026-06-16') })).toEqual([['Half of it', 'Milestone']]);
  expect(await ask({ day: day('2026-06-17') })).toEqual([['Learn to swim', 'Reached']]);
  expect(await ask({ tag: 'nothing' })).toEqual([]);
});
it('says what a goal under way asks of each month, to whoever counts it', async () => {
  const wanted = { plugin: 'library', id: 'library.books_finished' };
  const goal = (more: object) =>
    row('aim', {
      ...{ title: 'Read 24 books', target: 24, unit: 'books', due: day('2026-12-31') },
      ...{ metric: { ...wanted, label: 'Books finished' }, ...more },
    });
  const ask = async (more: object, measure = wanted) =>
    ((await insights.aims?.(context({ records: { goals: [goal(more)] } }), measure)) ?? []).map(
      (a) => a.perMonth,
    );
  // By hand: 24 books in the twelve months of a year.
  expect(await ask({})).toEqual([2]);
  expect(await ask({ due: day('2026-06-30') })).toEqual([4]);
  // Shorter than a month: all of it at once.
  expect(await ask({ start: day('2026-06-10'), due: day('2026-06-25'), target: 3 })).toEqual([3]);
  for (const more of [
    ...[{ state: 'Resting' }, { state: 'Reached' }, { due: null }, { due: day('2026-02-01') }],
    ...[{ start: day('2026-12-01') }, { direction: 'down' }, { metric: null }],
  ])
    expect(await ask(more)).toEqual([]);
  expect(await ask({}, { plugin: 'library', id: 'library.finished' })).toEqual([]);
});
it('writes two tables, with every amount as a plain number', async () => {
  const files = (await insights.exportCsv?.(context())) ?? [];
  expect(files.map((f) => f.filename)).toEqual(['trifena-goals.csv', 'trifena-goals-history.csv']);
  expect(files[0]?.csvContent).toContain(
    'Read 24 books,Active,up,2026-01-01,2026-12-31,,15,24,books',
  );
  const lines = files[1]?.csvContent.split('\r\n') ?? [];
  expect(lines.find((l) => l.includes('Dune, both parts'))).toBe(
    'Read 24 books,2026-05-01,add,2,12,books,"Dune, both parts"',
  );
  expect(lines.filter((l) => l.includes('review'))).toHaveLength(2);
});
