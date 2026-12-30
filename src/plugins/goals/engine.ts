import type { Reference } from '@core/links/types';
import { type LocalDateString as Day, diffDaysLocalDate as diff } from '@shared/dates/localDate';

export interface Milestone {
  title: string;
  done: boolean;
}
export interface Metric {
  plugin: string;
  id: string;
  label: string;
}
export interface Goal {
  title: string;
  /** Why it matters, in Markdown. */
  body: string;
  horizon?: 'Quarter' | 'Year' | 'Life';
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  start: Day;
  due: Day | null;
  /** A whole number, or minor units when a currency is set. 0 follows the milestones alone. */
  target: number;
  unit: string;
  currency: string;
  metric: Metric | null;
  /** Kept on the goal, so people without access to the source still see how far it is. */
  progress: { value: number; asOf: string };
  milestones: Milestone[];
  state: 'Active' | 'Resting' | 'Reached';
}
export function ratio(goal: Goal, value = goal.progress.value) {
  if (goal.target > 0) return Math.max(0, value) / goal.target;
  const { milestones } = goal;
  return milestones.length ? milestones.filter((m) => m.done).length / milestones.length : 0;
}
/** Where an even pace would be today. A quiet marker, not a grade. */
export function pace(goal: Goal, today: Day) {
  if (!goal.due || goal.due <= goal.start) return undefined;
  return Math.min(1, Math.max(0, diff(goal.start, today) / diff(goal.start, goal.due)));
}
export function remaining(goal: Goal, today: Day) {
  if (!goal.due) return 'No date set';
  const days = diff(today, goal.due);
  if (days < 0) return 'Past its date. Move it whenever you like.';
  if (days === 0) return 'Ends today';
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'} left`;
  return days < 70
    ? `${Math.round(days / 7)} weeks left`
    : `${Math.round(days / 30.4)} months left`;
}
export function quarterEnd(today: Day): Day {
  const year = today.slice(0, 4);
  const month = Number(today.slice(5, 7));
  const end = ['03-31', '06-30', '09-30', '12-31'][Math.ceil(month / 3) - 1] ?? '12-31';
  return `${year}-${end}` as Day;
}
export function yearEnd(today: Day): Day {
  return `${today.slice(0, 4)}-12-31` as Day;
}
