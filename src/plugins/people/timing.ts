import type { Reference } from '@core/links/types';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { nextYearly } from '@shared/dates/yearly';

/** What the manifest needs on every save. Everything else about people is in `engine.ts`. */

export interface YearDay {
  m: number;
  d: number;
  /** Often not known. */
  y?: number;
}
export interface OwnDate extends YearDay {
  id: string;
  label: string;
  /** A day of remembrance. It is never counted down to. */
  quiet?: true;
}
export interface Reach {
  id: string;
  kind: 'phone' | 'mail' | 'link' | 'address';
  value: string;
}
export interface Ask {
  id: string;
  text: string;
  /** The day it came up. */
  done?: string;
}
export interface Gift {
  id: string;
  text: string;
  minor?: number;
  currency?: string;
  url?: string;
  occasion?: string;
  state: 'idea' | 'bought' | 'given';
  year?: number;
}
export interface Person {
  title: string;
  relationship: 'Family' | 'Close Friend' | 'Partner' | 'Mentor' | 'Community';
  /** Filled whenever the year is known, for apps from before `born`. */
  birthday?: string;
  born?: YearDay;
  dates?: OwnDate[];
  reach?: Reach[];
  asks?: Ask[];
  gifts?: Gift[];
  /** The ideas still open, for apps from before `gifts`. */
  giftIdeas: string[];
  cadenceDays: number;
  /** No rhythm at all: this person is never due. */
  noRhythm?: true;
  /** No hello is wanted before this day. */
  snooze?: string;
  /** In a circle, a hello from one of us counts for everyone. */
  oneIsEnough?: true;
  /** True until the first contact, false from then on. Records from before it have neither. */
  notYet?: boolean;
  lastConnected: Day;
  favorites: string;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  soon?: string;
}

const two = (n: number) => String(n).padStart(2, '0');
/** A leap year has every day there is. */
export const inLeapYear = ({ m, d }: YearDay) => `2000-${two(m)}-${two(d)}`;
export const nextOn = (day: YearDay, today: Day) => nextYearly(inLeapYear(day), today);

/**
 * The birthday. An older app knows only `birthday`, so where the two differ that one was changed
 * last. A year that is known always stands in both.
 */
export function bornOf({ birthday, born }: Pick<Person, 'birthday' | 'born'>): YearDay | undefined {
  const parts = /^(?:(\d{4})-)?(\d{2})-(\d{2})$/.exec(birthday ?? '');
  if (parts) {
    const day = { m: Number(parts[2]), d: Number(parts[3]) };
    if (!isValidLocalDate(inLeapYear(day))) return undefined;
    return parts[1] ? { ...day, y: Number(parts[1]) } : day;
  }
  return born && born.y === undefined && isValidLocalDate(inLeapYear(born)) ? born : undefined;
}
/** The day the next hello is wanted, or nothing for someone without a rhythm. */
export function helloOn({ noRhythm, lastConnected, cadenceDays, snooze }: Person): Day | undefined {
  if (noRhythm) return undefined;
  const due = add(lastConnected, cadenceDays);
  return snooze && isValidLocalDate(snooze) && snooze > due ? snooze : due;
}
const lead = 7;
/** Whichever comes first: the next hello, or a week before the next yearly date. */
export function soon(p: Person, today: string): string | undefined {
  const day = today as Day;
  const born = bornOf(p);
  const wanted = [
    helloOn(p),
    ...[...(born ? [born] : []), ...(p.dates ?? [])].map((d) => {
      const on = nextOn(d, day);
      // A day of remembrance is there on its day, without a run-up.
      return on && ('quiet' in d && d.quiet ? on : add(on, -lead));
    }),
  ];
  return wanted.filter((d) => d !== undefined).sort()[0];
}
const contacts = (p?: Person) => Object.values(p?.activity ?? {}).reduce((n, v) => n + v, 0);
/** A contact was noted, and whether there was more to ask. */
export function happened(before: Person | undefined, after: Person): string[] {
  if (contacts(after) <= contacts(before)) return [];
  const open = after.asks?.some((a) => !a.done);
  return ['contact.logged', ...(open ? ['contact.asks'] : [])];
}
