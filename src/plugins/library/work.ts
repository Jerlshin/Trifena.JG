import type { Reference } from '@core/links/types';
import { isValidLocalDate } from '@shared/dates/localDate';

/** What the manifest needs on every save. Everything else about works is in `engine.ts`. */

/** As many works as the largest widget shows. */
export const glance = 3;
export const kept = ['Book', 'Article', 'Podcast', 'Film', 'Course'] as const;
export type Kept = (typeof kept)[number];
/** Formats newer than the five every app knows. Each is also stored under the nearest of those. */
export const nearest = {
  Series: 'Film',
  Game: 'Film',
  Talk: 'Podcast',
  Paper: 'Article',
} as const satisfies Record<string, Kept>;
export type Newer = keyof typeof nearest;
export type Format = Kept | Newer;
export type Status = 'Want' | 'In Progress' | 'Finished' | 'Shelved';

export interface Quote {
  id: string;
  text: string;
  page?: number;
  /** The reader's own thought beside it. */
  remark?: string;
  day?: string;
  /** Who kept it, in a circle. */
  who?: string;
}
export interface Borrowed {
  /** A person or a library, as written down. */
  from: string;
  until?: string;
}
export interface Work {
  title: string;
  mediaType: Kept;
  kindOf?: Newer;
  creator: string;
  status: Status;
  progress: number;
  /** 0 when the length is not known. */
  total: number;
  unit: string;
  rating: number;
  mood: string;
  /** The texts of all quotes, for apps from before `quoteList`. */
  quotes: string[];
  quoteList?: Quote[];
  startedOn?: string;
  finishedOn?: string;
  /** Only the year is known. */
  finishedYear?: number;
  /** How many times it was finished, as far as the log knows them. */
  times?: number;
  /**
   * From this day on `activity` holds days of reading, and before it every edit was counted. Empty
   * when that was never so. Records from before v3 that nobody has read in since have none.
   */
  since?: string;
  /** Place on the list of what comes next, lowest first. */
  rank?: number;
  season?: number;
  episode?: number;
  /** Who recommended it. */
  by?: Reference;
  /** Why it is on the list. */
  why?: string;
  borrowed?: Borrowed;
  link?: string;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  soon?: string;
}

/** An older app may have changed the format it knows. Then that one was meant. */
export const formatOf = ({ mediaType, kindOf }: Pick<Work, 'mediaType' | 'kindOf'>): Format =>
  kindOf && nearest[kindOf] === mediaType ? kindOf : mediaType;

/** A borrowed work wants to be seen on the day it goes back. */
export function soon({ borrowed }: Work): string | undefined {
  const day = borrowed?.until;
  return day && isValidLocalDate(day) ? day : undefined;
}
/**
 * True when someone has just reached the end, for the first time or again. Writing down a reading of
 * years ago is not that, and neither is adding a work that was finished before.
 */
export function finished(before: Work | undefined, after: Work): boolean {
  if (!before || after.status !== 'Finished') return false;
  if (before.status !== 'Finished') return true;
  return (
    (after.times ?? 0) > (before.times ?? 0) && (after.finishedOn ?? '') > (before.finishedOn ?? '')
  );
}
export const happened = (before: Work | undefined, after: Work) =>
  finished(before, after) ? ['book.finished'] : [];
