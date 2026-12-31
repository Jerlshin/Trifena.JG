import { makeItem } from '@core/data/item';
import * as e from '@plugins/habits/engine';
import type { Check, Entry, Habit, Mark, Marks } from '@plugins/habits/habit';
import { reminders } from '@plugins/habits/reminders';
import { noted, progress } from '@plugins/habits/words';
import { buildCalendar, parseCalendar } from '@shared/calendar';
import {
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  listDaysLocalDate as list,
  getWeekStartLocalDate as monday,
} from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

const d = assertLocalDate;
/** A Thursday, the last day of a year. */
const today = d('2026-12-31');
const plain: Habit = {
  title: 'Run',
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
const habit = (more: Partial<Habit> = {}, id = 'run'): Entry => ({
  ...makeItem('A', { ...plain, ...more }),
  id,
});
const mark = (score: number | null = 1, more: Partial<Mark> = {}): Mark => ({
  ...e.clear,
  value: score ?? 0,
  recorded: score !== null,
  skip: score === null,
  score,
  timezone: 'Asia/Kolkata',
  root: 'users/A',
  ...more,
});
const kept = (h: Entry, ...on: string[]): Marks =>
  Object.fromEntries(on.map((day) => [e.key(h.id, d(day)), mark()]));
const states = (h: Entry, from: string, to: string, marks: Marks, frame: e.Frame = {}) =>
  e.history(h, list(d(from), d(to)), marks, frame).map((p) => p.state);

describe('what was noted before counts exactly as before', () => {
  /** The rule of the earlier version, for every schedule whose meaning did not change. */
  function before(habits: Entry[], dates: Day[], marks: Marks) {
    let [done, total] = [0, 0];
    for (const h of habits)
      for (const day of dates) {
        const p = h.payload;
        const wd = diff(monday(day), day);
        if (day < p.start || (p.vacationUntil && day <= p.vacationUntil)) continue;
        if (p.schedule === 'Weekdays' && wd >= 5) continue;
        if (!p.days.includes(wd)) continue;
        if (p.schedule === 'Every N days' && diff(p.start, day) % p.interval) continue;
        const m = marks[e.key(h.id, day)];
        const value = m ? m.score : 0;
        if (value === null) continue;
        done += value;
        total++;
      }
    return total ? done / total : null;
  }
  const habits = [
    habit({}, 'a'),
    habit({ days: [0, 2, 4] }, 'b'),
    habit({ schedule: 'Weekdays', days: [0, 1, 2, 3, 4] }, 'c'),
    habit({ schedule: 'Every N days', interval: 3, start: d('2026-10-05') }, 'd'),
    habit({ vacationUntil: d('2026-11-20') }, 'e'),
  ];
  const marks: Marks = {};
  let at = 7;
  for (const h of habits)
    for (const day of list(d('2026-10-01'), today)) {
      at = (at * 48271) % 2147483647;
      if (at % 5) marks[e.key(h.id, day)] = mark([null, 0, 0.33, 1, 1][at % 5] as number);
    }
  it('over any stretch, for each habit and all of them', () => {
    for (const n of [1, 7, 30, 90])
      for (const end of [today, d('2026-12-27'), d('2026-11-02')])
        for (const some of [habits, ...habits.map((h) => [h])]) {
          const was = before(some, e.days(end, n), marks);
          const now = e.consistency(some, e.days(end, n), marks);
          if (was === null) expect(now).toBeNull();
          else expect(now).toBeCloseTo(was, 10);
        }
  });
  it('reads a routine by the places its steps had, and a mark without the new fields', () => {
    const h: Habit = { ...plain, mode: 'Routine', steps: ['Wash', 'Stretch', 'Read'] };
    const old = { value: 0, steps: [0, 2], skip: false, note: '', recorded: true };
    expect(e.credit(h, old)).toBeCloseTo(2 / 3);
    expect(e.stepsDone(h, old)).toEqual(['s0', 's2']);
  });
});

describe('a habit wanted so many times', () => {
  const h = habit({ schedule: 'Weekly quota', interval: 3 });
  // Monday, Wednesday and Friday of every week in December.
  const perfect = kept(
    h,
    ...list(d('2026-11-30'), d('2027-01-03')).filter((x) => [0, 2, 4].includes(e.weekday(x))),
  );
  it('is whole on every weekday when it was kept three times each week', () => {
    for (const end of list(d('2026-12-14'), d('2026-12-20')))
      for (const n of [1, 3, 7, 10, 14]) {
        const rate = e.consistency([h], e.days(end, n), perfect);
        // One day alone may be a spare one, which asks for nothing.
        expect([end, n, rate === null || rate === 1]).toEqual([end, n, true]);
      }
  });
  it('is two thirds when it was kept twice, wherever the week is cut', () => {
    const twice = kept(h, '2026-12-14', '2026-12-16');
    expect(e.consistency([h], list(d('2026-12-14'), d('2026-12-20')), twice)).toBeCloseTo(2 / 3);
    // What is missing falls on the last free day, so an earlier stretch of the week is not blamed.
    expect(e.consistency([h], list(d('2026-12-14'), d('2026-12-19')), twice)).toBe(1);
  });
  it('says how the week stands, and leaves the other days alone once it is met', () => {
    const at = (on: string, marks: Marks) => e.standing(h, d(on), marks, { today: d(on) });
    expect(at('2026-12-16', kept(h, '2026-12-14'))).toMatchObject({
      got: 1,
      wanted: 3,
      met: false,
    });
    const three = kept(h, '2026-12-14', '2026-12-15', '2026-12-16');
    expect(at('2026-12-17', three)).toMatchObject({ got: 3, wanted: 3, met: true, unit: 'week' });
    expect(e.pointAt(h, d('2026-12-17'), three, { today: d('2026-12-17') }).state).toBe('free');
    expect(e.tally([h], d('2026-12-17'), three, { today: d('2026-12-17') })).toMatchObject({
      total: 0,
      ratio: null,
    });
  });
  it('begins the week where the person does', () => {
    const sunday = kept(h, '2026-12-13');
    const ask = (weekStart: e.WeekStart) =>
      e.standing(h, d('2026-12-16'), sunday, { today: d('2026-12-16'), weekStart })?.got;
    expect(ask('sunday')).toBe(1);
    expect(ask('monday')).toBe(0);
  });
  it('asks for less in a week with a break, and does not judge a week it cannot see', () => {
    const away = habit({
      schedule: 'Weekly quota',
      interval: 3,
      breaks: [{ from: d('2026-12-17'), to: d('2026-12-20') }],
    });
    // Three of seven days are left: 3 × 3 / 7, rounded up, is 2.
    expect(e.standing(away, d('2026-12-14'), {}, {})?.wanted).toBe(2);
    const cut = e.consistency(
      [h],
      list(d('2026-12-01'), d('2026-12-06')),
      {},
      {
        since: d('2026-12-01'),
      },
    );
    expect(cut).toBeNull();
  });
  it('counts by month too, from one number the older app rounds to a week', () => {
    const monthly = habit({ schedule: 'Weekly quota', interval: 1, perMonth: 4 });
    const marks = kept(monthly, '2026-12-01', '2026-12-02', '2026-12-30');
    expect(e.standing(monthly, today, marks, { today })).toMatchObject({
      got: 3,
      wanted: 4,
      unit: 'month',
    });
    expect(e.pointAt(monthly, today, marks, { today }).state).toBe('open');
    expect(e.consistency([monthly], list(d('2026-12-01'), today), marks)).toBeCloseTo(3 / 4);
  });
});

describe('the rule of a day', () => {
  const before: Habit = { ...plain, mode: 'Target', goal: 10, unit: 'pages' };
  it('stays for the past when the goal changes in the middle of a month', () => {
    const after = e.amended(before, { ...before, goal: 20 }, d('2026-12-15'));
    expect(after.periods).toHaveLength(2);
    expect(e.ruleAt(after, d('2026-12-14')).goal).toBe(10);
    expect(e.ruleAt(after, d('2026-12-15')).goal).toBe(20);
    expect(
      e.credit(e.asOf(after, d('2026-12-14')), { ...e.clear, recorded: true, value: 10 }),
    ).toBe(1);
    expect(
      e.credit(e.asOf(after, d('2026-12-15')), { ...e.clear, recorded: true, value: 10 }),
    ).toBe(0.5);
  });
  it('stays for the past when the schedule changes', () => {
    const h = habit(e.amended(plain, { ...plain, days: [0, 2, 4] }, d('2026-12-15')));
    // Tuesday the 8th was asked for, Thursday the 17th is not.
    expect(states(h, '2026-12-08', '2026-12-08', {})).toEqual(['open']);
    expect(states(h, '2026-12-17', '2026-12-17', {})).toEqual(['none']);
  });
  it('leaves no trace of a correction on the same day, or of a new name', () => {
    const fresh = { ...before, start: today };
    expect(e.amended(fresh, { ...fresh, goal: 12 }, today).periods).toBeUndefined();
    expect(e.amended(before, { ...before, title: 'Read' }, today).periods).toBeUndefined();
    const once = e.amended(before, { ...before, goal: 20 }, today);
    expect(e.amended(once, { ...once, goal: 15 }, today).periods?.map((p) => p.goal)).toEqual([
      10, 15,
    ]);
  });
  it('follows a change by an app that knows no periods, and leaves the older ones', () => {
    const h = e.amended(before, { ...before, goal: 20 }, d('2026-12-15'));
    const elsewhere = { ...h, goal: 30 };
    expect(e.ruleAt(elsewhere, d('2026-12-01')).goal).toBe(10);
    expect(e.ruleAt(elsewhere, today).goal).toBe(30);
  });
});

describe('breaks', () => {
  const h = habit({ breaks: [{ from: d('2026-12-09'), to: d('2026-12-11') }] });
  it('in the middle of a week count neither for nor against', () => {
    const marks = kept(h, '2026-12-07', '2026-12-08', '2026-12-12');
    expect(states(h, '2026-12-07', '2026-12-13', marks)).toEqual([
      'kept',
      'kept',
      'break',
      'break',
      'break',
      'kept',
      'open',
    ]);
    expect(e.consistency([h], list(d('2026-12-07'), d('2026-12-13')), marks)).toBeCloseTo(3 / 4);
  });
  it('without an end pause it for older apps too, and end the day before it goes on', () => {
    const { payload } = habit();
    const off = { ...payload, ...e.paused(payload, { from: d('2026-12-20') }, d('2026-12-20')) };
    expect(off).toMatchObject({ state: 'Paused', breaks: [{ from: '2026-12-20' }] });
    expect(e.counting([habit(off)])).toHaveLength(1);
    const back = { ...off, ...e.resumed(off, d('2026-12-25')) };
    expect(back).toMatchObject({
      state: 'Active',
      breaks: [{ from: '2026-12-20', to: '2026-12-24' }],
    });
    // Paused and taken up on the same day: nothing happened.
    expect(e.resumed(off, d('2026-12-20')).breaks).toEqual([]);
  });
  it('turn an old pause without dates into one, so no day of it becomes a missed one', () => {
    const old: Habit = { ...plain, state: 'Paused' };
    expect(e.resumed(old, today, d('2026-12-20')).breaks).toEqual([
      { from: '2026-12-20', to: '2026-12-30' },
    ]);
  });
  it('never cover one day twice', () => {
    const next = e.paused(h.payload, { from: d('2026-12-10'), to: d('2026-12-18') }, today);
    expect(next.breaks).toEqual([
      { from: '2026-12-09', to: '2026-12-09' },
      { from: '2026-12-10', to: '2026-12-18' },
    ]);
  });
});

describe('one tap', () => {
  const recorded = (value: number): Check => ({ ...e.clear, recorded: true, value });
  it('adds one more to a limit and never clears what went over it', () => {
    const h: Habit = { ...plain, mode: 'Limit', goal: 2, unit: 'coffees' };
    let c: Check = e.clear;
    const scores = [1, 2, 3].map(() => {
      c = e.tap(h, c);
      return e.credit(h, c);
    });
    expect(scores).toEqual([1, 1, 0]);
    expect(c.value).toBe(3);
    expect(e.toggle(h, c)).toMatchObject({ value: 3, recorded: true });
    // One back, and the day is kept again.
    expect(e.credit(h, e.more(c, -1))).toBe(1);
  });
  it('adds the step of an amount, and goes past the goal', () => {
    const h: Habit = { ...plain, mode: 'Target', goal: 500, by: 250, unit: 'ml' };
    const twice = e.tap(h, e.tap(h, e.clear));
    expect(e.credit(h, twice)).toBe(1);
    expect(e.tap(h, twice).value).toBe(750);
    expect(progress(h, twice)).toBe('500 of 500 ml');
    expect(noted({ ...h, title: 'Water' }, twice)).toBe('Water · 500 of 500 ml');
  });
  it('completes an amount without a step, and takes it back', () => {
    const h: Habit = { ...plain, mode: 'Target', goal: 8 };
    expect(e.tap(h, recorded(3)).value).toBe(8);
    expect(e.tap(h, recorded(8))).toMatchObject({ value: 0, recorded: false });
  });
  it('keeps the steps that were done when they change places or names', () => {
    const h: Habit = {
      ...plain,
      mode: 'Routine',
      steps: ['Wash', 'Stretch', 'Read'],
      stepIds: ['w', 's', 'r'],
    };
    const c = e.withSteps(h, e.clear, ['w', 'r']);
    expect(c.steps).toEqual([0, 2]);
    const turned = { ...h, steps: ['Read a page', 'Wash', 'Stretch'], stepIds: ['r', 'w', 's'] };
    expect(e.stepsDone(turned, c)).toEqual(['r', 'w']);
    expect(e.credit(turned, c)).toBeCloseTo(2 / 3);
  });
  it('adds up minutes of a timer without losing seconds', () => {
    const three = [40, 40, 40].reduce(e.timed, e.clear);
    expect(three).toMatchObject({ value: 2, secs: 120, recorded: true });
    // Ten minutes written by hand stay.
    expect(e.timed(recorded(10), 300)).toMatchObject({ value: 15, secs: 300 });
  });
});

describe('strength', () => {
  const h = habit();
  const all = kept(h, ...list(d('2026-01-01'), today));
  const run = (marks: Marks, from = '2026-01-01', to: string = today) =>
    e.strength(e.history(h, list(d(from), d(to)), marks));
  it('goes half of the way in thirteen days', () => {
    expect(run(all, '2026-01-01', '2026-01-13').at(-1)).toBeCloseTo(50, 6);
    expect(run(all, '2026-01-01', '2026-01-26').at(-1)).toBeCloseTo(75, 6);
  });
  it('loses about five points for one missed day, and nothing for a rest', () => {
    const { [e.key('run', today)]: _, ...missed } = all;
    const [last = 0, now = 0] = run(missed).slice(-2);
    expect(last - now).toBeGreaterThan(4.5);
    expect(last - now).toBeLessThan(5.5);
    const [rested = 0, still = 1] = run({ ...all, [e.key('run', today)]: mark(null) }).slice(-2);
    expect(still).toBe(rested);
  });
  it('finds the longest run across rests, and ends it on a missed day', () => {
    const marks = {
      ...kept(h, '2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-07'),
      [e.key('run', d('2026-12-03'))]: mark(null),
    };
    expect(e.longest(e.history(h, list(d('2026-12-01'), d('2026-12-07')), marks))).toBe(4);
  });
  it('tells a pattern by weekday and by the clock', () => {
    const marks = kept(h, '2026-12-07', '2026-12-14');
    const points = e.history(h, list(d('2026-12-07'), d('2026-12-20')), marks);
    expect(e.pattern(points)).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(e.usable(points)).toBe(14);
    expect(e.byClock([mark(1, { at: '07:10' }), mark(1, { at: '22:30' }), mark(1)])).toEqual([
      0, 1, 0, 0, 0, 0, 1,
    ]);
  });
});

describe('order', () => {
  const rows = ['a', 'b', 'c'].map((id, i) => ({
    ...habit({ anchor: 'Morning' }, id),
    createdAt: `2026-01-0${i + 1}T08:00:00.000Z`,
  }));
  const after = (all: Entry[], from: number, to: number) => {
    const changes = e.moved(all, from, to);
    const next = all.map((h) => {
      const found = changes.find((c) => c.row.id === h.id);
      return found ? { ...h, payload: { ...h.payload, rank: found.rank } } : h;
    });
    return { changes, next: e.arranged(next) };
  };
  it('moves one habit with one change, up, down and to both ends', () => {
    for (const [from, to, says] of [
      [0, 2, 'bca'],
      [2, 0, 'cab'],
      [0, 1, 'bac'],
      [2, 1, 'acb'],
    ] as const) {
      const { changes, next } = after(rows, from, to);
      expect(changes).toHaveLength(1);
      expect(next.map((h) => h.id).join('')).toBe(says);
    }
  });
  it('makes room when all stand on the same spot', () => {
    const same = rows.map((h) => ({ ...h, createdAt: rows[0]?.createdAt ?? '' }));
    expect(
      after(same, 0, 1)
        .next.map((h) => h.id)
        .join(''),
    ).toBe('bac');
  });
  it('puts the time of day it is first, and finds what comes next in that order', () => {
    const day = [
      habit({ anchor: 'Morning' }, 'm'),
      habit({ anchor: 'Evening' }, 'n'),
      habit({ anchor: 'Anytime' }, 'x'),
    ];
    expect(e.groups(day, 'Evening').map((g) => g.anchor)).toEqual([
      'Evening',
      'Anytime',
      'Morning',
    ]);
    expect(e.groups(day).map((g) => g.anchor)).toEqual(['Morning', 'Evening', 'Anytime']);
    expect(e.upNext(day, today, {}, { today }, 'Evening')?.id).toBe('n');
    const [, evening] = day as [Entry, Entry];
    expect(e.upNext(day, today, kept(evening, today), { today }, 'Evening')?.id).toBe('x');
  });
});

describe('a day', () => {
  it('counts what it asked for, and rests beside it', () => {
    const rows = ['a', 'b', 'c', 'r'].map((id) => habit({}, id));
    const marks = {
      ...kept(rows[0] as Entry, today),
      [e.key('b', today)]: mark(0.5),
      [e.key('r', today)]: mark(null),
    };
    const day = e.tally(rows, today, marks, { today });
    expect(day).toEqual({ kept: 1, total: 3, resting: 1, ratio: 0.5 });
  });
  it('that is not over is not held against anyone', () => {
    const h = habit();
    const two = list(d('2026-12-30'), today);
    expect(e.consistency([h], two, kept(h, '2026-12-30'), { today })).toBe(1);
    expect(e.consistency([h], two, kept(h, '2026-12-30'))).toBe(0.5);
  });
  it('is full for people together when one of them rests', () => {
    const say = (actor: string, done: number, total: number) => ({
      ...makeItem(actor, {}),
      day: today,
      actor,
      done,
      total,
    });
    const people = ['A', 'B', 'C'];
    expect(e.together([say('A', 2, 2), say('B', 0, 0), say('C', 1, 1)], people, today)).toBe(1);
    expect(e.together([say('A', 2, 2), say('B', 0, 0)], people, today)).toBe(0.5);
    expect(e.together([say('A', 0, 0), say('B', 0, 0), say('C', 0, 0)], people, today)).toBeNull();
    expect(e.personOn([say('B', 0, 0)], 'B', today)).toBe('rest');
  });
});

it('says a rule in words', () => {
  const say = (more: Partial<Habit>) => e.ruleWords({ ...plain, ...more });
  expect(say({})).toBe('Every day');
  expect(say({ days: [0, 3] })).toBe('Mon, Thu');
  expect(say({ schedule: 'Weekdays', days: [0, 1, 2, 3, 4] })).toBe('Monday to Friday');
  expect(say({ schedule: 'Weekly quota', interval: 3 })).toBe('3 times a week');
  expect(say({ schedule: 'Weekly quota', interval: 1, perMonth: 2 })).toBe('Twice a month');
  expect(say({ schedule: 'Every N days', interval: 3 })).toBe('Every 3 days');
});

it('writes one repeating entry for each habit into a calendar', () => {
  const rows = [
    habit({ days: [0, 2] }, 'a'),
    habit({ schedule: 'Every N days', interval: 3, start: d('2026-12-30') }, 'b'),
    habit({ breaks: [{ from: d('2027-01-02'), to: d('2027-01-03') }] }, 'c'),
    habit({ breaks: [{ from: today }] }, 'away'),
  ];
  const events = reminders(rows, today, '07:30', 'Europe/Berlin');
  expect(events.map((x) => [x.uid, x.day, x.repeat, x.skip])).toEqual([
    ['habit-a@trifena', '2027-01-04', { n: 1, unit: 'week', days: [0, 2] }, undefined],
    ['habit-b@trifena', '2027-01-02', { n: 3, unit: 'day' }, undefined],
    ['habit-c@trifena', today, { n: 1, unit: 'day' }, ['2027-01-02', '2027-01-03']],
  ]);
  const file = buildCalendar(events, { name: 'Habits', stamp: new Date(0) });
  expect(parseCalendar(file).events).toHaveLength(3);
});
