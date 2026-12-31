import type { Reference } from '@core/links/types';
import type { LocalDateString as Day } from '@shared/dates/localDate';

/** What the manifest needs on every save. Everything else about trips is in `engine.ts`. */

export const phases = ['Planning', 'Active', 'Memory'] as const;
export type Phase = (typeof phases)[number];
/** The kinds every app knows. */
export const oldKinds = ['Flight', 'Stay', 'Transit', 'Activity'] as const;
export type OldKind = (typeof oldKinds)[number];

export interface Stop {
  id: string;
  place: string;
  from: Day;
  to: Day;
  /** The clock there. Without one it is the clock at home. */
  tz?: string;
}
export interface Booking {
  /** Missing in lists from before entries had one. `named` fills it in. */
  id?: string;
  kind: OldKind;
  /** A finer kind. `kind` then holds the nearest one an older app knows. */
  sort?: 'Car' | 'Restaurant';
  title: string;
  code: string;
  /** The day it begins, on the calendar of the place where it begins. */
  date: string;
  at?: string;
  endDate?: string;
  endAt?: string;
  tz?: string;
  /** The clock where it ends, for a journey into another time zone. */
  endTz?: string;
  address?: string;
  url?: string;
  minor?: number;
  currency?: string;
  /** The price is settled, so it is not planned any more. */
  paid?: true;
  seat?: string;
  note?: string;
  /** Said by a person. Without it the clock decides. */
  used?: boolean;
}
export interface Plan {
  id: string;
  /** An idea has no day yet. */
  day?: Day;
  at?: string;
  title: string;
  place?: string;
  url?: string;
  done?: true;
}
export interface Thing {
  id?: string;
  label: string;
  packed: boolean;
  n?: number;
  group?: string;
  /** Who brings it. Nobody means it belongs to everyone. */
  who?: string;
  /** Bought there, so it never has to fit into the bag. */
  there?: true;
}
export interface Paper {
  id: string;
  label: string;
  until?: Day;
  where?: string;
}
/** One line about one day by one person. */
export interface Line {
  id: string;
  day: Day;
  by: string;
  text: string;
}
export interface Trip {
  title: string;
  destination: string;
  startDate: Day;
  endDate: Day;
  currency: string;
  /** As the dates had it at the last save, for older apps. With `phaseSet` somebody chose it. */
  phase: Phase;
  phaseSet?: true;
  /** The tag that ties spending to this trip. */
  envelopeTag: string;
  /** Tags it had before, where earlier expenses still carry them. */
  formerTags?: string[];
  stops?: Stop[];
  bookings: Booking[];
  plans?: Plan[];
  packing: Thing[];
  papers?: Paper[];
  budget?: number;
  /** The currency of the budget, when it is not the one of the place. */
  budgetCurrency?: string;
  lines?: Line[];
  /** What this person would pack differently. */
  after?: string;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  soon?: string;
}

/** Up to the start the first day, then the last one. Afterwards a trip asks for nothing. */
export function soon(t: Trip, today: string): string | undefined {
  if (t.phaseSet && t.phase === 'Memory') return undefined;
  if (today <= t.startDate) return t.startDate;
  // Someone may stay longer than planned and say so.
  return today <= t.endDate || t.phaseSet ? t.endDate : undefined;
}
