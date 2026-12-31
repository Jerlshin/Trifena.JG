import type { Reference } from '@core/links/types';
import type { LocalDateString as Day } from '@shared/dates/localDate';

// The manifest needs this file, so it stays small. Everything that counts lives in `engine.ts`.

/** How many of the nearest goals a dashboard asks for. */
export const glance = 6;
/** Reach a number, come down to one, or keep something up every week. */
export type Direction = 'up' | 'down' | 'keep';
export type Horizon = 'Quarter' | 'Year' | 'Life';
export type State = 'Active' | 'Resting' | 'Reached';
export type Scale = 0 | 1 | 2;

export interface Milestone {
  id?: string;
  title: string;
  done: boolean;
  due?: Day;
  doneOn?: Day;
}
export interface Metric {
  plugin: string;
  id: string;
  label: string;
}
export interface Progress {
  value: number;
  asOf: string;
  /** What the total was before the first entry in the log. Missing until this version kept it. */
  base?: number;
}
export interface Finish {
  day: Day;
  value: number;
  /** One line about what helped. */
  line?: string;
}
export interface Goal {
  title: string;
  /** Why it matters, in Markdown. */
  body: string;
  horizon?: Horizon;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  start: Day;
  due: Day | null;
  /**
   * A whole number, or minor units when a currency is set. 0 follows the milestones alone. Earlier
   * versions can only count upward in whole numbers, so every other goal keeps its number in `aim`.
   */
  target: number;
  unit: string;
  currency: string;
  metric: Metric | null;
  /** Kept on the goal, so people without access to the source still see how far it is. */
  progress: Progress;
  milestones: Milestone[];
  state: State;
  direction?: Direction;
  /** Where it began. */
  from?: number;
  /** How many of the last digits of every number here are decimals. */
  scale?: Scale;
  aim?: number;
  /** The currency of a number that is kept by hand. */
  money?: string;
  /** What one press adds. */
  step?: number;
  /** For `keep`: how much belongs into every week. */
  perWeek?: number;
  review?: 'Monthly' | 'Quarterly' | 'None';
  nextReview?: Day;
  /** The last review. Whoever asks about later days needs no history. */
  reviewedOn?: Day;
  finish?: Finish;
  restedOn?: Day;
  /** Seconds. What was noted before this moment counted something else. */
  epoch?: number;
  soon?: string;
}

/** The next day it wants to be seen: an open milestone, a review, or its own date. */
export function soon(goal: Goal): Day | undefined {
  if (goal.state !== 'Active') return undefined;
  const days = [
    ...goal.milestones.flatMap((m) => (!m.done && m.due ? [m.due] : [])),
    ...(goal.nextReview && goal.review !== 'None' ? [goal.nextReview] : []),
    ...(goal.due ? [goal.due] : []),
  ];
  return days.sort()[0];
}
export const finished = (before: Goal | undefined, after: Goal) =>
  !!before && before.state !== 'Reached' && after.state === 'Reached';
/** A milestone that was open before and is done now. One added as done was never on the way. */
export function happened(before: Goal | undefined, after: Goal): string[] {
  const was = (m: Milestone) =>
    before?.milestones.find((b) => (m.id && b.id ? b.id === m.id : b.title === m.title));
  return after.milestones.some((m) => m.done && was(m)?.done === false) ? ['goal.milestone'] : [];
}
