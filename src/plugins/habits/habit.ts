import type { Item } from '@core/data/item';
import type { Reference } from '@core/links/types';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';

export const modes = ['Binary', 'Target', 'Limit', 'Routine'] as const;
export const anchors = ['Morning', 'Afternoon', 'Evening', 'Anytime'] as const;
export const schedules = ['Daily', 'Weekdays', 'Weekly quota', 'Every N days'] as const;

/** When a habit is wanted and how much of it. */
export interface Rule {
  schedule: (typeof schedules)[number];
  days: number[];
  interval: number;
  goal: number;
  /** Minimum Viable Habit goal used when Energy-Adaptive Low-Battery Mode is active. */
  minGoal?: number;
  /**
   * So many times a month. `schedule` stays `Weekly quota`, with the nearest number for a week, so
   * an app from before this field shows the habit instead of refusing it.
   */
  perMonth?: number;
}
/** The rule a habit was lived under from a day on. */
export interface Period extends Rule {
  from: Day;
}
/** Days that count neither for nor against. Without `to` it lasts until someone ends it. */
export interface Break {
  from: Day;
  to?: Day;
  reason?: string;
}
export interface Habit extends Rule {
  title: string;
  mode: (typeof modes)[number];
  unit: string;
  steps: string[];
  /** Parallel to `steps`. A tick belongs to one of these, so steps can move and change their name. */
  stepIds?: string[];
  start: Day;
  anchor: string;
  area: string;
  areaId?: string;
  cue: string;
  state: 'Active' | 'Paused' | 'Archived';
  summary: boolean;
  /** Optional pause/vacation end date (rest days without consistency penalty). */
  vacationUntil?: Day;
  /** Where it stands within its time of day. */
  rank?: number;
  /** What one tap adds. */
  by?: number;
  /** Oldest first. The last one says the same as the fields of the habit itself. */
  periods?: Period[];
  breaks?: Break[];
  links?: Reference[];
}
export type Entry = Item<Habit>;

export interface Check {
  value: number;
  steps: number[];
  skip: boolean;
  note: string;
  recorded: boolean;
  /** Ids of the steps that were done. `steps` holds their places, for apps that know only those. */
  done?: string[];
  /** Seconds a timer measured. They are part of `value`, in whole minutes. */
  secs?: number;
  /** Counted against the low-battery minimum. */
  low?: true;
}
export const clear: Check = { value: 0, steps: [], skip: false, note: '', recorded: false };
export interface Mark extends Check {
  root?: string;
  score: number | null;
  timezone: string;
  /** The time on the clock when it was noted, for the day it happened on. */
  at?: string;
}
export type Marks = Record<string, Mark>;
export interface Month extends BaseDocument {
  marks: Marks;
}
export interface Summary extends BaseDocument {
  actor: string;
  day: Day;
  done: number;
  total: number;
}
