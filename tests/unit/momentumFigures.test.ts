import type { LocalDateString as Day } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';
import type { Goal } from '../../src/plugins/goals/engine';
import { placeAt, shareOf, stonesOf } from '../../src/plugins/goals/Hill';
import { sweep, turnOf } from '../../src/plugins/rhythm/Dial';
import { sunAt } from '../../src/plugins/tasks/Arc';

const day = (text: string) => text as Day;
const goal = (over: Partial<Goal>) =>
  ({
    title: 'Read 24 books',
    state: 'Active',
    start: day('2026-01-01'),
    due: day('2026-12-31'),
    target: 24,
    unit: 'books',
    progress: { value: 6 },
    milestones: [],
    links: [],
    tags: [],
    activity: {},
    ...over,
  }) as unknown as Goal;
const stone = (id: string, done: boolean) => ({ id, title: id, done });

describe('the path up a hill', () => {
  it('climbs without a step back, from the foot to the top', () => {
    const size = { width: 1000, height: 152 };
    const heights = Array.from({ length: 41 }, (_, i) => placeAt(i / 40, size));
    for (const [i, here] of heights.entries()) {
      const before = heights[i - 1];
      if (!before) continue;
      expect(here.x).toBeGreaterThan(before.x);
      expect(here.y).toBeLessThanOrEqual(before.y);
    }
    expect(placeAt(7, size)).toEqual(placeAt(1, size));
    expect(placeAt(-1, size)).toEqual(placeAt(0, size));
  });
  it('leaves what is done behind and what is open ahead', () => {
    const stones = stonesOf(
      goal({ milestones: [stone('b', false), stone('a', true), stone('c', false)] }),
      0.25,
    );
    expect(stones.filter((s) => s.done).every((s) => s.share < 0.25)).toBe(true);
    expect(stones.filter((s) => !s.done).every((s) => s.share > 0.25 && s.share < 1)).toBe(true);
  });
  it('knows no place for a number that was never read, and the top once it is reached', () => {
    const today = day('2026-06-18');
    expect(shareOf(goal({}), undefined, today)).toBeUndefined();
    expect(shareOf(goal({}), 48, today)).toBe(1);
    expect(shareOf(goal({ state: 'Reached' }), 3, today)).toBe(1);
  });
});

describe('the year as a dial', () => {
  it('begins at the top and is half round in July', () => {
    expect(turnOf(day('2026-01-01'))).toBe(0);
    expect(turnOf(day('2026-07-02'))).toBeCloseTo(0.5, 1);
  });
  it('goes on over new year, and draws nothing without a way', () => {
    expect(sweep(day('2026-12-01'), day('2027-01-15'))).toMatch(/ 0 0 1 /);
    expect(sweep(day('2026-01-10'), day('2026-11-10'))).toMatch(/ 0 1 1 /);
    expect(sweep(day('2026-06-18'), day('2026-06-18'))).toBe('');
    expect(sweep(day('2026-06-18'), day('2029-06-18'))).toMatch(/ 0 1 1 /);
  });
});

it('the sun of a session rises, stands high and sets on the same line', () => {
  expect(sunAt(0).y).toBeCloseTo(sunAt(1).y);
  expect(sunAt(0.5).y).toBeLessThan(sunAt(0.2).y);
  expect(sunAt(3)).toEqual(sunAt(1));
});
