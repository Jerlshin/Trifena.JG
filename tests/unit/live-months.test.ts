import { monthsIn } from '@core/plugins/live';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => vi.useRealTimers());
const at = (time: string) => vi.useFakeTimers({ now: new Date(time) });

describe('the months a question about the past reads', () => {
  it('ends with the month it is now, however far a page looks ahead', () => {
    at('2026-12-15T12:00:00Z');
    expect(monthsIn({ startDate: '2026-11-28', endDate: '2027-02-10' })).toEqual([
      '2026-11',
      '2026-12',
    ]);
    expect(monthsIn({ startDate: '2027-01-01', endDate: '2027-01-31' })).toEqual([]);
  });
  it('includes the first day of a month where it has begun already', () => {
    // 1 January, 01:00 in Kiritimati, while London is still in December.
    at('2026-12-31T11:00:00Z');
    expect(monthsIn({ startDate: '2026-12-31', endDate: '2027-01-01' })).toEqual([
      '2026-12',
      '2027-01',
    ]);
  });
  it('still refuses more than five years', () => {
    at('2026-12-15T12:00:00Z');
    expect(() => monthsIn({ startDate: '2020-01-01', endDate: '2026-01-01' })).toThrow(RangeError);
  });
});
