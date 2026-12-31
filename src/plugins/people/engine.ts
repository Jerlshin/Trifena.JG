import type { Item } from '@core/data/item';
import { logKey, type Mark } from '@core/data/logs';
import type { CalendarEvent } from '@shared/calendar';
import type { Contact } from '@shared/contacts';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate,
  getTodayLocalDate,
  isValidLocalDate,
  getWeekStartLocalDate as startOfWeek,
} from '@shared/dates/localDate';
import { inYear } from '@shared/dates/yearly';
import { median } from '@shared/stats';
import {
  bornOf,
  type Gift,
  helloOn,
  inLeapYear,
  nextOn,
  type Person,
  type Reach,
  type YearDay,
} from './timing';

export * from './timing';

export type Row = Item<Person>;
export const relationships = ['Family', 'Close Friend', 'Partner', 'Mentor', 'Community'] as const;
export const ways = ['met', 'call', 'letter', 'message'] as const;
export type How = (typeof ways)[number];
export const wayNames: Record<How, string> = {
  met: 'Met',
  call: 'Call',
  letter: 'Letter',
  message: 'Message',
};
/** One entry of the yearly log. Without `how` somebody only noted that you spoke. */
export interface Note {
  how?: How;
  line?: string;
}
export const longestLine = 240;

/** One contact as a page shows it. Without a key it comes from before there was a log. */
export interface Talk extends Note {
  day: Day;
  key?: string;
  by?: string;
}
const parts = /^(.+)_(\d{4}-\d{2}-\d{2})_([^_]+)$/;
/** `n` is random, so two people noting the same day in a circle never write over each other. */
export const talkKey = (person: string, day: Day, n: string) => logKey(person, day, n);
/** The whole log, by person. Newest first. */
export function byPerson(marks: Record<string, Mark<Note>>): Map<string, Talk[]> {
  const all = new Map<string, Talk[]>();
  for (const [key, mark] of Object.entries(marks)) {
    const [, person, day] = parts.exec(key) ?? [];
    if (!person || !day || !isValidLocalDate(day)) continue;
    const list = all.get(person) ?? [];
    list.push({ ...mark, day, key });
    all.set(person, list);
  }
  for (const list of all.values()) list.sort(newest);
  return all;
}
const newest = (a: Talk, b: Talk) =>
  a.day === b.day ? ((a.key ?? '') < (b.key ?? '') ? 1 : -1) : a.day < b.day ? 1 : -1;

export const madeOn = (item: Pick<Row, 'createdAt'>, timezone?: string) =>
  getTodayLocalDate(timezone, new Date(item.createdAt));
/**
 * Every contact with someone: the log, and the days a record holds from before there was one. Adding a
 * person used to count as a contact. Such a day alone says nothing, so it is left out.
 */
export function talksOf(
  { payload: p }: Pick<Row, 'payload'>,
  logged: readonly Talk[] = [],
  made: Day,
): Talk[] {
  const signed = new Set(logged.map((t) => t.day));
  const days = new Set(
    Object.entries(p.activity).flatMap(([day, n]) =>
      // `lastConnected` is always the latest. A later day is the one the record was made on.
      n > 0 && isValidLocalDate(day) && day <= p.lastConnected && !signed.has(day) ? [day] : [],
    ),
  );
  if (!signed.has(p.lastConnected)) days.add(p.lastConnected);
  // A new record carries the day it was made as `lastConnected`, because older apps need one.
  if (p.notYet === undefined) {
    if (days.size === 1 && days.has(made)) days.clear();
  } else if (p.notYet && !p.activity[p.lastConnected]) days.delete(p.lastConnected);
  return [...logged, ...[...days].map((day) => ({ day }))].sort(newest);
}
/**
 * The contacts that count for one person's rhythm. In a circle everyone has their own, unless one of
 * us is enough. Old days carry no name, so they count for all.
 */
export const counted = (talks: readonly Talk[], p: Person, uid: string, circle: boolean) =>
  circle && !p.oneIsEnough ? talks.filter((t) => !t.by || t.by === uid) : talks;

/** A record after one more contact. The numbers older apps read stay true. */
export function spokeOn(p: Person, day: Day, made: Day, asked: readonly string[] = []): Person {
  const first = !talksOf({ payload: p }, [], made).length;
  const latest = first || day >= p.lastConnected;
  const { snooze, ...rest } = p;
  return {
    ...rest,
    // Noting an old contact later does not end a pause that began after it.
    ...(snooze && !latest ? { snooze } : {}),
    lastConnected: latest ? day : p.lastConnected,
    ...(p.notYet === undefined ? {} : { notYet: false }),
    activity: { ...p.activity, [day]: (p.activity[day] ?? 0) + 1 },
    ...(p.asks && asked.length
      ? { asks: p.asks.map((a) => (asked.includes(a.id) ? { ...a, done: day } : a)) }
      : {}),
  };
}
/** A record after a contact was taken back. `left` are the days that remain. */
export function silentOn(p: Person, day: Day, made: Day, left: readonly Day[]): Person {
  const { [day]: n = 0, ...activity } = p.activity;
  const last = [...left].sort().at(-1);
  return {
    ...p,
    lastConnected: last ?? made,
    ...(p.notYet === undefined ? {} : { notYet: !last }),
    activity: n > 1 ? { ...activity, [day]: n - 1 } : activity,
  };
}
/** Someone new. No contact is claimed: the first hello falls due one rhythm from now. */
export const newPerson = (title: string, today: Day): Person => ({
  title,
  relationship: 'Close Friend',
  cadenceDays: 30,
  // Apps from before the log need a day here. `notYet` says that nobody spoke on it.
  lastConnected: today,
  notYet: true,
  favorites: '',
  giftIdeas: [],
  body: '',
  tags: [],
  links: [],
  activity: {},
});

export interface Standing {
  /** Days since the last contact, or null when there has been none. */
  since: number | null;
  /** The day the next hello is wanted. Nothing for someone without a rhythm. */
  due?: Day;
  /** Days until then, below zero once it has passed. */
  left?: number;
  resting?: Day;
}
export function standing(p: Person, talks: readonly Talk[], today: Day, made: Day): Standing {
  const last = talks[0]?.day;
  const due = helloOn({ ...p, lastConnected: last ?? made });
  const resting = due && due > today && due === p.snooze;
  return {
    since: last ? Math.max(0, diff(last, today)) : null,
    ...(due ? { due, left: diff(today, due) } : {}),
    ...(resting ? { resting: due } : {}),
  };
}
/** 1 right after a contact, 0 once a hello is due. */
export function warmthRatio(p: Person, today: Day): number {
  const elapsed = Math.max(0, diff(p.lastConnected, today));
  return Math.max(0, Math.min(1, 1 - elapsed / Math.max(1, p.cadenceDays)));
}

export const shortDay = (day: Day, today: Day) =>
  formatLocalDate(day, undefined, {
    day: 'numeric',
    month: 'short',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
export const longDay = (day: Day) =>
  formatLocalDate(day, undefined, { day: 'numeric', month: 'long' });

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Days the way people say them: 9 days, 3 weeks, 5 months, 2 years. */
export function stretch(days: number): string {
  if (days < 14) return plural(days, 'day');
  if (days < 60) return plural(Math.round(days / 7), 'week');
  if (days < 700) return plural(Math.round(days / 30.4), 'month');
  return plural(Math.round(days / 365.25), 'year');
}
export const inDays = (n: number) =>
  n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${plural(n, 'day')}`;
const often: Record<number, string> = {
  1: 'every day',
  7: 'every week',
  14: 'every two weeks',
  30: 'every month',
  60: 'every two months',
  90: 'every three months',
  180: 'twice a year',
  365: 'once a year',
};
export const rhythmWords = (days: number) => often[days] ?? `every ${plural(days, 'day')}`;
export function agoWords(since: number | null): string {
  if (since === null) return 'No contact noted yet';
  if (since === 0) return 'Spoke today';
  return since === 1 ? 'Spoke yesterday' : `Spoke ${stretch(since)} ago`;
}
/** "Called Mum". Without a kind it stays open how you spoke. */
export const spokeWords = (how: How | undefined, name: string) =>
  ({
    met: `Met ${name}`,
    call: `Called ${name}`,
    letter: `Wrote a letter to ${name}`,
    message: `Wrote to ${name}`,
  })[how as How] ?? `Spoke with ${name}`;
/** "Sam called Grandma on Tuesday", for a page several people keep together. */
export function toldWords(who: string, talk: Talk, name: string, today: Day): string {
  const days = diff(talk.day, today);
  const said = spokeWords(talk.how, name);
  const when =
    days <= 0
      ? 'today'
      : days === 1
        ? 'yesterday'
        : `on ${formatLocalDate(talk.day, undefined, days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`;
  return `${who} ${said.charAt(0).toLowerCase()}${said.slice(1)} ${when}`;
}
/** Where someone stands in their rhythm. It describes a distance and never a failing. */
export function warmthWords({ left, resting }: Standing, say: (day: Day) => string): string {
  if (resting) return `Resting until ${say(resting)}`;
  if (left === undefined) return 'No rhythm';
  if (left > 0) return `Next hello ${inDays(left)}`;
  return left === 0 ? 'A good day for a hello' : `${stretch(-left)} past your usual rhythm`;
}

// ---- A year of contact ----

const heights: Record<How | 'none', number> = {
  met: 1,
  call: 0.75,
  letter: 0.5,
  message: 0.25,
  none: 0.5,
};
export interface ContactYear {
  /** The first day of each of the last 52 weeks. */
  weeks: Day[];
  /** 0 for a week without a contact, otherwise by kind: a visit fills the cell. */
  values: number[];
  talks: Talk[][];
  /** Weeks in which the wished rhythm falls, counted back from now. */
  rhythm: Day[];
  count: number;
  /** The usual number of days between two contacts, from three contacts on. */
  gap?: number;
}
export function contactYear(
  talks: readonly Talk[],
  p: Pick<Person, 'cadenceDays' | 'noRhythm'>,
  today: Day,
  weekStart: 'monday' | 'sunday',
): ContactYear {
  const last = startOfWeek(today, weekStart);
  const weeks = Array.from({ length: 52 }, (_, i) => add(last, (i - 51) * 7));
  const first = weeks[0] ?? last;
  const here = talks.filter((t) => t.day >= first && t.day <= today);
  const inWeek = weeks.map((week) => here.filter((t) => t.day >= week && t.day < add(week, 7)));
  const days = [...new Set(here.map((t) => t.day))].sort();
  const gaps = days.slice(1).map((day, i) => diff(days[i] ?? day, day));
  const gap = days.length > 2 ? median(gaps) : null;
  const rhythm: Day[] = [];
  // A tick in every week or two would only be noise.
  if (!p.noRhythm && p.cadenceDays > 14)
    for (let day = today; day >= first; day = add(day, -p.cadenceDays))
      rhythm.push(startOfWeek(day, weekStart));
  return {
    weeks,
    values: inWeek.map((list) => Math.max(0, ...list.map((t) => heights[t.how ?? 'none']))),
    talks: inWeek,
    rhythm,
    count: here.length,
    ...(gap === null ? {} : { gap: Math.round(gap) }),
  };
}
export function yearWords({ count, gap }: ContactYear): string {
  if (!count) return 'No contact noted in the last twelve months.';
  const times = count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`;
  return `Spoke ${times} in twelve months${gap ? `, about every ${stretch(gap)}` : ''}.`.replace(
    /every 1 (\w+)\./,
    'every $1.',
  );
}

// ---- Dates ----

export interface Coming extends YearDay {
  id: string;
  person: Row;
  kind: 'birthday' | 'date' | 'quiet';
  label: string;
  on: Day;
  in: number;
  /** How many years it will be, when the first year is known. */
  years?: number;
}
/** The yearly dates of someone as entries of one list. */
export function datesOf({ payload: p }: Pick<Row, 'payload'>, remembrance: boolean) {
  const born = bornOf(p);
  return [
    ...(born ? [{ ...born, id: 'birthday', label: 'Birthday', kind: 'birthday' as const }] : []),
    ...(p.dates ?? [])
      .filter((d) => (remembrance || !d.quiet) && isValidLocalDate(inLeapYear(d)))
      .map((d) => ({ ...d, kind: d.quiet ? ('quiet' as const) : ('date' as const) })),
  ];
}
export function coming(rows: readonly Row[], today: Day, remembrance: boolean): Coming[] {
  return rows
    .flatMap((person) =>
      datesOf(person, remembrance).flatMap((date) => {
        const on = nextOn(date, today);
        if (!on) return [];
        const years = date.y === undefined ? undefined : Number(on.slice(0, 4)) - date.y;
        return [
          {
            ...date,
            person,
            on,
            in: diff(today, on),
            ...(years !== undefined && years > 0 ? { years } : {}),
          },
        ];
      }),
    )
    .sort((a, b) =>
      a.on < b.on
        ? -1
        : a.on > b.on
          ? 1
          : a.person.payload.title.localeCompare(b.person.payload.title),
    );
}
/** Every time a yearly date falls into a stretch of days. */
export function fallsIn(date: YearDay, from: Day, to: Day): Day[] {
  const days: Day[] = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
    if (date.y !== undefined && year < date.y) continue;
    const day = inYear(inLeapYear(date) as Day, year);
    if (day >= from && day <= to) days.push(day);
  }
  return days;
}
/** "Amma’s birthday", "Name day · Amma", "Remembering Amma". */
export function dateTitle({ kind, label }: Pick<Coming, 'kind' | 'label'>, name: string): string {
  if (kind === 'birthday') return `${name}’s birthday`;
  return kind === 'quiet' ? `Remembering ${name}` : `${label} · ${name}`;
}
export function yearsWords({ kind, years }: Pick<Coming, 'kind' | 'years'>): string {
  if (!years) return '';
  if (kind === 'birthday') return `turns ${years}`;
  return kind === 'quiet' ? `${plural(years, 'year')} ago` : plural(years, 'year');
}
/** What stands beside a date. A quiet day says how long ago, and never how soon. */
export const dateWords = (c: Coming) =>
  (c.kind === 'quiet' ? [c.label, yearsWords(c)] : [inDays(c.in), yearsWords(c)])
    .filter(Boolean)
    .join(' · ');

/** For the calendar of a phone, which can ring. Exporting again updates the same entries. */
export function calendarOf(
  rows: readonly Row[],
  today: Day,
  remembrance: boolean,
): CalendarEvent[] {
  return coming(rows, today, remembrance).map((c) => ({
    uid: `${c.person.id}-${c.id}@people.trifena`,
    title: dateTitle(c, c.person.payload.title),
    day: c.on,
    // The 28th in most years and the 29th in leap years is the last day of February.
    repeat: { n: 1, unit: 'year', ...(c.m === 2 && c.d === 29 ? { last: true as const } : {}) },
    ...(c.kind === 'quiet' ? { note: c.label } : { alarm: 900 }),
  }));
}

// ---- Gifts ----

const seal = (text: string) => {
  let n = 7;
  for (const c of text) n = (n * 31 + (c.codePointAt(0) ?? 0)) >>> 0;
  return `old-${n.toString(36)}`;
};
/** Every gift, with the ideas an older app wrote down as plain words. */
export function giftsOf({ gifts = [], giftIdeas }: Pick<Person, 'gifts' | 'giftIdeas'>): Gift[] {
  const known = new Set(gifts.map((g) => g.text));
  return [
    ...gifts,
    ...[...new Set(giftIdeas)]
      .filter((text) => !known.has(text))
      .map((text) => ({ id: seal(text), text, state: 'idea' as const })),
  ];
}
export const withGifts = (gifts: Gift[]): Pick<Person, 'gifts' | 'giftIdeas'> => ({
  gifts,
  giftIdeas: [...new Set(gifts.filter((g) => g.state !== 'given').map((g) => g.text))],
});

// ---- Finding people ----

/** Small letters without marks, so "Jose" finds "José". Other scripts stay as they are. */
export const plainName = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
/** Two letters at most, from the first and last word of a name. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return [words[0], words.length > 1 ? words.at(-1) : '']
    .map((w) => Array.from(w ?? '')[0] ?? '')
    .join('')
    .toLocaleUpperCase();
}
/** The letter someone stands under. Names that begin with something else come last. */
export function letterOf(name: string): string {
  const [first = ''] = name.trim().normalize('NFD');
  return /\p{L}/u.test(first) ? first.toLocaleUpperCase() : '#';
}
export function searched(p: Person, wanted: string): boolean {
  const words = plainName(wanted).replace(/^#/, '');
  return [p.title, ...p.tags].some((text) => plainName(text).includes(words));
}
/** The groups someone can filter by: how people are related to you, then your own tags. */
export function groupsOf(rows: readonly Row[]): string[] {
  const used = relationships.filter((r) => rows.some((i) => i.payload.relationship === r));
  const tags = [...new Set(rows.flatMap((i) => i.payload.tags))].sort((a, b) => a.localeCompare(b));
  return [...(used.length > 1 ? used : []), ...tags.map((t) => `#${t}`)];
}
export const inGroup = (p: Person, group: string) =>
  group.startsWith('#') ? p.tags.includes(group.slice(1)) : p.relationship === group;

/** Three rings: people you talk to every week or so, every month or so, and more rarely. */
export function ringOf(days: number): 0 | 1 | 2 {
  return days <= 10 ? 0 : days <= 45 ? 1 : 2;
}

// ---- Contact files ----

const digits = (value: string) => value.replace(/\D/g, '').slice(-9);
export const webAddress = (value: string) => {
  const text = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const { protocol, href } = new URL(text);
    return protocol === 'https:' || protocol === 'http:' ? href : undefined;
  } catch {
    return undefined;
  }
};
/** The page that is about the same person: by phone, by mail, or by exactly the same name. */
export function twin(c: Contact, rows: readonly Row[]): Row | undefined {
  const phones = c.phones.map(digits).filter((n) => n.length > 6);
  const mails = c.emails.map((m) => m.toLowerCase());
  return (
    rows.find(({ payload: p }) =>
      p.reach?.some(
        (r) =>
          (r.kind === 'phone' && phones.includes(digits(r.value))) ||
          (r.kind === 'mail' && mails.includes(r.value.toLowerCase())),
      ),
    ) ?? rows.find(({ payload: p }) => plainName(p.title) === plainName(c.name))
  );
}
const waysIn = (c: Contact): Omit<Reach, 'id'>[] => [
  ...c.phones.map((value) => ({ kind: 'phone' as const, value })),
  ...c.emails.map((value) => ({ kind: 'mail' as const, value })),
  ...c.addresses.map((value) => ({ kind: 'address' as const, value })),
];
const birthdayOf = (day: YearDay) => ({
  born: day,
  ...(day.y ? { birthday: `${String(day.y).padStart(4, '0')}${inLeapYear(day).slice(4)}` } : {}),
});
export const withBirthday = (day: YearDay | undefined): Pick<Person, 'born' | 'birthday'> =>
  day ? birthdayOf(day) : {};
/** What a card of a contact file adds to someone. Whatever is there already stays as it is. */
export function filledIn<T extends Partial<Person>>(p: T, c: Contact, id: () => string): T {
  const same = (a: Omit<Reach, 'id'>, b: Omit<Reach, 'id'>) =>
    a.kind === b.kind &&
    (a.kind === 'phone'
      ? digits(a.value) === digits(b.value)
      : plainName(a.value) === plainName(b.value));
  const reach = [...(p.reach ?? [])];
  for (const way of waysIn(c))
    if (!reach.some((r) => same(r, way))) reach.push({ id: id(), ...way });
  const known = bornOf(p);
  const dates = [...(p.dates ?? [])];
  const { anniversary } = c;
  if (anniversary && !dates.some((d) => d.m === anniversary.m && d.d === anniversary.d))
    dates.push({ id: id(), label: 'Anniversary', ...anniversary });
  return {
    ...p,
    ...(!known && c.born ? withBirthday(c.born) : {}),
    ...(reach.length ? { reach } : {}),
    ...(dates.length ? { dates } : {}),
  };
}
/** Someone as a card for other address books. Remembrance and private notes stay here. */
export function cardOf({ id, payload: p }: Row): Contact {
  const ways = (kind: Reach['kind']) =>
    (p.reach ?? []).filter((r) => r.kind === kind).map((r) => r.value);
  const born = bornOf(p);
  const anniversary = p.dates?.find((d) => !d.quiet && /anniversary/i.test(d.label));
  return {
    uid: id,
    name: p.title,
    ...(born ? { born } : {}),
    ...(anniversary ? { anniversary } : {}),
    phones: ways('phone'),
    emails: ways('mail'),
    addresses: ways('address'),
  };
}
