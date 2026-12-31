import type { Mark } from '@core/data/logs';
import {
  aimed,
  amount,
  baseFor,
  besidePace,
  between,
  byMonth,
  byPerson,
  daysAlong,
  daysTaken,
  drawn,
  type Entry,
  endOf,
  entriesOf,
  evenly,
  finished,
  forecast,
  forecastWords,
  type Goal,
  grouped,
  happened,
  horizonFor,
  inScale,
  isReached,
  lastSeven,
  levels,
  measuredIn,
  named,
  pathOf,
  percent,
  progressAfter,
  progressOnward,
  ratio,
  readNumber,
  remembers,
  rescaled,
  reviewed,
  runwayOf,
  type Step,
  seemsDown,
  settled,
  signed,
  soon,
  standing,
  sumIn,
  tally,
  toText,
  turnedDown,
  unknownUntil,
  weeksKept,
  weeksOf,
  weeksWords,
} from '@plugins/goals/engine';
import { goals } from '@plugins/goals/manifest';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  assertLocalDate as day,
} from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

const zone = 'Europe/Berlin';
const goal = (more: Partial<Goal> = {}): Goal => ({
  title: 'Read 24 books',
  body: '',
  tags: [],
  links: [],
  activity: {},
  start: day('2026-01-01'),
  due: day('2026-12-31'),
  target: 24,
  unit: 'books',
  currency: '',
  metric: null,
  progress: { value: 0, asOf: '', base: 0 },
  milestones: [],
  state: 'Active',
  ...more,
});
/** 80 kg down to 72, in tenths. */
const weight = goal({
  title: 'Weigh 72 kg',
  target: 0,
  aim: 720,
  from: 800,
  scale: 1,
  unit: 'kg',
  direction: 'down',
  progress: { value: 800, asOf: '', base: 800 },
});
let written = 0;
const entry = (on: string, more: Partial<Step>, by = 'me'): Entry => {
  written += 1;
  return { kind: 'add', t: written, by, key: `goal_${on}_${by}_${written}`, day: day(on), ...more };
};

describe('numbers', () => {
  it('reads decimals and groups exactly, and nothing that is not a number', () => {
    expect(readNumber('72,5')).toEqual({ value: 725, scale: 1 });
    expect(readNumber('72.50')).toEqual({ value: 725, scale: 1 });
    expect(readNumber('1,250')).toEqual({ value: 1250, scale: 0 });
    expect(readNumber('1 250.75')).toEqual({ value: 125075, scale: 2 });
    expect(readNumber('−3')).toEqual({ value: -3, scale: 0 });
    expect(readNumber('0,05')).toEqual({ value: 5, scale: 2 });
    for (const text of ['', 'ten', '1.234.5', '3.141', '12 books', '99999999999999'])
      expect(readNumber(text)).toBeNull();
    expect(readNumber('50', 'EUR')).toEqual({ value: 5000, scale: 0 });
    expect(readNumber('-12.50', 'EUR')).toEqual({ value: -1250, scale: 0 });
    expect(readNumber('50', 'JPY')).toEqual({ value: 50, scale: 0 });
    expect(readNumber('1.234', 'EUR')).toEqual({ value: 123400, scale: 0 });
    expect(readNumber('12.345', '')).toBeNull();
  });
  it('writes a stored number as someone would type it', () => {
    expect(toText(725, '', 1)).toBe('72.5');
    expect(toText(-5, '', 2)).toBe('-0.05');
    expect(toText(720, '', 1)).toBe('72');
    expect(toText(5000, 'EUR', 0)).toBe('50.00');
  });
  it('keeps every number when a goal takes on decimals', () => {
    const wider = rescaled(
      goal({ from: 2, step: 1, progress: { value: 11, asOf: 'x', base: 2 } }),
      1,
    );
    // An older version must not read 240 books, so its own field stays empty.
    expect(wider).toMatchObject({ target: 0, aim: 240, from: 20, step: 10, scale: 1 });
    expect(wider.progress).toEqual({ value: 110, asOf: 'x', base: 20 });
    expect(standing(wider, wider.progress.value)).toBe('11 of 24 books');
    const half = measuredIn(goal(), { value: 5, scale: 1 }, 'add');
    expect(half.mark).toEqual({ add: 5, s: 1 });
    expect(half.goal.aim).toBe(240);
    // Marks from before keep their meaning.
    expect(
      tally(half.goal, [entry('2026-02-01', { add: 3 }), entry('2026-02-02', half.mark)]),
    ).toBe(35);
    expect(inScale({ scale: 0 }, { value: 5, scale: 1 })).toBeNull();
    expect(inScale({ scale: 2 }, { value: 5, scale: 1 })).toBe(50);
  });
  it('names amounts in their own unit', () => {
    expect(amount(weight, 714)).toBe('71.4 kg');
    expect(signed(weight, -6)).toBe('−0.6 kg');
    expect(amount(goal({ money: 'EUR', aim: 500000, target: 0 }), 20000)).toBe('€200.00');
  });
});

describe('three directions', () => {
  it('counts up from where it began', () => {
    const g = goal({ from: 4 });
    // 14 of 24, begun at 4: ten of twenty steps.
    expect(ratio(g, 14)).toBe(0.5);
    expect(isReached(g, 23, g.start)).toBe(false);
    expect(isReached(g, 24, g.start)).toBe(true);
    expect(standing(g, 14)).toBe('14 of 24 books');
  });
  it('comes down from 80 to 72 kg and is not there on the first day', () => {
    expect(ratio(weight, 800)).toBe(0);
    expect(isReached(weight, 800, weight.start)).toBe(false);
    // 80 − 76.4 = 3.6 of 8 kg.
    expect(ratio(weight, 764)).toBe(0.45);
    expect(ratio(weight, 812)).toBe(0);
    expect(isReached(weight, 720, weight.start)).toBe(true);
    expect(standing(weight, 764)).toBe('76.4 kg, from 80 down to 72 kg');
  });
  it('keeps something up week by week, and is over only with its time', () => {
    const run = goal({
      title: 'Run',
      target: 0,
      unit: 'runs',
      direction: 'keep',
      perWeek: 3,
      start: day('2026-04-01'),
      due: day('2026-06-30'),
    });
    expect(standing(run, 2)).toBe('2 of 3 runs this week');
    expect(isReached(run, 3, day('2026-05-01'))).toBe(false);
    expect(isReached(run, 0, day('2026-07-01'))).toBe(true);
    expect(pathOf(run, [])).toEqual([]);
  });
  it('follows milestones alone when it has no number', () => {
    const g = goal({
      target: 0,
      milestones: [
        { title: 'a', done: true },
        { title: 'b', done: false },
      ],
    });
    expect(ratio(g)).toBe(0.5);
    expect(standing(g, 0)).toBe('1 of 2 milestones');
    expect(isReached({ ...g, milestones: [] }, 0, g.start)).toBe(false);
  });
  it('never says 100% before it is there', () => {
    expect(percent(goal({ target: 1000 }), 999)).toBe(99);
    expect(percent(goal({ target: 100 }), 29)).toBe(29);
    expect(percent(goal(), 30)).toBe(100);
  });
});

describe('the even pace', () => {
  const half = goal({ start: day('2026-01-01'), due: day('2026-01-21'), target: 20 });
  it('says how far apart in the unit of the goal', () => {
    expect(evenly(half, day('2026-01-11'))).toBe(10);
    expect(besidePace(half, 12, day('2026-01-11'))).toBe('2 ahead of an even pace');
    expect(besidePace(half, 7, day('2026-01-11'))).toBe('3 to go to an even pace');
    expect(besidePace(half, 10, day('2026-01-11'))).toBe('at an even pace');
    expect(besidePace({ ...half, due: null }, 7, day('2026-01-11'))).toBeUndefined();
  });
  it('gives an even pace in money no cents of its own', () => {
    const saved = { ...half, money: 'EUR', aim: 100_00, target: 0, due: day('2026-01-31') };
    // 33.33 by then.
    expect(besidePace(saved, 40_00, day('2026-01-11'))).toBe('€7.00 ahead of an even pace');
    expect(besidePace(saved, 40_50, day('2026-01-11'))).toBe('€7.50 ahead of an even pace');
  });
  it('turns round for a goal that comes down', () => {
    const g = { ...weight, start: day('2026-01-01'), due: day('2026-01-21') };
    expect(besidePace(g, 754, day('2026-01-11'))).toBe('0.6 ahead of an even pace');
    expect(besidePace(g, 770, day('2026-01-11'))).toBe('1 to go to an even pace');
  });
});

describe('the history', () => {
  it('finds what belongs to one goal and nothing of its neighbours', () => {
    const marks: Record<string, Mark<Step>> = {
      'abc_2026-03-02_me_x': { kind: 'add', add: 1, t: 5, by: 'me' },
      'abc_2026-03-01_me_y': { kind: 'add', add: 2, t: 9, by: 'me' },
      'abcd_2026-03-01_me_y': { kind: 'add', add: 9, t: 1, by: 'me' },
      abc_nonsense_me_y: { kind: 'add', add: 9, t: 1, by: 'me' },
    };
    expect(entriesOf(marks, 'abc', goal()).map((e) => e.add)).toEqual([2, 1]);
    // What was counted in another unit is left out, and what was thought about it stays.
    marks['abc_2026-03-03_me_z'] = { kind: 'review', said: 'kept', t: 3, by: 'me' };
    expect(entriesOf(marks, 'abc', goal({ epoch: 7 })).map((e) => e.kind)).toEqual([
      'add',
      'review',
    ]);
  });
  it('adds up what two people noted without a connection', () => {
    const g = goal({ progress: { value: 10, asOf: '2026-02-01T10:00:00Z', base: 10 } });
    const [mine, theirs] = [
      entry('2026-03-01', { add: 3 }),
      entry('2026-03-01', { add: 2 }, 'you'),
    ];
    expect(tally(g, [mine, theirs])).toBe(15);
    expect(tally(g, [theirs, mine])).toBe(15);
    // Whoever's copy of the goal arrives last, the total rests on the log.
    const options = { today: day('2026-03-01'), weekStart: 'monday' as const };
    const last = { ...g, progress: progressAfter(g, [], [theirs], options) };
    expect(last.progress).toMatchObject({ value: 12, base: 10 });
    expect(tally(last, [mine, theirs])).toBe(15);
    expect(byPerson(levels(g, [mine, theirs]), ['you', 'me'])).toEqual([
      { uid: 'you', value: 2, days: 1 },
      { uid: 'me', value: 3, days: 1 },
    ]);
  });
  it('takes a new total as where it stands, and earlier additions with it', () => {
    const list = [
      entry('2026-02-01', { add: 4 }),
      entry('2026-02-10', { kind: 'reading', at: 9 }),
      entry('2026-02-12', { add: 1 }),
      entry('2026-02-13', { kind: 'review' }),
    ];
    expect(levels(goal(), list).map((l) => [l.moved, l.value])).toEqual([
      [4, 4],
      [5, 9],
      [1, 10],
    ]);
  });
  it('believes the total an older version wrote, up to the moment it was written', () => {
    const before = entry('2026-03-01', { add: 5, t: Date.parse('2026-03-01T08:00:00Z') / 1000 });
    const after = entry('2026-03-02', { add: 2, t: Date.parse('2026-03-02T08:00:00Z') / 1000 });
    const old = goal({ progress: { value: 11, asOf: '2026-03-01T20:00:00Z' } });
    expect(tally(old, [], zone)).toBe(11);
    expect(tally(old, [before], zone)).toBe(11);
    expect(tally(old, [before, after], zone)).toBe(13);
    // From here on the log ends where the goal stands.
    const base = baseFor(old, [before, after], 13);
    const moved = { ...old, progress: { ...old.progress, base } };
    expect(tally(moved, [before, after], zone)).toBe(13);
  });
  it('fills in once what an older version left out', () => {
    const old = goal({
      progress: { value: 11, asOf: '2026-03-01T20:00:00Z' },
      milestones: [
        { title: 'a', done: false },
        { id: 'm1', title: 'b', done: true },
      ],
    });
    const found = settled(old, [], zone);
    expect(found).toMatchObject({ opens: true, patch: { progress: { value: 11, base: 11 } } });
    expect(found?.patch.milestones?.map((m) => m.id)).toEqual(['m2', 'm1']);
    expect(settled({ ...old, ...found?.patch }, [], zone)).toBeUndefined();
    expect(settled(goal(), [], zone)).toBeUndefined();
    // Both devices give the same names, so nothing collides.
    expect(named(old.milestones)).toEqual(named(old.milestones));
  });
  it('sums months and leaves out what was there before', () => {
    const all = levels(goal({ progress: { value: 5, asOf: 'x', base: 5 } }), [
      entry('2026-01-05', { kind: 'reading', at: 5, first: true }),
      entry('2026-02-01', { add: 4 }),
      entry('2026-02-20', { add: -1 }),
      entry('2026-04-01', { add: 2 }),
    ]);
    expect(byMonth(all)).toEqual([
      { month: '2026-02', value: 3 },
      { month: '2026-04', value: 2 },
    ]);
  });
});

describe('the path', () => {
  const today = day('2026-06-30');
  it('goes back in whole weeks from today, with both ends', () => {
    const days = daysAlong(day('2026-01-01'), day('2026-12-31'), today);
    expect(days[0]).toBe('2026-01-01');
    expect(days.at(-1)).toBe('2026-12-31');
    expect(days).toContain(today);
    expect(days).toContain('2026-06-23');
    // The start, 25 whole weeks back, today, 26 ahead and the end.
    expect(days).toHaveLength(54);
    expect(daysAlong(today, today, today)).toEqual([today]);
    expect(daysAlong(day('2026-06-20'), today, today)).toHaveLength(11);
    expect(daysAlong(day('2020-01-01'), today, today).length).toBeLessThan(60);
    expect(daysAlong(day('2026-08-01'), day('2026-08-20'), today)[0]).toBe('2026-08-01');
  });
  it('is made of what was noted, from the day the log knows', () => {
    const g = goal({ progress: { value: 11, asOf: '2026-03-01T10:00:00Z', base: 11 } });
    const list = [
      entry('2026-03-01', { kind: 'reading', at: 11, first: true }),
      entry('2026-03-05', { add: 1 }),
      entry('2026-03-05', { add: 1 }),
    ];
    expect(pathOf(g, list)).toEqual([
      { day: '2026-01-01', value: 0 },
      { day: '2026-03-01', value: 11 },
      { day: '2026-03-05', value: 13 },
    ]);
  });
  it('rests on saved days where a measure only knows today', () => {
    const linked = goal({ metric: { plugin: 'money', id: 'wallet:a', label: 'Savings balance' } });
    const list = [
      entry('2026-02-01', { kind: 'reading', at: 100 }),
      entry('2026-02-08', { kind: 'reading', at: 180 }),
    ];
    const flat = [
      { day: day('2026-01-01'), value: 200 },
      { day: day('2026-02-01'), value: 200 },
    ];
    expect(remembers(flat)).toBe(false);
    expect(pathOf(linked, list, { now: { day: day('2026-02-10'), value: 200 } })).toEqual([
      { day: '2026-02-01', value: 100 },
      { day: '2026-02-08', value: 180 },
      { day: '2026-02-10', value: 200 },
    ]);
    const read = [
      { day: day('2026-01-01'), value: 1 },
      { day: day('2026-02-01'), value: 9 },
    ];
    expect(remembers(read)).toBe(true);
    expect(pathOf(linked, list, { read })).toEqual(read);
  });
  it('says what the last seven days changed, or nothing', () => {
    const points = [
      { day: day('2026-06-01'), value: 5 },
      { day: day('2026-06-28'), value: 9 },
    ];
    expect(lastSeven(points, today)).toBe(4);
    expect(lastSeven(points.slice(1), today)).toBeUndefined();
  });
});

describe('the forecast', () => {
  const today = day('2026-03-01');
  /** Every seven days, ending today. */
  const weekly = (...values: number[]) =>
    values.map((value, i) => ({ day: add(today, -7 * (values.length - 1 - i)), value }));
  it('stays silent with fewer than six points or three weeks', () => {
    expect(forecast(goal(), weekly(0, 1, 2, 3, 4), today)).toEqual({ none: 'few' });
    const close = [0, 1, 2, 3, 4, 5].map((value, i) => ({ day: add(today, i - 5), value }));
    expect(forecast(goal(), close, today)).toEqual({ none: 'few' });
  });
  it('gives two dates from the middle half of the last eight weeks', () => {
    // Steps of 1, 1, 2, 2, 3, 3, 4, 4: the quarters lie at 1.75, 2.5 and 3.25.
    const points = weekly(0, 1, 2, 4, 6, 9, 12, 16, 20);
    const found = forecast(goal({ target: 40 }), points, today);
    if ('none' in found) throw Error('Expected two dates');
    expect(found.pace).toMatchObject({ low: 1.75, mid: 2.5, high: 3.25 });
    // Twenty to go: 20 / 3.25 weeks are 43.08 days, 20 / 2.5 are 56, and 20 / 1.75 are 80.
    expect([found.from, found.mid, found.to]).toEqual(['2026-04-14', '2026-04-26', '2026-05-20']);
    expect(forecastWords(found, today, 'en-GB')).toBe(
      'At the pace of the last eight weeks, between 14 April and 20 May.',
    );
    const drawn = runwayOf(goal({ target: 40 }), found, 20, today);
    expect(drawn[0]).toEqual({ day: today, value: 20, low: 20, high: 20 });
    expect(drawn.at(-1)).toMatchObject({ value: 40, low: 40, high: 40 });
  });
  it('works downward as well', () => {
    const points = weekly(800, 794, 790, 784, 780, 776, 770, 766, 760);
    const found = forecast(weight, points, today);
    if ('none' in found) throw Error('Expected two dates');
    // Steps of 6, 4, 6, 4, 4, 6, 4, 6 tenths. Forty tenths to go: 46.7 to 70 days.
    expect([found.from, found.to]).toEqual(['2026-04-17', '2026-05-10']);
    expect(runwayOf(weight, found, 760, today).at(-1)?.value).toBe(720);
  });
  it('names one date when slow weeks leave the other open, and none when nothing moves', () => {
    const some = forecast(goal(), weekly(0, 0, 0, 0, 2, 4, 4, 6, 8), today);
    expect('none' in some ? some : some.to).toBeUndefined();
    expect(forecastWords(some, today)).toMatch(
      /^At the pace of the last eight weeks, .* at the earliest\.$/,
    );
    expect(forecast(goal(), weekly(3, 3, 3, 3, 3, 3, 3), today)).toEqual({ none: 'still' });
    expect(forecast(goal({ target: 100_000 }), weekly(0, 1, 2, 3, 4, 5, 6), today)).toEqual({
      none: 'far',
    });
    for (const none of ['few', 'still', 'far'] as const)
      expect(forecastWords({ none }, today)).not.toMatch(/behind|late|fail/i);
  });
  it('says two dates the way they are spoken', () => {
    const at = (a: string, b: string, language = 'en-US') =>
      between(day(a), day(b), today, language);
    expect(at('2026-03-03', '2026-03-24', 'en-GB')).toBe('between 3 and 24 March');
    expect(at('2026-03-03', '2026-03-24')).toBe('between March 3 and 24');
    expect(at('2026-03-03', '2026-03-03')).toBe('around March 3');
    expect(at('2026-12-20', '2027-01-04')).toBe('between December 20, 2026 and January 4, 2027');
  });
});

describe('weeks of something kept up', () => {
  // The first of April 2026 is a Wednesday, and the 30th of June a Tuesday.
  const run = goal({
    direction: 'keep',
    perWeek: 3,
    target: 0,
    unit: 'runs',
    start: day('2026-04-01'),
    due: day('2026-06-30'),
  });
  it('counts whole weeks, and cut ones only when they reached it', () => {
    const weeks = weeksOf(run, day('2026-04-23'), 'monday');
    expect(weeks.map((w) => [w.from, w.to, w.whole, w.running])).toEqual([
      ['2026-04-01', '2026-04-05', false, false],
      ['2026-04-06', '2026-04-12', true, false],
      ['2026-04-13', '2026-04-19', true, false],
      ['2026-04-20', '2026-04-26', false, true],
    ]);
    const filled = weeks.map((w, i) => ({ ...w, value: [2, 3, 1, 2][i] ?? 0 }));
    expect(weeksKept(run, filled)).toEqual({ inside: 1, of: 2 });
    expect(weeksWords(run, filled)).toBe('1 of 2 weeks inside. This week: 2 of 3 runs so far.');
    const early = weeks.map((w, i) => ({ ...w, value: [3, 3, 3, null][i] ?? null }));
    expect(weeksWords(run, early)).toBe('3 of 3 weeks inside.');
    expect(weeksWords(run, [])).toBe('The first week is still ahead.');
  });
  it('ends with the goal', () => {
    const last = weeksOf(run, day('2026-08-01'), 'monday').at(-1);
    expect(last).toMatchObject({
      from: '2026-06-29',
      to: '2026-06-30',
      whole: false,
      running: false,
    });
    expect(weeksOf(run, day('2026-08-01'), 'sunday')[1]?.from).toBe('2026-04-05');
  });
  it('adds what was noted by hand', () => {
    const list = [
      entry('2026-04-06', { add: 1 }),
      entry('2026-04-12', { add: 1 }),
      entry('2026-04-13', { add: 1 }),
    ];
    expect(sumIn(run, list, { from: day('2026-04-06'), to: day('2026-04-12') })).toBe(2);
  });
});

describe('what the manifest says', () => {
  const spec = goals({ id: 'goals', routes: [], dashboardWidgets: [] } as never);
  it('wants to be seen at the first open date', () => {
    const steps = [
      { title: 'a', done: true, due: day('2026-02-01') },
      { title: 'b', done: false, due: day('2026-05-01') },
    ];
    expect(soon(goal())).toBe('2026-12-31');
    expect(soon(goal({ milestones: steps }))).toBe('2026-05-01');
    expect(soon(goal({ milestones: steps, nextReview: day('2026-04-01') }))).toBe('2026-04-01');
    expect(soon(goal({ nextReview: day('2026-04-01'), review: 'None' }))).toBe('2026-12-31');
    expect(soon(goal({ state: 'Resting' }))).toBeUndefined();
    expect(soon(goal({ state: 'Reached' }))).toBeUndefined();
    expect(soon(goal({ due: null }))).toBeUndefined();
  });
  it('speaks up for a milestone and for the goal once each', () => {
    const open = goal({ milestones: [{ id: 'm1', title: 'a', done: false }] });
    const done = goal({ milestones: [{ id: 'm1', title: 'a', done: true }] });
    expect(happened(open, done)).toEqual(['goal.milestone']);
    expect(happened(done, done)).toEqual([]);
    expect(happened(done, open)).toEqual([]);
    expect(happened(undefined, done)).toEqual([]);
    expect(happened(goal(), done)).toEqual([]);
    // Before this version a milestone had no name of its own.
    expect(happened(goal({ milestones: [{ title: 'a', done: false }] }), done)).toEqual([
      'goal.milestone',
    ]);
    expect(finished(open, { ...open, state: 'Reached' })).toBe(true);
    expect(finished({ ...open, state: 'Reached' }, { ...open, state: 'Reached' })).toBe(false);
    expect(finished(undefined, { ...open, state: 'Reached' })).toBe(false);
  });
  it('reads a goal from before this version as it was', () => {
    const old = {
      title: 'Lisbon in spring',
      body: 'With *everyone*.',
      tags: [],
      links: [],
      activity: { '2026-02-01': 1 },
      start: '2026-01-01',
      due: null,
      target: 50000,
      unit: 'EUR',
      currency: 'EUR',
      metric: { plugin: 'money', id: 'wallet:a', label: 'Savings balance' },
      progress: { value: 12500, asOf: '2026-02-01T10:00:00.000Z' },
      milestones: [{ title: 'Book flights', done: false }],
      state: 'Active',
    };
    expect(spec.payloadSchema?.safeParse(old).success).toBe(true);
    expect(ratio(old as unknown as Goal)).toBe(0.25);
    expect(standing(old as unknown as Goal, 12500)).toBe('€125.00 of €500.00');
    expect(spec.payloadSchema?.safeParse({ ...old, scale: 3 }).success).toBe(false);
    expect(spec.payloadSchema?.safeParse({ ...old, target: 1.5 }).success).toBe(false);
  });
  it('asks a dashboard for the few that come first', () => {
    expect(spec.dashboardQuery?.('2026-01-01')).toEqual({
      filter: { deletedAt: null },
      size: 6,
      order: { by: 'payload.soon' },
    });
  });
});

it('suggests coming down only for a goal that began above its number', () => {
  const heavy = goal({
    target: 72,
    progress: { value: 80, asOf: 'x' },
    activity: { '2026-01-01': 1 },
  });
  expect(seemsDown(heavy, [])).toBe(true);
  expect(seemsDown({ ...heavy, activity: { '2026-04-01': 1 } }, [])).toBe(false);
  expect(seemsDown({ ...heavy, direction: 'up' }, [])).toBe(false);
  const debt = goal({ target: 0 + 5, metric: { plugin: 'money', id: 'debt', label: 'Debt' } });
  expect(seemsDown(debt, [{ day: debt.start, value: 9 }])).toBe(true);
  expect(seemsDown(debt, [{ day: debt.start, value: 2 }])).toBe(false);
});
it('looks again after a month or a quarter, or never', () => {
  const on = (review?: Goal['review']) => reviewed(goal({ review }), day('2026-01-31'));
  expect([on(), on('Monthly'), on('Quarterly'), on('None')]).toEqual([
    '2026-02-28',
    '2026-02-28',
    '2026-04-30',
    undefined,
  ]);
});
it('counts the days it took with both ends', () => {
  const finish = { day: day('2026-01-10'), value: 24 };
  expect(daysTaken(goal({ finish }))).toBe(10);
  expect(daysTaken(goal())).toBeUndefined();
});
it('sorts goals by horizon and date', () => {
  const row = (title: string, horizon?: Goal['horizon'], due?: Day) => ({
    payload: goal({ title, horizon, due: due ?? null }),
  });
  const rows = [
    row('d'),
    row('c', 'Life'),
    row('b', 'Year', day('2026-12-31')),
    row('a', 'Year', day('2026-10-01')),
  ];
  expect(
    grouped(rows).map((g) => [g.horizon, g.rows.map((r) => r.payload.title).join('')]),
  ).toEqual([
    ['Year', 'ab'],
    ['Life', 'c'],
    [undefined, 'd'],
  ]);
  const today = day('2026-05-05');
  expect(horizonFor(day('2026-06-30'), today)).toBe('Quarter');
  expect(horizonFor(day('2026-12-31'), today)).toBe('Year');
  expect(horizonFor(day('2028-01-01'), today)).toBe('Life');
  expect(horizonFor(null, today)).toBe('Life');
});

describe('what the page draws', () => {
  const today = day('2026-06-18');
  const line = (on: string, more: Partial<Step>): Entry => ({
    kind: 'add',
    t: Date.parse(`${on}T10:00:00Z`) / 1000,
    by: 'me',
    key: on,
    day: day(on),
    ...more,
  });
  it('ends where a goal was reached or set down', () => {
    expect(endOf(goal(), today)).toBe(today);
    expect(endOf(goal({ state: 'Resting', restedOn: day('2026-03-02') }), today)).toBe(
      '2026-03-02',
    );
    const finish = { day: day('2026-04-11'), value: 24 };
    expect(endOf(goal({ state: 'Reached', finish }), today)).toBe('2026-04-11');
    // Set down before it began: never earlier than its first day.
    expect(
      endOf(
        goal({ start: day('2026-05-01'), state: 'Resting', restedOn: day('2026-04-01') }),
        today,
      ),
    ).toBe('2026-05-01');
  });
  it('draws a goal without a number by its milestones', () => {
    const plain = goal({
      target: 0,
      milestones: [
        { id: 'a', title: 'A', done: true },
        { id: 'b', title: 'B', done: true, doneOn: day('2026-02-01') },
        { id: 'c', title: 'C', done: false },
      ],
    });
    const seen = drawn(plain, []);
    expect(seen.goal).toMatchObject({ target: 3, unit: 'milestones', from: 1 });
    // One was done on a day nobody kept, so the path begins at one and goes to two.
    expect(pathOf(seen.goal, seen.entries, { zone })).toEqual([
      { day: '2026-01-01', value: 1 },
      { day: '2026-02-01', value: 2 },
    ]);
    const counted = goal();
    expect(drawn(counted, []).goal).toBe(counted);
  });
  it('leaves a gap where nobody knows how a number grew', () => {
    const linked = goal({
      metric: { plugin: 'tasks', id: 'done', label: 'Tasks' },
      from: 0,
      progress: { value: 7, asOf: '2026-05-01T10:00:00Z' },
    });
    const points = pathOf(linked, [], { zone });
    expect(points.at(-1)).toEqual({ day: '2026-05-01', value: 7 });
    expect(unknownUntil(linked, [], points)).toBe('2026-05-01');
    // By hand every step is in the history, except before an opening line.
    const added = [line('2026-02-01', { add: 2 })];
    const own = goal({ progress: { value: 2, asOf: '2026-02-01T10:00:00Z', base: 0 } });
    expect(unknownUntil(own, added, pathOf(own, added, { zone }))).toBeUndefined();
    const opened = [line('2026-02-01', { kind: 'reading', at: 9, first: true })];
    const older = goal({ progress: { value: 9, asOf: '2026-02-01T10:00:00Z', base: 9 } });
    expect(unknownUntil(older, opened, pathOf(older, opened, { zone }))).toBe('2026-02-01');
  });
  it('goes on from the kept number while the history is still arriving', () => {
    const at = { today, zone, weekStart: 'monday' as const };
    const books = goal({ progress: { value: 11, asOf: '2026-06-08T10:00:00Z', base: 3 } });
    // The base stays, so that the whole history gives the same number later.
    expect(progressOnward(books, [line('2026-06-18', { add: 1 })], at)).toMatchObject({
      value: 12,
      base: 3,
    });
    const runs = (asOf: string) =>
      goal({ direction: 'keep', perWeek: 3, target: 0, progress: { value: 2, asOf, base: 0 } });
    const one = [line('2026-06-18', { add: 1 })];
    expect(progressOnward(runs('2026-06-16T10:00:00Z'), one, at).value).toBe(3);
    // The two are of last week.
    expect(progressOnward(runs('2026-06-12T10:00:00Z'), one, at).value).toBe(1);
  });
  it('keeps a number only where an earlier version reads it right', () => {
    const base = { aim: 24, scale: 0 as const, currency: '', linked: false };
    expect(aimed({ ...base, direction: 'up' })).toMatchObject({ target: 24, aim: undefined });
    expect(aimed({ ...base, direction: 'up', currency: 'EUR' })).toMatchObject({
      target: 0,
      aim: 24,
      currency: '',
      money: 'EUR',
    });
    expect(aimed({ ...base, direction: 'up', currency: 'EUR', linked: true })).toMatchObject({
      target: 24,
      currency: 'EUR',
      money: undefined,
    });
    expect(aimed({ ...base, direction: 'keep' })).toMatchObject({ target: 0, perWeek: 24 });
    expect(turnedDown(goal({ target: 72, unit: 'kg' }), 80)).toMatchObject({
      target: 0,
      aim: 72,
      from: 80,
      direction: 'down',
    });
  });
});
