import { makeItem } from '@core/data/items';
import {
  distance,
  exportIcs,
  inWords,
  occurrence,
  occurrencesIn,
  parseIcsEvents,
  type RhythmEntry,
} from '@plugins/rhythm/engine';
import { assertLocalDate as day } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

const entry = (more: Partial<RhythmEntry>): RhythmEntry => ({
  kind: 'event',
  title: 'Choir',
  date: day('2026-06-18'),
  body: '',
  tags: [],
  links: [],
  activity: {},
  ...more,
});
describe('yearly dates', () => {
  it('roll forward to the next time they happen, across the new year too', () => {
    const wed = entry({ date: day('2019-11-30'), repeatYearly: true });
    expect(occurrence(wed, day('2026-06-18'))).toBe('2026-11-30');
    expect(occurrence(wed, day('2026-11-30'))).toBe('2026-11-30');
    expect(occurrence(wed, day('2026-12-01'))).toBe('2027-11-30');
    expect(occurrence(entry({ date: day('2019-11-30') }), day('2026-06-18'))).toBe('2019-11-30');
  });
  it('keep a leap day on the 28th in ordinary years', () => {
    const leap = entry({ date: day('2024-02-29'), repeatYearly: true });
    expect(occurrence(leap, day('2025-01-10'))).toBe('2025-02-28');
    expect(occurrence(leap, day('2028-01-10'))).toBe('2028-02-29');
  });
  it('appear in every year of a range, never before the first', () => {
    const e = entry({ date: day('2025-03-02'), repeatYearly: true });
    expect(occurrencesIn(e, day('2024-01-01'), day('2026-12-31'))).toEqual([
      '2025-03-02',
      '2026-03-02',
    ]);
    expect(occurrencesIn(entry({}), day('2026-06-18'), day('2026-06-18'))).toHaveLength(1);
  });
  it('say how far away they are', () => {
    expect(inWords(day('2026-06-19'), day('2026-06-18'))).toBe('Tomorrow');
    expect(distance(day('2026-07-11'), day('2026-06-18'))).toEqual({
      figure: '23',
      rest: 'days to go',
    });
  });
});
describe('calendar files', () => {
  it('keep times, lengths, yearly repeats and punctuation on a round trip', () => {
    const file = exportIcs([
      makeItem(
        'me',
        entry({ title: 'Tea, cake; talk', time: '16:30', durationMins: 90, repeatYearly: true }),
      ),
    ]);
    expect(file).toContain('DTSTART:20260618T163000');
    expect(parseIcsEvents(file)).toEqual([
      {
        title: 'Tea, cake; talk',
        date: '2026-06-18',
        time: '16:30',
        durationMins: 90,
        repeatYearly: true,
        body: '',
      },
    ]);
  });
  it('read folded lines and move UTC times to the local day', () => {
    const raw =
      'BEGIN:VEVENT\r\nDTSTART:20260618T230000Z\r\nSUMMARY:Night tr\r\n ain\r\nEND:VEVENT\r\n';
    expect(parseIcsEvents(raw, 'Europe/Berlin')).toMatchObject([
      { title: 'Night train', date: '2026-06-19', time: '01:00' },
    ]);
  });
});
