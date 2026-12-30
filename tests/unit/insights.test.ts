import type { NormalizedTimeSeries } from '@core/plugins/types';
import {
  buckets,
  compare,
  correlation,
  daily,
  daysOf,
  digestWeek,
  enoughDays,
  quantile,
  rangeFor,
  total,
} from '@plugins/analytics/engine';
import type { Goal } from '@plugins/goals/engine';
import { pace, ratio, remaining } from '@plugins/goals/engine';
import { addDaysLocalDate } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

let seed = 42;
const random = () => {
  seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
  return seed / 4_294_967_296;
};
const series = (
  pluginId: string,
  values: (number | null)[],
  aggregation: NormalizedTimeSeries['aggregation'] = 'avg',
): NormalizedTimeSeries => ({
  pluginId,
  seriesId: `${pluginId}.x`,
  label: pluginId,
  unit: '',
  aggregation,
  correlatable: true,
  points: values.flatMap((value, i) =>
    value === null ? [] : [{ date: addDaysLocalDate('2026-01-01', i), value }],
  ),
});
const span = (n: number) =>
  daysOf({ startDate: '2026-01-01', endDate: addDaysLocalDate('2026-01-01', n - 1) });

describe('daily values', () => {
  it('counts silent days as zero for totals, from first use, and as unknown for averages', () => {
    const values = [null, null, 2, null, 1];
    expect(daily(series('a', values, 'sum'), span(5))).toEqual([null, null, 2, 0, 1]);
    expect(daily(series('a', values), span(5))).toEqual([null, null, 2, null, 1]);
  });
  it('groups long ranges by week', () => {
    const grouped = buckets(series('a', new Array(60).fill(1), 'sum'), span(60));
    expect(grouped.values.reduce<number>((a, b) => a + (b ?? 0), 0)).toBe(60);
    expect(grouped.labels.length).toBeLessThan(11);
  });
  it('names ranges in local days', () => {
    expect(rangeFor('7 days', '2026-03-02')).toEqual({
      startDate: '2026-02-24',
      endDate: '2026-03-02',
    });
    expect(rangeFor('This year', '2026-03-02').startDate).toBe('2026-01-01');
  });
});
describe('what moves together', () => {
  it('matches known statistics', () => {
    expect(quantile(0.975)).toBeCloseTo(1.959964, 5);
    expect(quantile(0.5)).toBeCloseTo(0, 9);
    expect(quantile(0.001)).toBeCloseTo(-3.090232, 5);
    expect(correlation([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1, 12);
    expect(correlation([1, 1, 1], [1, 2, 3])).toBeNull();
  });
  it('says nothing before there are enough paired days', () => {
    const line = Array.from({ length: enoughDays - 1 }, (_, i) => i);
    const found = compare([series('a', line), series('b', line)], span(enoughDays - 1));
    expect(found).toEqual({ links: [], compared: 0, waiting: 1 });
  });
  it('says nothing when one side never varies', () => {
    const a = Array.from({ length: 40 }, random);
    expect(compare([series('a', a), series('b', new Array(40).fill(3))], span(40)).compared).toBe(
      0,
    );
  });
  it('finds a real link and describes it honestly', () => {
    const a = Array.from({ length: 60 }, () => Math.round(random() * 5));
    const b = a.map((v) => v * 10 + random() * 12);
    const [link] = compare([series('habits', a), series('journal', b)], span(60)).links;
    expect(link).toMatchObject({ days: 60, lag: 0, strength: 'strong' });
    expect(link?.low).toBeGreaterThan(0);
    expect(link?.more).toBeGreaterThan(link?.less ?? 0);
  });
  it('finds a link that arrives a day later', () => {
    const a = Array.from({ length: 80 }, random);
    const b = a.map((_, i) => (a[i - 1] ?? 0.5) + random() * 0.2);
    const [link] = compare([series('sleep', a), series('mood', b)], span(80)).links;
    expect(link?.lag).toBe(1);
    expect(link?.a.pluginId).toBe('sleep');
  });
  it('rarely mistakes noise for a pattern, even with trends in both and many pairs', () => {
    let alarms = 0;
    for (let round = 0; round < 200; round++) {
      const noisy = (id: string) => {
        let level = 0;
        return series(
          id,
          Array.from({ length: 60 }, () => {
            level = level * 0.5 + random() - 0.5;
            return level;
          }),
        );
      };
      if (compare([noisy('a'), noisy('b'), noisy('c'), noisy('d')], span(60)).links.length)
        alarms++;
    }
    // Four modules make eighteen comparisons a round. Uncorrected, most rounds would raise one.
    expect(alarms / 200).toBeLessThan(0.1);
  });
  it('never compares a module with itself', () => {
    const line = Array.from({ length: 40 }, (_, i) => i);
    const mood = series('journal', line);
    const energy = { ...series('journal', line), seriesId: 'journal.energy' };
    expect(compare([mood, energy], span(40))).toEqual({ links: [], compared: 0, waiting: 0 });
  });
});
it('writes the digest on Sunday and looks back from Monday', () => {
  expect(digestWeek('2026-12-27')).toEqual({ start: '2026-12-21', final: false });
  expect(digestWeek('2026-12-28')).toEqual({ start: '2026-12-21', final: true });
  expect(digestWeek('2027-01-02')).toEqual({ start: '2026-12-21', final: true });
});
it('measures goals by number, by milestones and against a calm pace', () => {
  const goal: Goal = {
    title: 'Read',
    body: '',
    tags: [],
    links: [],
    activity: {},
    start: '2026-01-01',
    due: '2026-12-31',
    target: 12,
    unit: 'books',
    currency: '',
    metric: null,
    progress: { value: 3, asOf: '' },
    milestones: [
      { title: 'One', done: true },
      { title: 'Two', done: false },
    ],
    state: 'Active',
  };
  expect(ratio(goal)).toBe(0.25);
  expect(ratio({ ...goal, target: 0 })).toBe(0.5);
  expect(ratio({ ...goal, target: 0, milestones: [] })).toBe(0);
  expect(pace(goal, '2026-07-02')).toBeCloseTo(0.5, 2);
  expect(pace({ ...goal, due: null }, '2026-07-02')).toBeUndefined();
  expect(remaining(goal, '2027-01-05')).toContain('Move it whenever you like');
});
it('averages what is measured and adds up what is counted', () => {
  const points = [
    { date: '2026-06-17', value: 6 },
    { date: '2026-06-18', value: 8 },
  ];
  const series = { pluginId: 'body', seriesId: 's', label: 'Sleep', unit: 'hours', points };
  expect(total({ ...series, aggregation: 'avg', correlatable: true })).toBe(7);
  expect(total({ ...series, aggregation: 'sum', correlatable: true })).toBe(14);
  expect(total({ ...series, points: [], aggregation: 'avg', correlatable: true })).toBe(0);
});
