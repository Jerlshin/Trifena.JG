import { compare, daysOf } from '@plugins/analytics/engine';
import { proof, sentence } from '@plugins/analytics/words';
import { hoursOf } from '@plugins/body/NightBar';
import type { Posted } from '@plugins/money/engine';
import { balancesAt, trail } from '@plugins/money/worth';
import { addDaysLocalDate as add, type LocalDateString as Day } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

const today: Day = '2026-12-18';
const moved = (day: Day, amount: number, more: Partial<Posted> = {}) =>
  ({ day, amount, wallet: 'bank', ...more }) as Posted;

describe('the line on a wallet', () => {
  // Newest first, as the book keeps them.
  const entries = [
    moved(today, -500),
    moved('2026-12-10', -2_000, { toWallet: 'savings', toAmount: 2_000 }),
    moved('2026-12-01', 90_000),
    moved('2026-01-01', 1),
  ];
  it('ends at the balance and says on each day what the book says', () => {
    const line = trail(100_000, entries, 'bank', today);
    expect(line).toHaveLength(14);
    expect(line.at(-1)).toBe(100_000);
    for (const [i, value] of line.entries()) {
      const day = add(today, (i - 13) * 7);
      expect(value).toBe(balancesAt({ bank: 100_000 }, entries, day).bank);
    }
  });
  it('follows what arrives from another wallet, and stays level without entries', () => {
    expect(trail(2_000, entries, 'savings', today).slice(-2)).toEqual([2_000, 2_000]);
    expect(trail(2_000, entries, 'savings', today).at(-3)).toBe(0);
    expect(new Set(trail(700, [], 'pocket', today)).size).toBe(1);
  });
});

describe('the hours of a night', () => {
  it('shows evening to noon with midnight in between', () => {
    expect(hoursOf([{ bed: '23:10', up: '06:50' }])).toEqual({
      spans: [{ from: -50, to: 410 }],
      low: -360,
      high: 720,
    });
  });
  it('keeps a night after midnight on the same side as its morning', () => {
    expect(hoursOf([{ bed: '00:15', up: '06:50' }]).spans).toEqual([{ from: 15, to: 410 }]);
  });
  it('makes room for someone who sleeps by day', () => {
    const { spans, high } = hoursOf([{ bed: '08:00', up: '15:30' }]);
    expect(spans).toEqual([{ from: 480, to: 930 }]);
    expect(high).toBeGreaterThanOrEqual(930);
    const early = hoursOf([{ bed: '15:00', up: '22:00' }]);
    expect(early.spans).toEqual([{ from: -540, to: -120 }]);
    expect(early.low).toBeLessThanOrEqual(-540);
  });
});

describe('the proof beside a finding', () => {
  const start: Day = '2026-01-05';
  const days = daysOf({ startDate: start, endDate: add(start, 83) });
  const series = (pluginId: string, label: string, f: (i: number) => number, unit = '') => ({
    pluginId,
    seriesId: `${pluginId}.x`,
    label,
    unit,
    aggregation: 'avg' as const,
    correlatable: true,
    points: days.map((date, i) => ({ date, value: f(i) })),
  });
  it('begins with the average the sentence begins with, in the same words', () => {
    const walk = series('habits', 'Walk', (i) => (i % 7 === 3 ? 0 : 1));
    const sleep = series('body', 'Sleep', (i) => (i % 7 === 3 ? 6 : 8) + (i % 5) / 10, 'hours');
    const [link] = compare([walk, sleep], days).links;
    if (!link) throw new Error('This pair has a clear link');
    const [first, second] = proof(link);
    expect([first?.label, second?.label]).toEqual(['Days without walk', 'Days with walk']);
    expect(sentence(link).title).toContain(`${first?.words} instead of ${second?.words}`);
  });
});
