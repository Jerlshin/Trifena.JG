import type { LocalDateString } from '@shared/dates/localDate';
import {
  firstOf,
  describe as inWords,
  lateNext,
  nextOf,
  occurrences,
  type Repeat,
  weekdayOf,
} from '@shared/repeat';
import { describe, expect, it } from 'vitest';

/** The next dates after a start, by asking for one at a time. */
function walk(rule: Repeat, start: LocalDateString, times: number, anchor?: number) {
  const days: string[] = [];
  let day: LocalDateString | null = start;
  for (let i = 0; i < times && day; i++) {
    day = nextOf(rule, day, { start, anchor });
    if (day) days.push(day);
  }
  return days;
}

describe('the next date', () => {
  it.each<[string, Repeat, LocalDateString, string[]]>([
    ['daily', { n: 1, unit: 'day' }, '2026-12-31', ['2027-01-01', '2027-01-02']],
    ['every 90 days', { n: 90, unit: 'day' }, '2027-01-01', ['2027-04-01', '2027-06-30']],
    ['weekly', { n: 1, unit: 'week' }, '2026-12-30', ['2027-01-06', '2027-01-13']],
    [
      'Monday and Thursday',
      { n: 1, unit: 'week', days: [3, 0] },
      '2026-12-30',
      ['2026-12-31', '2027-01-04', '2027-01-07'],
    ],
    [
      'every 2 weeks on Monday and Thursday',
      { n: 2, unit: 'week', days: [0, 3] },
      '2026-12-31',
      ['2027-01-11', '2027-01-14', '2027-01-25'],
    ],
    [
      'monthly on the 31st',
      { n: 1, unit: 'month' },
      '2027-01-31',
      ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31'],
    ],
    [
      'monthly on the 31st through a leap year',
      { n: 1, unit: 'month' },
      '2027-12-31',
      ['2028-01-31', '2028-02-29', '2028-03-31'],
    ],
    [
      'the last day',
      { n: 1, unit: 'month', last: true },
      '2027-02-28',
      ['2027-03-31', '2027-04-30'],
    ],
    [
      'the second Tuesday',
      { n: 1, unit: 'month', nth: { week: 2, day: 1 } },
      '2027-01-12',
      ['2027-02-09', '2027-03-09', '2027-04-13'],
    ],
    [
      'the last Friday',
      { n: 1, unit: 'month', nth: { week: -1, day: 4 } },
      '2027-01-29',
      ['2027-02-26', '2027-03-26', '2027-04-30'],
    ],
    [
      'the fifth Friday, which most months lack',
      { n: 1, unit: 'month', nth: { week: 5, day: 4 } },
      '2027-01-29',
      ['2027-04-30', '2027-07-30'],
    ],
    [
      'the 15th of March and September',
      { n: 1, unit: 'month', months: [9, 3] },
      '2027-03-15',
      ['2027-09-15', '2028-03-15'],
    ],
    [
      '29 February',
      { n: 1, unit: 'year' },
      '2024-02-29',
      ['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'],
    ],
    [
      'Thanksgiving',
      { n: 1, unit: 'year', months: [11], nth: { week: 4, day: 3 } },
      '2026-11-26',
      ['2027-11-25', '2028-11-23'],
    ],
  ])('%s', (_, rule, start, days) => expect(walk(rule, start, days.length)).toEqual(days));

  it('remembers the 31st from an anchor alone', () => {
    const rule: Repeat = { n: 1, unit: 'month' };
    expect(nextOf(rule, '2027-02-28', { anchor: 31 })).toBe('2027-03-31');
    expect(nextOf(rule, '2027-02-28')).toBe('2027-03-28');
    // Moved from 31 December to 1 January by hand: January keeps its own 31st.
    expect(nextOf(rule, '2027-01-01', { anchor: 31 })).toBe('2027-01-31');
  });

  it('ends', () => {
    expect(walk({ n: 1, unit: 'day', until: '2027-01-02' }, '2026-12-31', 9)).toHaveLength(2);
    expect(walk({ n: 1, unit: 'day', count: 3 }, '2026-12-31', 9)).toHaveLength(2);
    // Impossible rules end too instead of searching for ever.
    expect(nextOf({ n: 12, unit: 'month', months: [2] }, '2027-01-01')).toBeNull();
    expect(nextOf({ n: 1, unit: 'day' }, '9999-12-31')).toBeNull();
  });

  it('counts from the day it was finished', () => {
    expect(nextOf({ n: 10, unit: 'day', after: true }, '2026-12-30')).toBe('2027-01-09');
    expect(nextOf({ n: 1, unit: 'month', after: true }, '2027-01-31')).toBe('2027-02-28');
    expect(lateNext({ n: 10, unit: 'day', after: true }, '2026-11-01', '2026-12-30')).toBe(
      '2027-01-09',
    );
  });

  it('finds the first day of a rule that was just typed', () => {
    expect(firstOf({ n: 1, unit: 'week', days: [2] }, '2026-12-30')).toBe('2026-12-30');
    expect(firstOf({ n: 1, unit: 'week', days: [0] }, '2026-12-30')).toBe('2027-01-04');
    expect(firstOf({ n: 1, unit: 'month' }, '2026-12-30', 5)).toBe('2027-01-05');
    expect(weekdayOf('2026-12-30')).toBe(2);
  });
});

describe('late', () => {
  it.each<[string, Repeat, LocalDateString, string, number?]>([
    ['daily, ten days late, moves once', { n: 1, unit: 'day' }, '2026-12-20', '2026-12-31'],
    ['daily, on time', { n: 1, unit: 'day' }, '2026-12-30', '2026-12-31'],
    ['daily, ticked early', { n: 1, unit: 'day' }, '2027-01-02', '2027-01-03'],
    ['every 3 days keeps its rhythm', { n: 3, unit: 'day' }, '2026-12-20', '2027-01-01'],
    ['a Monday stays a Monday', { n: 1, unit: 'week' }, '2026-12-14', '2027-01-04'],
    ['every 2 weeks keeps its weeks', { n: 2, unit: 'week' }, '2026-12-07', '2027-01-04'],
    ['the other 2 weeks', { n: 2, unit: 'week' }, '2026-12-14', '2027-01-11'],
    ['the 31st, from November', { n: 1, unit: 'month' }, '2026-11-30', '2026-12-31', 31],
  ])('%s', (_, rule, due, next, anchor) =>
    expect(lateNext(rule, due, '2026-12-30', anchor)).toBe(next),
  );
});

describe('occurrences', () => {
  const january = { from: '2027-01-01', to: '2027-01-31' } as const;

  it('lists a range far from the start without walking there', () => {
    const days = occurrences({ n: 2, unit: 'week', days: [0, 3] }, '1990-01-01', january);
    // 1990-01-01 was a Monday, and 2026-12-28 lies an even number of weeks after it.
    expect(days).toEqual(['2027-01-11', '2027-01-14', '2027-01-25', '2027-01-28']);
  });

  it('leaves out skipped days, which still count', () => {
    expect(
      occurrences({ n: 1, unit: 'day', count: 4 }, '2027-01-01', january, { skip: ['2027-01-02'] }),
    ).toEqual(['2027-01-01', '2027-01-03', '2027-01-04']);
  });

  it('counts from the first day even when the range begins later', () => {
    expect(occurrences({ n: 1, unit: 'week', count: 5 }, '2026-12-11', january)).toEqual([
      '2027-01-01',
      '2027-01-08',
    ]);
  });

  it('always holds the start, and nothing before it', () => {
    expect(occurrences({ n: 1, unit: 'week', days: [0] }, '2027-01-20', january)).toEqual([
      '2027-01-20',
      '2027-01-25',
    ]);
    expect(occurrences({ n: 5, unit: 'day', after: true }, '2027-01-20', january)).toEqual([
      '2027-01-20',
    ]);
  });

  it('stops at a limit', () => {
    const long = { from: '2027-01-01', to: '2047-01-01' } as const;
    expect(occurrences({ n: 1, unit: 'day' }, '2027-01-01', long)).toHaveLength(750);
    expect(occurrences({ n: 1, unit: 'day' }, '2027-01-01', long, { cap: 5 })).toHaveLength(5);
  });

  it('agrees with asking for one date at a time', () => {
    const rules: Repeat[] = [
      { n: 3, unit: 'day' },
      { n: 2, unit: 'week', days: [1, 6] },
      { n: 5, unit: 'month' },
      { n: 1, unit: 'month', nth: { week: -1, day: 0 } },
      { n: 1, unit: 'year', months: [2, 7], last: true },
    ];
    for (const rule of rules) {
      const to = '2032-12-31' as const;
      const all = occurrences(rule, '2027-01-31', { from: '2027-01-31', to });
      expect(['2027-01-31', ...walk(rule, '2027-01-31', all.length - 1)]).toEqual(all);
      const late = occurrences(rule, '2027-01-31', { from: '2030-06-01', to });
      expect(late).toEqual(all.filter((day) => day >= '2030-06-01'));
    }
  });
});

describe('in words', () => {
  it.each<[Repeat, string]>([
    [{ n: 1, unit: 'day' }, 'Every day'],
    [{ n: 90, unit: 'day' }, 'Every 90 days'],
    [{ n: 1, unit: 'week' }, 'Every week'],
    [{ n: 1, unit: 'week', days: [0] }, 'Every Monday'],
    [{ n: 1, unit: 'week', days: [0, 1, 2, 3, 4] }, 'Every weekday'],
    [{ n: 2, unit: 'week', days: [3, 0] }, 'Every 2 weeks on Monday and Thursday'],
    [{ n: 1, unit: 'month' }, 'Every month'],
    [{ n: 1, unit: 'month', last: true }, 'Every month on the last day'],
    [{ n: 1, unit: 'month', nth: { week: 2, day: 1 } }, 'Every month on the second Tuesday'],
    [{ n: 1, unit: 'month', months: [3, 9] }, 'Every month in March and September'],
    [
      { n: 1, unit: 'year', months: [11], nth: { week: 4, day: 3 } },
      'Every year on the fourth Thursday of November',
    ],
    [{ n: 10, unit: 'day', after: true }, '10 days after it is done'],
    [{ n: 1, unit: 'week', after: true }, '1 week after it is done'],
    [{ n: 1, unit: 'day', until: '2027-05-12' }, 'Every day, until 12 May 2027'],
    [{ n: 1, unit: 'day', count: 5 }, 'Every day, 5 times'],
  ])('%j', (rule, words) => expect(inWords(rule)).toBe(words));

  it('names the day of the month when it is known', () => {
    expect(inWords({ n: 1, unit: 'month' }, 'en-GB', 31)).toBe('Every month on the 31st');
    expect(inWords({ n: 3, unit: 'month' }, 'en-GB', 12)).toBe('Every 3 months on the 12th');
    // The sentence is English, so its names are too.
    expect(inWords({ n: 1, unit: 'week', days: [0] }, 'de-DE')).toBe('Every Monday');
  });
});
