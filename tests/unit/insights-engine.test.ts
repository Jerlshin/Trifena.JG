import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { NormalizedTimeSeries as Series } from '@core/plugins/types';
import { meant } from '@plugins/analytics/asked';
import { match } from '@plugins/analytics/capture';
import {
  answer,
  areaDays,
  byWeekday,
  came,
  compare,
  correlation,
  daysOf,
  digestText,
  digestWeek,
  type Figure,
  figuresOf,
  intended,
  periodOf,
  quantile,
  renewable,
  rolled,
  type Snapshot,
  shift,
  total,
  unassigned,
  usualOf,
} from '@plugins/analytics/engine';
import { chosen, inPieces, signature } from '@plugins/analytics/find';
import { change, say, sentence } from '@plugins/analytics/words';
import { addDaysLocalDate as add } from '@shared/dates/localDate';
import { describe, expect, it, vi } from 'vitest';

let state = 7;
const random = () => {
  state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
  return state / 4_294_967_296;
};
const start = '2026-01-05'; // A Monday.
const days = (n: number) => daysOf({ startDate: start, endDate: add(start, n - 1) });
const series = (
  pluginId: string,
  values: (number | null)[],
  more: Partial<Series> = {},
): Series => ({
  pluginId,
  seriesId: `${pluginId}.x`,
  label: pluginId,
  unit: '',
  aggregation: 'avg',
  correlatable: true,
  points: values.flatMap((value, i) => (value === null ? [] : [{ date: add(start, i), value }])),
  ...more,
});
const fill = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));

describe('findings', () => {
  it('finds a planted link on the same day, among noise', () => {
    const walk = fill(84, () => Math.round(random() * 60));
    const all = [
      series('body', walk),
      series(
        'journal',
        walk.map((v) => v / 20 + random()),
      ),
      ...['tasks', 'notes', 'money'].map((id) => series(id, fill(84, random))),
    ];
    const { links, compared } = compare(all, days(84));
    expect(compared).toBe(30);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ lag: 0, days: 84 });
  });
  it('finds a planted link that shows a day later, and names the earlier day first', () => {
    const tea = fill(84, () => Math.round(random() * 4));
    const sleep = fill(84, (i) => 8 - (tea[i - 1] ?? 2) * 0.4 + random() * 0.3);
    const [link] = compare([series('journal', sleep), series('body', tea)], days(84)).links;
    expect(link).toMatchObject({ lag: 1, a: { pluginId: 'body' }, days: 83 });
    expect(link?.r).toBeLessThan(0);
  });
  it('is silent about pure noise in at least 95 of 100 runs', () => {
    let quiet = 0;
    for (let run = 0; run < 100; run++) {
      const all = fill(8, (i) => i).map((i) => series(`room${i}`, fill(84, random)));
      if (!compare(all, days(84)).links.length) quiet++;
    }
    expect(quiet).toBeGreaterThanOrEqual(95);
  });
  it('asks for a clearer link the more is compared', () => {
    // The same two lines, with a link of about 0.34. Alone they pass, among many others they do not.
    const a = fill(84, random);
    const noise = fill(84, random);
    const off = (c: number) =>
      Math.abs(
        (correlation(
          a,
          a.map((v, i) => v * c + (noise[i] ?? 0)),
        ) ?? 0) - 0.34,
      );
    const share = fill(100, (i) => i / 100).sort((p, q) => off(p) - off(q))[0] ?? 0;
    const two = [
      series('a', a),
      series(
        'b',
        a.map((v, i) => v * share + (noise[i] ?? 0)),
      ),
    ];
    expect(answer(two[0] as Series, two[1] as Series, days(84)).state).toBe('seen');
    const crowd = fill(14, (i) => i).map((i) => series(`room${i}`, fill(84, random)));
    const found = compare([...two, ...crowd], days(84));
    expect(found.compared).toBe(360);
    expect(found.links.some((l) => l.a.pluginId === 'a' || l.b.pluginId === 'a')).toBe(false);
    // The bound behind it, by the usual formula: 192 comparisons ask for 3.65 deviations, 3 for 2.39.
    expect(quantile(1 - 0.05 / 384)).toBeCloseTo(3.65, 2);
    expect(quantile(1 - 0.05 / 6)).toBeCloseTo(2.394, 3);
  });
  it('compares a habit kept nearly every day by the days it was not kept', () => {
    const missed = new Set([3, 17, 26, 40, 55, 61, 70, 78]);
    const kept = fill(84, (i) => (missed.has(i) ? 0 : 1));
    const mood = fill(84, (i) => (missed.has(i) ? 1 : 4) + random() * 0.2);
    const habit = series('habits', kept, { aggregation: 'sum', label: 'Walk' });
    const [link] = compare([habit, series('journal', mood, { label: 'Mood' })], days(84)).links;
    expect(link).toMatchObject({ split: 'below', lag: 0 });
    expect(link && sentence(link).title).toMatch(
      /^On days without walk, mood averaged 1.* instead of 4/,
    );
    // Four such days are too few to say anything.
    const few = fill(84, (i) => (i % 21 === 3 ? 0 : 1));
    expect(compare([series('habits', few), series('journal', mood)], days(84)).compared).toBe(0);
  });
  it('never takes a missing day for a nought', () => {
    const some = fill(84, (i) => (i % 2 ? 1 : 0)).map((v, i) => (v ? 7 + (i % 5) / 10 : null));
    const a = answer(series('body', some), series('journal', fill(84, random)), days(84));
    expect(a.days).toBe(42);
  });
  it('gives a question one of three answers', () => {
    const ten = fill(10, (i) => i);
    expect(answer(series('a', ten), series('b', ten), days(10))).toEqual({
      state: 'waiting',
      days: 10,
    });
    const one = series('a', fill(84, random));
    expect(answer(one, series('b', fill(84, random)), days(84)).state).toBe('unseen');
    const same = series(
      'a',
      one.points.map((p) => p.value),
      { seriesId: 'a.other' },
    );
    // Two measures of one room may be asked about, though they are never compared unasked.
    expect(answer(one, same, days(84)).state).toBe('seen');
    expect(compare([one, same], days(84)).compared).toBe(0);
  });
  it('compares two measures of a room by itself, and more once they are chosen', () => {
    const body = ['sleep', 'moved', 'water'].map((id) => series('body', [1], { seriesId: id }));
    expect(chosen(body, {}).map((s) => s.seriesId)).toEqual(['sleep', 'moved']);
    expect(chosen(body, { water: true, sleep: false }).map((s) => s.seriesId)).toEqual([
      'moved',
      'water',
    ]);
  });
  it('knows an unchanged week again, and works in small pieces', async () => {
    const a = series('a', [1, 2]);
    expect(signature([a], days(2))).toBe(signature([series('a', [1, 2])], days(2)));
    expect(signature([a], days(2))).not.toBe(signature([series('a', [1, 3])], days(2)));
    function* slow(): Generator<void, string> {
      for (let i = 0; i < 4; i++) {
        const until = performance.now() + 3;
        while (performance.now() < until);
        yield;
      }
      return 'done';
    }
    const said = await new Promise((resolve) => inPieces(slow(), resolve, 4));
    expect(said).toBe('done');
    const never = vi.fn();
    inPieces(slow(), never)();
    await new Promise((resolve) => setTimeout(resolve, 160));
    expect(never).not.toHaveBeenCalled();
  });
});

describe('numbers checked by hand', () => {
  it('usual range: the middle half of 1 to 28 is 7.75 to 21.25', () => {
    const range = usualOf(
      series(
        'a',
        fill(28, (i) => i + 1),
      ),
      days(28),
    );
    expect(range).toEqual({ low: 7.75, mid: 14.5, high: 21.25, n: 28 });
    expect(
      usualOf(
        series(
          'a',
          fill(27, (i) => i),
        ),
        days(27),
      ),
    ).toBeNull();
  });
  it('a week lies outside only with five of its days on one side', () => {
    const range = { low: 6, mid: 7, high: 8, n: 60 };
    expect(shift(series('a', [9, 9, 9, 9, 9, 7, 7]), days(7), range)).toBe('above');
    expect(shift(series('a', [9, 9, 9, 9, 5, 5, 5]), days(7), range)).toBeNull();
    expect(shift(series('a', [5, 5, 5, 5, 5, null, null]), days(7), range)).toBe('below');
  });
  it('weekdays: medians and quartiles of eight Mondays', () => {
    // Mondays hold 10 to 17, every other day holds 1.
    const values = fill(56, (i) => (i % 7 === 0 ? 10 + i / 7 : 1));
    const { rows, ready, stands } = byWeekday(series('a', values), days(56), 'monday');
    expect(rows[0]).toEqual({ weekday: 1, n: 8, low: 11.75, mid: 13.5, high: 15.25 });
    expect([ready, stands?.top.weekday]).toEqual([true, 1]);
    expect(byWeekday(series('a', values), days(55), 'monday').ready).toBe(false);
    expect(byWeekday(series('a', values), days(56), 'sunday').rows[0]?.weekday).toBe(0);
    expect(
      byWeekday(
        series(
          'a',
          fill(56, () => 3),
        ),
        days(56),
      ).stands,
    ).toBeNull();
  });
  it('weeks to a month: sums add up, averages are weighed by their days', () => {
    const f = (value: number, d: number, more: Partial<Figure> = {}): Figure => ({
      id: 'x',
      value,
      unit: 'h',
      days: d,
      ...more,
    });
    expect(rolled([[f(7, 7, { avg: true })], [f(8, 1, { avg: true })]])[0]?.value).toBe(7.125);
    expect(rolled([[f(3, 2)], [f(4, 5)]])[0]).toMatchObject({ value: 7, days: 7 });
    // Without a rate, euros and rupees are two figures.
    expect(
      rolled([[f(100, 1, { currency: 'EUR' })], [f(100, 1, { currency: 'INR' })]]),
    ).toHaveLength(2);
  });
  it('tells the figure of the room where its line counts halves too', () => {
    const line = series('habits', [1, 0.5, 1, 0.5], { aggregation: 'sum' });
    const kpi = { id: 'habits.x', pluginId: 'habits', label: '', value: 2, formattedValue: '2' };
    expect([came(line, [kpi]), came(line, [])]).toEqual([2, 3]);
    expect(figuresOf([line], [kpi])[0]?.value).toBe(2);
    // An average is worked out from the days themselves.
    expect(came({ ...line, aggregation: 'avg' }, [kpi])).toBe(0.75);
  });
  it('totals: sums, averages and levels', () => {
    expect(total(series('a', [2, 4, 9], { aggregation: 'sum' }))).toBe(15);
    expect(total(series('a', [2, 4, 9]))).toBe(5);
    expect(total(series('a', [2, 4, 9], { aggregation: 'last' }))).toBe(9);
  });
});

describe('life areas', () => {
  const areas = [{ id: 'health' }, { id: 'faith' }];
  it('counts 30 days of sleep, movement and water as 30 days', () => {
    const touches = days(30).flatMap((day) =>
      fill(3, () => 0).map(() => ({ day, area: 'health' })),
    );
    expect(areaDays(touches, areas, days(30))).toEqual(new Map([['health', 30]]));
  });
  it('moves the days of a deleted area to "Not assigned"', () => {
    const touches = [
      { day: start, area: 'garden' },
      { day: start, area: unassigned },
      { day: start, area: 'faith' },
      { day: '2025-01-01', area: 'faith' },
    ];
    expect(areaDays(touches, areas, days(7))).toEqual(
      new Map([
        [unassigned, 1],
        ['faith', 1],
      ]),
    );
  });
  it('reads an intention as days in a week', () => {
    expect([1, 3, 5].map(intended)).toEqual([1, 4, 7]);
  });
});

describe('weeks', () => {
  const week: Snapshot = {
    kind: 'digest',
    title: 'Week of 21 Dec',
    day: '2026-12-21',
    asOf: '',
    final: true,
    numbers: [],
    lines: [{ pluginId: 'body', name: 'Body', headline: 'Sleep: 7 h', highlights: [] }],
  };
  it('follows the first day of the week the person chose', () => {
    expect(digestWeek('2026-12-26', 'sunday')).toEqual({ start: '2026-12-20', final: false });
    expect(digestWeek('2026-12-27', 'sunday')).toEqual({ start: '2026-12-20', final: true });
  });
  it('may be written again until the next one, or when it lacks something', () => {
    const full = { ...week, figures: [], missing: [] };
    expect(renewable(full, '2026-12-21')).toBe(true);
    expect(renewable(full, '2026-12-28')).toBe(false);
    expect(renewable({ ...full, missing: ['tasks'] }, '2026-12-28')).toBe(true);
    // One from before v3 has no figures.
    expect(renewable(week, '2026-12-28')).toBe(true);
  });
  it('begins the text with the line of one’s own', () => {
    expect(digestText({ ...week, line: 'We moved.' })).toBe(
      'Week of 21 Dec\n\nWe moved.\n\nBody: Sleep: 7 h\n\n2026-12-21 to 2026-12-27',
    );
  });
  it('belongs to the month that holds its fourth day', () => {
    expect(periodOf('2026-12-28', 'month')).toBe('2026-12');
    expect(periodOf('2026-12-28', 'year')).toBe('2026');
    expect(periodOf('2026-12-29', 'year')).toBe('2027');
  });
  it('reads records of earlier versions and refuses a broken one', () => {
    const shape = createDefaultPluginRegistry().getById('analytics')?.payloadSchema;
    expect(shape?.safeParse(week)).toMatchObject({ success: true, data: week });
    expect(shape?.safeParse({ ...week, kind: 'numbers' }).success).toBe(true);
    expect(shape?.safeParse({ kind: 'question', title: 'A question', a: 'x' }).success).toBe(false);
  });
});

describe('words', () => {
  it('says hours, amounts and decimals the way people read them', () => {
    expect(say({ unit: 'hours' }, 7.5)).toBe('7 h 30');
    expect(say({ unit: 'mins' }, 95)).toBe('1 h 35');
    expect(say({ unit: '', currency: 'EUR' }, 1250)).toMatch(/12[.,]50/);
    expect(say({ unit: '', currency: 'JPY' }, 1250)).toMatch(/1.?250/);
    expect(say({ unit: 'kg', scale: 2 }, 7145)).toMatch(/^71[.,]45 kg$/);
    expect(say({ unit: 'passages' }, 1)).toBe('1 passage');
    expect(change({ unit: 'pages' }, 30, 20)).toBe('10 pages more than before');
  });
  it('understands a comparison in the capture line and nothing else', () => {
    const read = (line: string) => match(line, {} as never)?.parsedPayload;
    expect(read('insights sleep and mood')).toEqual({ a: 'sleep', b: 'mood' });
    expect(read('Insights habits kept vs energy')).toEqual({ a: 'habits kept', b: 'energy' });
    for (const other of ['sleep and mood', 'insights', 'insightful talk and tea', 'insights sleep'])
      expect(match(other, {} as never)).toBeNull();
    const all = [series('a', [], { label: 'Time asleep' }), series('b', [], { label: 'Sleep' })];
    expect([
      meant('sleep', all)?.pluginId,
      meant('time', all)?.pluginId,
      meant('tea', all),
    ]).toEqual(['b', 'a', undefined]);
  });
});
