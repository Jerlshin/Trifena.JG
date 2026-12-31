import type { Item } from '@core/data/item';
import { readLog } from '@core/data/logs';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import { type LocalDateString as Day, getWeekStartLocalDate } from '@shared/dates/localDate';
import {
  type Entry,
  earlierDay,
  endOf,
  entriesOf,
  type Goal,
  isCounted,
  isKept,
  type KeptWeek,
  type Point,
  type Step,
  stampedOn,
  sumIn,
  tally,
  type Week,
} from './engine';

// Shared by the page, The River and the weekly digest, so all three say the same number.

export type Row = Item<Goal>;
export interface Reading {
  value: number;
  asOf: string;
  /**
   * `live` and `counted` are true now. The others are the last number that was kept: its module is
   * off or no longer offers it (`gone`), has not fully arrived (`later`), or belongs to someone else
   * (`theirs`).
   */
  how: 'live' | 'counted' | 'gone' | 'later' | 'theirs';
}
export const isNow = ({ how }: Reading) => how === 'live' || how === 'counted';
export const isOwn = (c: SpaceContext) => c.spaceType === 'circle' || c.spaceId === c.viewerUid;

/** The days whose number a goal shows: all of them so far, or this week. */
export function daysCounted(goal: Goal, today: Day, weekStart: 'monday' | 'sunday' = 'monday') {
  const to = endOf(goal, today);
  const week = getWeekStartLocalDate(to, weekStart);
  return { from: isKept(goal) && week > goal.start ? week : goal.start, to };
}
const range = ({ from, to }: { from: Day; to: Day }): DateRange => ({
  startDate: from,
  endDate: to,
});

/** The number kept on a goal is of a week that is over, so it says nothing about this one. */
export function isPast(c: SpaceContext, goal: Goal, today: Day) {
  const on = stampedOn(goal, c.timezone);
  return isKept(goal) && !!on && on < daysCounted(goal, today, c.weekStart).from;
}
/**
 * Where a goal stands as far as this module knows alone, or undefined when another one has to be
 * asked. `entries` is its own history. Without it a goal kept by hand shows the last saved number.
 */
export function known(
  c: SpaceContext,
  goal: Goal,
  today: Day,
  entries?: readonly Entry[],
): Reading | undefined {
  const { value, asOf } = goal.progress;
  if (goal.state === 'Reached' && goal.finish)
    return { value: goal.finish.value, asOf: goal.finish.day, how: 'counted' };
  if (!isCounted(goal))
    return { value: goal.milestones.filter((m) => m.done).length, asOf, how: 'counted' };
  // What an earlier version called reached has no last number, and today's is a different one.
  if (goal.state === 'Reached') return { value, asOf, how: 'counted' };
  if (!isOwn(c)) return { value, asOf, how: 'theirs' };
  if (goal.metric) return undefined;
  // The history is still on its way. The number kept on the goal is as good, but a week ends.
  if (!entries) return { value: isPast(c, goal, today) ? 0 : value, asOf, how: 'later' };
  const now = isKept(goal)
    ? sumIn(goal, entries, daysCounted(goal, today, c.weekStart))
    : tally(goal, entries, c.timezone);
  return { value: now, asOf, how: 'counted' };
}
export async function stand(
  c: SpaceContext,
  goal: Goal,
  today: Day,
  entries?: readonly Entry[],
): Promise<Reading> {
  const here = known(c, goal, today, entries);
  if (here) return here;
  const { value, asOf } = goal.progress;
  try {
    const measure = goal.metric && (await c.measure?.(goal.metric.plugin, goal.metric.id));
    if (!measure) return { value, asOf, how: 'gone' };
    const reading = await measure.read(range(daysCounted(goal, today, c.weekStart)));
    if (reading) return { value: Math.round(reading.value), asOf: reading.asOf, how: 'live' };
  } catch {
    // Its records are still arriving, or there is no connection. The last number stays.
  }
  return { value, asOf, how: 'later' };
}

/** What a linked measure can tell about earlier days. Empty when it is gone or cannot. */
export async function readDays(c: SpaceContext, goal: Goal, days: readonly Day[]) {
  if (!goal.metric || !isOwn(c)) return [];
  const measure = await c.measure?.(goal.metric.plugin, goal.metric.id);
  if (!measure) return [];
  const points: Point[] = [];
  // One after the other: they rest on the same documents, which the first one brings.
  for (const day of days) {
    const reading = await measure.read(range({ from: goal.start, to: day }));
    if (reading) points.push({ day, value: Math.round(reading.value) });
  }
  return points;
}
export async function readWeeks(
  c: SpaceContext,
  goal: Goal,
  weeks: readonly Week[],
  today: Day,
): Promise<KeptWeek[]> {
  const measure =
    goal.metric && isOwn(c) ? await c.measure?.(goal.metric.plugin, goal.metric.id) : null;
  const all: KeptWeek[] = [];
  for (const week of weeks) {
    const to = earlierDay(week.to, today);
    const reading = await measure?.read(range({ from: week.from, to }));
    all.push({ ...week, value: reading ? Math.round(reading.value) : null });
  }
  return all;
}

/** The history of all these goals, or nothing where it belongs to someone else. */
export async function historyOf(c: SpaceContext, goals: readonly Row[], today: Day) {
  const start = goals.map((g) => g.payload.start).sort()[0] ?? today;
  const marks = await readLog<Step>(c, 'goals', range({ from: start, to: today }));
  return (row: Row) => entriesOf(marks, row.id, row.payload);
}
/** Where all of them stand, in the order given. */
export async function standings(c: SpaceContext, goals: readonly Row[], today: Day) {
  const byHand = goals.filter(
    ({ payload: g }) => !g.metric && isCounted(g) && !(g.state === 'Reached' && g.finish),
  );
  // A dashboard shows the number kept on the goal. Its history would cost a read a year.
  const history =
    byHand.length && isOwn(c) && !c.thrifty
      ? await historyOf(c, byHand, today).catch(() => undefined)
      : undefined;
  return Promise.all(goals.map((g) => stand(c, g.payload, today, history?.(g))));
}
