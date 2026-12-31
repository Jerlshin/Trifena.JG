import { type Entry, type Habit, history, key, type Marks, strength } from '@plugins/habits/engine';
import {
  changes,
  daysOfYear,
  lastDays,
  monthsFor,
  patternWords,
  pauses,
  strengthWords,
  yearWords,
} from '@plugins/habits/figures';
import { clock, elapsed } from '@plugins/habits/timer';
import { step } from '@plugins/habits/words';
import { assertLocalDate as d, listDaysLocalDate } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

const h: Habit = {
  title: 'Read',
  mode: 'Target',
  goal: 20,
  unit: 'pages',
  steps: [],
  start: d('2025-12-20'),
  anchor: 'Evening',
  area: '',
  cue: '',
  schedule: 'Daily',
  days: [0, 1, 2, 3, 4, 5, 6],
  interval: 1,
  state: 'Active',
  summary: false,
};
const entry = { id: 'read', payload: h } as Entry;
const today = d('2026-01-20');
const mark = (value: number) => ({
  root: 'users/A',
  value,
  steps: [],
  skip: false,
  note: '',
  recorded: true,
  timezone: 'Asia/Kolkata',
  score: Math.min(1, value / 20),
});

describe('days of a habit', () => {
  it('reads the last ninety days across New Year, and not before it began', () => {
    expect(lastDays(90, h.start, today)).toHaveLength(32);
    expect(monthsFor(2026, h.start, today)).toEqual(['2025-12', '2026-01']);
    expect(daysOfYear(2025, h.start, today)).toHaveLength(12);
    expect(daysOfYear(2024, h.start, today)).toEqual([]);
  });
  it('asks for no month after this one', () =>
    expect(monthsFor(2026, d('2024-01-01'), today).at(-1)).toBe('2026-01'));
});
describe('what a chart says', () => {
  const range = listDaysLocalDate(d('2026-01-05'), d('2026-01-18'));
  // Two weeks from a Monday, with every Monday and Friday kept.
  const marks: Marks = Object.fromEntries(
    range.filter((_, i) => i % 7 === 0 || i % 7 === 4).map((day) => [key('read', day), mark(20)]),
  );
  const points = history(entry, range, marks, {});
  it('names the weekdays that went best', () =>
    expect(patternWords(points)).toBe('Most often on Monday and Friday, 100% of the time.'));
  it('says when nothing stands out', () =>
    expect(patternWords(history(entry, range, {}, {}))).toBe('No weekday stands out yet.'));
  it('counts a year in days and in the unit of the habit', () => {
    expect(yearWords(h, points, 80, 2026)).toBe('Kept on 4 days in 2026, 80 pages in all.');
    expect(yearWords({ ...h, mode: 'Binary' }, points.slice(0, 1), 1, 2026)).toBe(
      'Kept on 1 day in 2026.',
    );
  });
  it('compares strength with four weeks ago', () => {
    const steady = Array.from({ length: 40 }, () => 60);
    expect(strengthWords(steady)).toBe('Strength 60, the same as four weeks ago.');
    expect(strengthWords([...steady, 72])).toBe('Strength 72, up 12 in four weeks.');
    expect(strengthWords([...steady, 55])).toBe('Strength 55, down 5 in four weeks.');
    expect(strengthWords([12])).toBe('Strength 12.');
    // Thirteen kept days take a new habit half of the way.
    const kept = Array.from({ length: 13 }, (_, i) => points[0] && { ...points[0], day: range[i] });
    expect(strength(kept as typeof points).at(-1)).toBeCloseTo(50, 5);
  });
  it('shades each break once, and marks where another goal began', () => {
    const paused = {
      ...entry,
      payload: { ...h, breaks: [{ from: d('2026-01-07'), to: d('2026-01-09') }] },
    };
    expect(pauses(history(paused, range, marks, {}))).toEqual([
      { from: 2, to: 4, label: 'On a break' },
    ]);
    const { schedule, days, interval } = h;
    const periods = [
      { from: h.start, schedule, days, interval, goal: 20 },
      { from: d('2026-01-10'), schedule, days, interval, goal: 5 },
    ];
    expect(changes({ ...h, goal: 5, periods }, range)).toEqual([
      { index: 5, label: '5 pages', kind: 'mark' },
    ]);
  });
});
describe('a timer', () => {
  it('counts from when it was started, however long the phone was locked', () => {
    expect(elapsed({ at: 1_000, before: 60_000 }, 181_000)).toBe(240_000);
    expect(elapsed({ before: 60_000 }, 999_999)).toBe(60_000);
    // A clock that was set back never takes time away.
    expect(elapsed({ at: 5_000, before: 60_000 }, 1_000)).toBe(60_000);
  });
  it('reads like a clock', () =>
    expect([5_000, 245_000, 3_845_000].map(clock)).toEqual(['0:05', '4:05', '1:04:05']));
});
it('says a portion on a button, without "1 pages"', () => {
  expect(step(h)).toBe('1');
  expect(step({ ...h, by: 10 })).toBe('10 pages');
});
