import type { Item } from '@core/data/item';
import type { Reference } from '@core/links/types';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import type { Repeat as Rule } from '@shared/repeat';

export type { Rule };
export const stages = ['Inbox', 'Doing', 'Done'] as const;
export type Stage = (typeof stages)[number];
/** What the first version of the app could repeat. Still written, for devices that run it. */
export type Repeat = 'Never' | 'Daily' | 'Weekly' | 'Monthly';

export interface Subtask {
  /** Missing on steps from before two people could change different ones at the same time. */
  id?: string;
  title: string;
  done: boolean;
}
export interface Task {
  title: string;
  notes?: string;
  estimateMins?: number;
  areaId?: string;
  tags: string[];
  due: Day | null;
  /** 'HH:MM' on the day it is due. */
  at?: string;
  /** Hidden until this day. */
  from?: Day;
  project?: string;
  section?: string;
  priority: string;
  stage: Stage;
  repeat: Repeat;
  /** The full rule. `repeat` holds the nearest thing an older app understands. */
  every?: Rule;
  /** The day a monthly task started on, so the 31st returns after a short month. */
  anchor?: number;
  /** One occurrence put on another day. The rhythm goes on from `from`. */
  moved?: { from: Day; to: Day };
  /** Whom or what it waits for. */
  waiting?: string;
  assignee: string;
  links: Reference[];
  subtasks: Subtask[];
  /** How often it was finished, by day. */
  activity: Record<string, number>;
  /** The last day it was finished, and by whom in a circle. */
  doneOn?: Day;
  doneBy?: string;
  /** Minutes of focus, by day. */
  spent?: Record<string, number>;
  rank: number;
  soon?: string;
}
export type Row = Item<Task>;

// ---- Repeating ----

export const old: Record<Repeat, Rule | undefined> = {
  Never: undefined,
  Daily: { n: 1, unit: 'day' },
  Weekly: { n: 1, unit: 'week' },
  Monthly: { n: 1, unit: 'month' },
};
/** The old value that comes closest. It never lets a task disappear for longer than the rule does. */
export function nearest(rule: Rule | undefined): Repeat {
  if (!rule) return 'Never';
  const { n, unit, days = [] } = rule;
  if (unit === 'day') return n < 4 ? 'Daily' : n < 18 ? 'Weekly' : 'Monthly';
  if (unit === 'week') return days.length > 3 ? 'Daily' : n < 3 ? 'Weekly' : 'Monthly';
  return 'Monthly';
}
/**
 * How a task repeats. `every` wins, unless `repeat` was changed without it: that was an older app,
 * and the person meant what they chose there.
 */
export function ruleOf({ every, repeat }: Pick<Task, 'every' | 'repeat'>): Rule | undefined {
  if (every && nearest(every) === repeat) return every;
  return old[repeat];
}
/** Whether the day of the month has to be remembered, because February is short. */
export const anchored = (rule: Rule | undefined) =>
  !!rule && !rule.after && !rule.last && !rule.nth && /month|year/.test(rule.unit);
/** The fields that store a rule for a task due on `due`. */
export function repeating(
  rule: Rule | undefined,
  due: Day,
  anchor = Number(due.slice(8)),
): Pick<Task, 'every' | 'repeat' | 'anchor' | 'moved'> {
  const simple = rule && JSON.stringify(rule) === JSON.stringify(old[nearest(rule)]);
  return {
    repeat: nearest(rule),
    every: simple ? undefined : rule,
    anchor: anchored(rule) ? anchor : undefined,
    moved: undefined,
  };
}
/** The day of the rhythm this occurrence stands for, also when it was moved by hand. */
export const baseOf = ({ due, moved }: Pick<Task, 'due' | 'moved'>) =>
  moved && moved.to === due ? moved.from : due;
