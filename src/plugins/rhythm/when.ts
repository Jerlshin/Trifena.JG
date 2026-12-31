import type { Reference } from '@core/links/types';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
} from '@shared/dates/localDate';
import { occurrences, type Repeat } from '@shared/repeat';

// The manifest needs this file, so it stays small. Clocks, zones and layout live in `engine.ts`.

/** How many of the next entries a dashboard asks for. */
export const glance = 6;
export type Kind = 'event' | 'countdown' | 'timeblock';
export type Answer = 'yes' | 'maybe' | 'no';
export interface RhythmEntry {
  kind: Kind;
  title: string;
  /** The start as this person's clock shows it. With `own`, the event's own clock says otherwise. */
  date: Day;
  time?: string;
  durationMins?: number;
  repeatYearly?: boolean;
  /** The last day and the clock time it ends, both on the event's own clock. */
  endDate?: Day;
  end?: string;
  /** The zone the event lives in. Without one it means the same clock time anywhere. */
  tz?: string;
  /** The start on the clock of `tz`, where that differs from `date` and `time`. */
  own?: { date: Day; time: string };
  place?: string;
  url?: string;
  who?: Record<string, Answer>;
  /** How it comes back. Its days count on the event's own clock. */
  every?: Repeat;
  /** The day of the month a monthly series aims at, where its first date is an earlier one. */
  anchor?: number;
  /** Days of the series that do not happen, or that another record replaces. */
  skip?: Day[];
  /** The series this was taken out of. */
  split?: string;
  /** The day of that series it stands for. */
  replaces?: Day;
  /** Minutes before the start, for the calendar that opens an exported file. */
  alarm?: number;
  /** The name it has in calendar files, so the same file never makes it twice. */
  uid?: string;
  /** A countdown that counts on after its day. */
  since?: boolean;
  soon?: string;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}

/** The first day, on the event's own clock. */
export const firstDay = (e: RhythmEntry): Day => e.own?.date ?? e.date;
/** Whole days between its first and its last one. */
export const daysLong = (e: RhythmEntry) =>
  e.endDate ? Math.max(0, diff(firstDay(e), e.endDate)) : 0;
export const ruleOf = (e: RhythmEntry): Repeat | undefined =>
  e.every ?? (e.repeatYearly ? { n: 1, unit: 'year' } : undefined);

/** The first days, on its own clock, of every time it happens between two days. */
export function daysOf(e: RhythmEntry, from: Day, to: Day, cap?: number): Day[] {
  const start = firstDay(e);
  const rule = ruleOf(e);
  if (!rule) return start >= from && start <= to ? [start] : [];
  return occurrences(rule, start, { from, to }, { skip: e.skip, anchor: e.anchor, cap });
}
/** The next day it happens or is still going on. Undefined once it is over for good. */
export function soon(e: RhythmEntry, today: string): Day | undefined {
  // The rule counts on the event's own clock. Someone elsewhere may be a day ahead or behind.
  const apart = diff(firstDay(e), e.date);
  const [day] = daysOf(e, add(today as Day, -daysLong(e) - apart), '9999-12-31', 1);
  return day && add(day, apart);
}
