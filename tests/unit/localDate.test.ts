import {
  addDaysLocalDate,
  assertLocalDate,
  diffDaysLocalDate,
  formatLocalDate,
  getMonthKey,
  getTodayLocalDate,
  getWeekStartLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

describe('shared/dates/localDate (Refinement 1: Timezone-Safe Local Dates)', () => {
  it('validates real calendar dates including leap years', () => {
    expect(isValidLocalDate('2024-02-29')).toBe(true);
    expect(isValidLocalDate('2026-02-29')).toBe(false);
    expect(isValidLocalDate('2026-13-01')).toBe(false);
    expect(isValidLocalDate('2026-12-29')).toBe(true);
    expect(() => assertLocalDate('2026-04-31')).toThrow(RangeError);
  });

  it('resolves local calendar dates accurately across UTC midnight boundaries', () => {
    // 2026-12-29 22:30 UTC is already 2026-12-30 in Asia/Jakarta (+7) and Asia/Kolkata (+5:30),
    // still 2026-12-29 in Europe/Berlin (+1) and America/Los_Angeles (-8).
    const instant = new Date('2026-12-29T22:30:00.000Z');
    expect(getTodayLocalDate('Asia/Jakarta', instant)).toBe('2026-12-30');
    expect(getTodayLocalDate('Asia/Kolkata', instant)).toBe('2026-12-30');
    expect(getTodayLocalDate('Europe/Berlin', instant)).toBe('2026-12-29');
    expect(getTodayLocalDate('America/Los_Angeles', instant)).toBe('2026-12-29');
  });

  it('adds and diffs calendar days cleanly across month/year and DST boundaries', () => {
    expect(addDaysLocalDate('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDaysLocalDate('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysLocalDate('2024-03-01', -1)).toBe('2024-02-29');
    expect(diffDaysLocalDate('2026-12-01', '2026-12-29')).toBe(28);
    expect(diffDaysLocalDate('2026-12-29', '2026-12-01')).toBe(-28);
  });

  it('computes month keys and monday/sunday week starts deterministically', () => {
    expect(getMonthKey('2026-12-29')).toBe('2026-12');
    // 2026-12-29 is a Tuesday
    expect(getWeekStartLocalDate('2026-12-29', 'monday')).toBe('2026-12-28');
    expect(getWeekStartLocalDate('2026-12-29', 'sunday')).toBe('2026-12-27');
    expect(formatLocalDate('2026-12-29', 'en-US')).toContain('Dec 29');
  });
});
