import type { Reference } from '@core/links/types';
import { addDaysLocalDate as add, type LocalDateString as Day } from '@shared/dates/localDate';
import { nextOf, type Repeat } from '@shared/repeat';

/** What the manifest needs on every save. Everything else about passages is in `engine.ts`. */

export type Canon = 73 | 66;
/** A verse of 0 means the whole chapter. */
export interface Passage {
  book: string;
  chapter: number;
  verse: number;
  toChapter: number;
  toVerse: number;
}
/** How apps from before `memoryBy` kept a review: one schedule for everyone. */
export interface MemoryState {
  level: number;
  nextReview: string;
  reviews: number;
}
export interface Recall {
  level: number;
  next: Day;
  last?: Day;
  reviews: number;
}
export interface Thought {
  id: string;
  day: Day;
  text: string;
  by: string;
}
interface Common {
  title: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  soon?: string;
}
export interface Verse extends Passage, Common {
  kind: 'verse';
  translation: string;
  text: string;
  /** The one reflection of older apps. It has no date and stays as it was written. */
  body: string;
  reflections?: Thought[];
  codes: string[];
  /** Why a reference stands there, by its code. */
  why?: Record<string, string>;
  chain?: string;
  /** Where it stands on the page of a topic. */
  places?: Record<string, number>;
  /** Chosen for practice, or taken out again. */
  learn?: boolean;
  memoryBy?: Record<string, Recall>;
  memory?: MemoryState;
  conflictOf?: string;
}
export interface Plan extends Common {
  /** A `path` reads its books in the order they are listed, a `plan` in the order of the canon. */
  kind: 'plan' | 'path';
  body: string;
  canon: Canon;
  books: string[];
  days: number;
  start: Day;
  /** Portions finished, in order. A plan waits for its reader, so there is nothing to miss. */
  done: number;
  /** Chapters finished. More exact than `done` once the speed was changed. */
  read?: number;
  /** The chapter it began with, when someone started further in. */
  from?: number;
  paused?: true;
  membersDone?: Record<string, number>;
}
export interface Prayer extends Common {
  kind: 'prayer';
  body: string;
  status: 'Active' | 'Answered';
  answeredOn?: Day;
  answer?: string;
  updates?: { id: string; day: Day; text: string }[];
  person?: Reference;
  every?: Repeat;
  /** The first day of the rhythm. It decides which weeks "every 2 weeks" means. */
  since?: Day;
  prayed?: Day;
}
export type Entry = Verse | Plan | Prayer;

/** Sorts before every real day, so the portion to read next is always among the first few. */
export const always = '1970-01-01';

export const learning = (v: Verse) => v.learn ?? (v.memory?.reviews ?? 0) > 0;

/** The next day of a rhythm, today included unless it was kept today already. */
export function prayerDay(p: Prayer, today: Day): Day | undefined {
  if (p.status !== 'Active' || !p.every) return undefined;
  const after = p.prayed === today ? today : add(today, -1);
  return nextOf(p.every, after, { start: p.since }) ?? undefined;
}
export function soon(p: Entry, today: string): string | undefined {
  if (p.kind === 'prayer') return prayerDay(p, today as Day);
  if (p.kind !== 'verse') return p.paused || p.done >= p.days ? undefined : always;
  if (!learning(p)) return undefined;
  const own = Object.values(p.memoryBy ?? {}).map((m) => m.next);
  // An older app writes only `memory`. Whoever reviewed last there is found by the number of reviews.
  const known = Math.max(0, ...Object.values(p.memoryBy ?? {}).map((m) => m.reviews));
  if (p.memory && p.memory.reviews > known) return p.memory.nextReview;
  return own.sort()[0];
}
const answered = (p?: Entry) => p?.kind === 'prayer' && p.status === 'Answered';
export function finished(before: Entry | undefined, after: Entry): boolean {
  if (!before) return false;
  if (after.kind === 'prayer') return answered(after) && !answered(before);
  if (after.kind === 'verse' || before.kind === 'verse' || before.kind === 'prayer') return false;
  return after.done >= after.days && before.done < before.days;
}
export const happened = (before: Entry | undefined, after: Entry): string[] =>
  before && answered(after) && !answered(before) ? ['prayer.answered'] : [];
