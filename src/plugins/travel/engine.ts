import type { Item } from '@core/data/item';
import type { Fact } from '@core/plugins/types';
import { normalizeTag } from '@core/taxonomy/areas';
import { instantOf } from '@shared/calendar/zones';
import {
  addDaysLocalDate as add,
  addMonthsLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  isValidTimezone,
  listDaysLocalDate,
} from '@shared/dates/localDate';
import type { Booking, Line, Paper, Phase, Plan, Stop, Thing, Trip } from './timing';

export type { Booking, Line, OldKind, Paper, Phase, Plan, Stop, Thing, Trip } from './timing';
export { oldKinds, phases, soon } from './timing';
export type Row = Item<Trip>;
type Known<T> = T & { id: string };

// ---- Lists ----

/**
 * Gives every entry of an older list an identifier. It follows from the place in the list, so two
 * phones that do this apart from each other arrive at the same ones and their ticks merge.
 */
export function named<T extends { id?: string }>(list: readonly T[], letter: string): Known<T>[] {
  const taken = new Set(list.flatMap((e) => (e.id ? [e.id] : [])));
  return list.map((entry, i) => {
    if (entry.id) return entry as Known<T>;
    let id = `${letter}${i}`;
    while (taken.has(id)) id = `${id}x`;
    taken.add(id);
    return { ...entry, id };
  });
}
export const bookingsOf = (t: Trip) => named(t.bookings, 'b');
export const packingOf = (t: Trip) => named(t.packing, 'p');
/** True while a list still has entries from before they could be told apart. */
export const unnamed = (t: Trip) => [...t.bookings, ...t.packing].some((e) => !e.id);

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const listed = (names: readonly string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');

// ---- Days ----

export const shortDay = (day: Day) => format(day, undefined, { day: 'numeric', month: 'short' });
export const longDay = (day: Day) => format(day, undefined, { dateStyle: 'medium' });
export const span = ({ startDate, endDate }: Pick<Trip, 'startDate' | 'endDate'>) =>
  startDate === endDate ? longDay(startDate) : `${shortDay(startDate)} to ${longDay(endDate)}`;
export const nightsOf = ({ startDate, endDate }: Pick<Trip, 'startDate' | 'endDate'>) =>
  Math.max(0, diff(startDate, endDate));

/** Why two days cannot be a trip, or nothing. */
export function dateTrouble(startDate: string, endDate: string): string {
  if (!isValidLocalDate(startDate) || !isValidLocalDate(endDate)) return 'Please give both days.';
  if (endDate < startDate) return 'The last day is before the first one.';
  if (diff(startDate, endDate) > 730) return 'A trip can be two years long at most.';
  return '';
}

const byDay = (a: Stop, b: Stop) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to);
/** The places in the order they are reached. A trip without stops is one place. */
export const stopsOf = (t: Trip): Stop[] =>
  t.stops?.length
    ? [...t.stops].sort(byDay)
    : [{ id: 'all', place: t.destination || t.title, from: t.startDate, to: t.endDate }];
/** Where someone wakes up elsewhere than they fall asleep, the new place counts. */
export const stopOn = (t: Trip, day: Day): Stop | undefined =>
  stopsOf(t).findLast((s) => s.from <= day && day <= s.to);
const zoned = (tz: string | undefined, home: string) => (tz && isValidTimezone(tz) ? tz : home);
/** The clock that counts on one day of a trip. */
export const zoneOn = (t: Trip, day: Day, home: string) => zoned(stopOn(t, day)?.tz, home);

export interface Stage {
  phase: Phase;
  /** Today where the trip is, and today at home before and after it. */
  day: Day;
  tz: string;
  stop?: Stop;
  /** Day 3 of 8, only on the way. */
  nth: number;
  of: number;
  /** Days until it starts. Negative afterwards. */
  left: number;
}
/** The clocks at both ends: those of the first and the last booking, else those of the places. */
function edges(t: Trip, home: string) {
  const first = t.bookings
    .filter((b) => b.date === t.startDate && b.tz)
    .sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''))[0];
  const last = t.bookings
    .filter((b) => (b.endDate ?? b.date) === t.endDate && (b.endTz ?? b.tz))
    .sort((a, b) => (a.endAt ?? a.at ?? '').localeCompare(b.endAt ?? b.at ?? ''))
    .at(-1);
  return [
    first ? zoned(first.tz, home) : zoneOn(t, t.startDate, home),
    last ? zoned(last.endTz ?? last.tz, home) : zoneOn(t, t.endDate, home),
  ] as const;
}
/**
 * Where a trip stands. It begins with its first day and lasts until the last one is over both there
 * and at home, so an evening in the west still belongs to it. What somebody chose by hand wins.
 */
export function stageOf(t: Trip, home: string, now: Date = new Date()): Stage {
  const at = (tz: string) => getTodayLocalDate(tz, now);
  const today = at(home);
  const [first, last] = edges(t, home);
  const begun = today >= t.startDate || at(first) >= t.startDate;
  const over = today > t.endDate && at(last) > t.endDate;
  const phase = t.phaseSet ? t.phase : !begun ? 'Planning' : over ? 'Memory' : 'Active';
  const of = diff(t.startDate, t.endDate) + 1;
  const left = diff(today, t.startDate);
  if (phase !== 'Active') return { phase, day: today, tz: home, nth: 0, of, left };
  const there = stopsOf(t).findLast((s) => {
    const day = at(zoned(s.tz, home));
    return s.from <= day && day <= s.to;
  });
  const tz = zoned(there?.tz, home);
  let day = at(tz);
  // Between midnight here and midnight there the trip is still on its first or last day.
  if (begun && day < t.startDate) day = t.startDate;
  if (!over && day > t.endDate) day = t.endDate;
  const nth = Math.min(of, Math.max(1, diff(t.startDate, day) + 1));
  return { phase, day, tz, ...(t.stops?.length && there ? { stop: there } : {}), nth, of, left };
}
/** How long after a trip its end is still news. */
const fresh = 7;
/**
 * The stage a trip came into by itself since this device last looked. `told` is what it saw then.
 * Without that the last save tells. Old trips nobody looked at for months are no news.
 */
export function turned(t: Trip, { phase, day }: Stage, told: Phase = t.phase): Phase | undefined {
  if (t.phaseSet || phase === told) return undefined;
  if (phase === 'Active') return phase;
  const recent = diff(t.endDate, day) <= fresh;
  return phase === 'Memory' && told === 'Active' && recent ? phase : undefined;
}
export const monthWords = (day: Day) => format(day, undefined, { month: 'long', year: 'numeric' });
/** "8 days to go", "Day 3 of 8", "in May 2026". */
export function whenWords(t: Trip, { phase, day, nth, of, left }: Stage): string {
  if (phase === 'Memory') return `in ${monthWords(t.startDate)}`;
  if (phase === 'Active') {
    if (left > 0 || day > t.endDate) return 'Under way';
    return of === 1 ? 'Today' : `Day ${nth} of ${of}`;
  }
  if (left > 1) return `${left} days to go`;
  if (left === 1) return 'Tomorrow';
  return left === 0 ? 'Today' : `Planned for ${monthWords(t.startDate)}`;
}
/** "Porto, day 3 of 4." */
export function placeWords(t: Trip, stage: Stage): string {
  const { stop, day } = stage;
  if (stage.phase === 'Active' && stop) {
    const of = diff(stop.from, stop.to) + 1;
    return of > 1 ? `${stop.place}, day ${diff(stop.from, day) + 1} of ${of}.` : `${stop.place}.`;
  }
  const nights = nightsOf(t);
  const places = listed([...new Set(stopsOf(t).map((s) => s.place))].filter(Boolean));
  return `${places}, ${nights ? count(nights, 'night') : 'one day'}.`;
}
/** The trip to show first: under way, then the next one ahead. */
export function firstTrip(trips: readonly Row[], stage: (row: Row) => Stage): Row | undefined {
  const by = (phase: Phase) =>
    trips
      .filter((r) => stage(r).phase === phase)
      .sort((a, b) => a.payload.startDate.localeCompare(b.payload.startDate));
  return by('Active')[0] ?? by('Planning').find((r) => stage(r).left >= 0) ?? by('Planning').at(-1);
}
/** Moves stops and plans along when a whole trip moves. Bookings are real and stay where they are. */
export function shifted(t: Trip, days: number): Pick<Trip, 'stops' | 'plans'> {
  if (!days) return { stops: t.stops, plans: t.plans };
  return {
    stops: t.stops?.map((s) => ({ ...s, from: add(s.from, days), to: add(s.to, days) })),
    plans: t.plans?.map((p) => (p.day ? { ...p, day: add(p.day, days) } : p)),
  };
}

// ---- Tags ----

/** Tags and other names are at most this long. */
const longestTag = 32;
/** `lisbon-2026-05`, with a number when another trip has it. Letters of any script stay. */
export function tagFor(destination: string, startDate: Day, taken: Iterable<string>): string {
  const used = new Set(taken);
  const month = startDate.slice(0, 7);
  const [place = ''] = destination.split(',');
  const base = normalizeTag(place).slice(0, longestTag - month.length - 4) || 'trip';
  const tag = `${base.replace(/-+$/, '')}-${month}`;
  if (!used.has(tag)) return tag;
  for (let n = 2; ; n++) if (!used.has(`${tag}-${n}`)) return `${tag}-${n}`;
}
/** Everything spending of this trip may be tagged with. */
export const moneyTags = (t: Trip) => [
  ...new Set([t.envelopeTag, ...(t.formerTags ?? [])].filter(Boolean)),
];
export const takenTags = (trips: readonly Row[], except?: string) =>
  trips.flatMap((r) => (r.id === except ? [] : moneyTags(r.payload)));
/** A new tag. With `keep` the trip goes on following the old one, because expenses cannot change. */
export function retagged(
  t: Trip,
  tag: string,
  keep: boolean,
): Pick<Trip, 'envelopeTag' | 'formerTags' | 'tags'> {
  const former = [...new Set([...(t.formerTags ?? []), ...(keep ? [t.envelopeTag] : [])])].filter(
    (old) => old && old !== tag,
  );
  const gone = keep ? [] : [t.envelopeTag];
  return {
    envelopeTag: tag,
    formerTags: former.length ? former : undefined,
    tags: [...new Set([tag, ...t.tags.filter((old) => !gone.includes(old))])],
  };
}

export type NewTrip = Pick<Trip, 'title' | 'destination' | 'startDate' | 'endDate' | 'currency'> &
  Partial<Trip>;
export function newTrip(facts: NewTrip, today: Day, taken: Iterable<string>): Trip {
  const tag = facts.envelopeTag ?? tagFor(facts.destination || facts.title, facts.startDate, taken);
  const { startDate, endDate } = facts;
  return {
    packing: [],
    bookings: [],
    body: '',
    links: [],
    activity: { [today]: 1 },
    ...facts,
    phase: today < startDate ? 'Planning' : today > endDate ? 'Memory' : 'Active',
    envelopeTag: tag,
    tags: [...new Set([tag, ...(facts.tags ?? [])])],
  };
}

// ---- Bookings ----

export const kinds = ['Flight', 'Stay', 'Transit', 'Car', 'Restaurant', 'Activity'] as const;
export type Kind = (typeof kinds)[number];
export const kindOf = (b: Pick<Booking, 'kind' | 'sort'>): Kind => b.sort ?? b.kind;
/** An older app shows the nearest kind it knows. */
export function asKind(kind: Kind): Pick<Booking, 'kind' | 'sort'> {
  if (kind === 'Car') return { kind: 'Transit', sort: kind };
  if (kind === 'Restaurant') return { kind: 'Activity', sort: kind };
  return { kind, sort: undefined };
}
export const kindNames: Record<Kind, string> = {
  Flight: 'Flight',
  Stay: 'Stay',
  Transit: 'Train or bus',
  Car: 'Car',
  Restaurant: 'Restaurant',
  Activity: 'Activity',
};
const several: Record<Kind, string> = {
  Flight: 'Flights',
  Stay: 'Stays',
  Transit: 'Trains and buses',
  Car: 'Cars',
  Restaurant: 'Restaurants',
  Activity: 'Activities',
};
export const begins: Record<Kind, string> = {
  Flight: 'Departs',
  Stay: 'Check in',
  Transit: 'Departs',
  Car: 'Pick up',
  Restaurant: 'Table',
  Activity: 'Starts',
};
export const ends: Record<Kind, string> = {
  Flight: 'Lands',
  Stay: 'Check out',
  Transit: 'Arrives',
  Car: 'Bring back',
  Restaurant: 'Until',
  Activity: 'Ends',
};
/** These take someone from one place, and perhaps one clock, to another. */
export const moves = (kind: Kind) => kind === 'Flight' || kind === 'Transit';
/** Likely clocks for a new booking: home at both ends of the trip, the place in between. */
export function guessClocks(t: Trip, kind: Kind, from: string, to: string, home: string) {
  const known = (day: string) => (isValidLocalDate(day) ? zoneOn(t, day, home) : home);
  const own = (tz: string) => (tz === home ? undefined : tz);
  if (!moves(kind)) return { tz: own(known(from)), endTz: undefined };
  const out = from === t.startDate;
  const back = (to || from) === t.endDate;
  const tz = out ? home : known(from);
  const endTz = back && !out ? home : known(to || from);
  // Without its own the end keeps the clock of the start, so home has to be named there.
  return { tz: own(tz), endTz: endTz === tz ? undefined : endTz };
}
const dayOf = (b: Booking, t: Trip): Day => (isValidLocalDate(b.date) ? b.date : t.startDate);
const lastOf = (b: Booking, t: Trip): Day =>
  b.endDate && isValidLocalDate(b.endDate) ? b.endDate : dayOf(b, t);

/**
 * Why a booking cannot be right, or nothing. Between two time zones a landing on the day before is
 * fine, so where both clocks are known only the real order counts.
 */
export function bookingTrouble(b: Booking, home: string): string {
  if (!b.title.trim()) return 'Please give it a name.';
  if (!isValidLocalDate(b.date)) return 'Please give the day.';
  const last = b.endDate ?? b.date;
  if (!isValidLocalDate(last)) return 'The day it ends does not exist.';
  if (b.at && b.endAt) {
    const from = instantOf(b.date, b.at, zoned(b.tz, home));
    const to = instantOf(last, b.endAt, zoned(b.endTz ?? b.tz, home));
    return to <= from ? 'This ends before it begins.' : '';
  }
  const across = b.endTz && b.endTz !== b.tz;
  return last < (across ? add(b.date, -1) : b.date) ? 'This ends before it begins.' : '';
}
/** How long a journey takes, in minutes. Only where both clocks are known. */
export function lasting(b: Booking, home: string): number | undefined {
  if (!b.at || !b.endAt || !isValidLocalDate(b.date)) return undefined;
  const last = b.endDate && isValidLocalDate(b.endDate) ? b.endDate : b.date;
  const from = instantOf(b.date, b.at, zoned(b.tz, home));
  const to = instantOf(last, b.endAt, zoned(b.endTz ?? b.tz, home));
  return to > from ? Math.round((to - from) / 60_000) : undefined;
}
/** "the next day", "the day before". A landing across the date line has to be read twice. */
export function dayGap(b: Booking): string {
  if (!b.endDate || !isValidLocalDate(b.date) || !isValidLocalDate(b.endDate)) return '';
  const days = diff(b.date, b.endDate);
  if (!days) return '';
  if (days === 1) return 'the next day';
  return days === -1 ? 'the day before' : days < 0 ? `${-days} days before` : `${days} days later`;
}

/** One end of a booking on one day. */
export interface Moment {
  id: string;
  booking: Known<Booking>;
  edge: 'start' | 'end';
  day: Day;
  at?: string;
  tz: string;
  /** "Check in", "Lands". */
  label: string;
}
/** Everything a booking asks of a day: when it begins, and when a room or a car goes back. */
export function momentsOf(t: Trip, home: string): Moment[] {
  return bookingsOf(t)
    .flatMap((booking): Moment[] => {
      const kind = kindOf(booking);
      const [day, last] = [dayOf(booking, t), lastOf(booking, t)];
      const start = {
        id: `${booking.id}:start`,
        booking,
        edge: 'start' as const,
        day,
        at: booking.at,
        tz: zoned(booking.tz, home),
        label: begins[kind],
      };
      const end = {
        ...start,
        id: `${booking.id}:end`,
        edge: 'end' as const,
        day: last,
        at: booking.endAt,
        tz: zoned(booking.endTz ?? booking.tz, home),
        label: ends[kind],
      };
      return last === day ? [start] : [start, end];
    })
    .sort(byMoment);
}
/** Without a time a room is taken in the evening and left in the morning. */
const clockOf = ({ at, booking, edge }: Moment) =>
  at ?? (kindOf(booking) === 'Stay' && edge === 'start' ? '23:59' : '');
const instant = (m: Moment) => instantOf(m.day, clockOf(m) || '00:00', m.tz);
/** Real order, across time zones. */
function byMoment(a: Moment, b: Moment) {
  return instant(a) - instant(b) || a.id.localeCompare(b.id);
}
/** People look at the code a little after the time as well. */
const grace = 60 * 60_000;
function pastBy(m: Moment, now: Date) {
  if (m.at) return now.getTime() - instantOf(m.day, m.at, m.tz) > grace;
  return getTodayLocalDate(m.tz, now) > m.day;
}
/** Behind you: said by hand, else once its last moment has passed. */
export function isUsed(b: Booking, t: Trip, home: string, now: Date = new Date()): boolean {
  if (b.used !== undefined) return b.used;
  const day = lastOf(b, t);
  const at = b.endAt ?? (day === dayOf(b, t) ? b.at : undefined);
  const tz = zoned(b.endTz ?? b.tz, home);
  if (at) return now.getTime() - instantOf(day, at, tz) > (b.endAt ? 0 : grace);
  return getTodayLocalDate(tz, now) > day;
}
/** What comes next. Nothing ahead any more means the room you are staying in, if there is one. */
export function nextMoment(t: Trip, home: string, now: Date = new Date()): Moment | undefined {
  const open = momentsOf(t, home).filter((m) => !isUsed(m.booking, t, home, now));
  const [first, ...others] = open.filter((m) => !pastBy(m, now));
  // Without a time a room can be left at any hour. It does not stand in front of the flight home.
  const timed = first && !first.at && others.find((m) => m.day === first.day && m.at);
  return timed || first || open.at(-1);
}
/** "10:05", and whose clock that is when it is not the one at home. */
export function clockWords(at: string | undefined, tz: string | undefined, home: string): string {
  if (!at) return '';
  return tz && tz !== home && isValidTimezone(tz) ? `${at}, ${zoneName(tz)} time` : at;
}
export const zoneName = (tz: string) => (tz.split('/').at(-1) ?? tz).replaceAll('_', ' ');
export const howLong = (minutes: number) =>
  [
    minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '',
    minutes % 60 || minutes < 60 ? `${minutes % 60} min` : '',
  ]
    .filter(Boolean)
    .join(' ');

/** An address a map can open. Only the tap leaves the app. */
export function mapLink(place: string, agent = ''): string {
  const query = encodeURIComponent(place.trim());
  if (/iPhone|iPad|iPod|Macintosh/.test(agent)) return `https://maps.apple.com/?q=${query}`;
  if (/Android/.test(agent)) return `geo:0,0?q=${query}`;
  return `https://www.openstreetmap.org/search?query=${query}`;
}
export function webAddress(raw: string): string | undefined {
  const text = raw.trim();
  if (!text) return undefined;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : undefined;
  } catch {
    return undefined;
  }
}

// ---- Plans ----

export type DayEntry =
  | { type: 'booking'; id: string; at?: string; moment: Moment }
  | { type: 'plan'; id: string; at?: string; plan: Plan };
/**
 * One day in the order it happens. Plans keep the order somebody gave them, times stand in theirs,
 * and bookings go where their time belongs.
 */
export function dayOrder(t: Trip, day: Day, home: string, bookings = true): DayEntry[] {
  const plans = (t.plans ?? []).filter((p) => p.day === day);
  const timed = plans.filter((p) => p.at).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  const entries: DayEntry[] = plans.map((p) => {
    const plan = p.at ? (timed.shift() ?? p) : p;
    return { type: 'plan', id: plan.id, at: plan.at, plan };
  });
  for (const moment of bookings ? momentsOf(t, home).filter((m) => m.day === day) : []) {
    const clock = clockOf(moment);
    const later = clock
      ? entries.findIndex((e) => (e.type === 'plan' ? (e.at ?? '') : clockOf(e.moment)) > clock)
      : entries.findIndex((e) => e.type === 'plan' || !!clockOf(e.moment));
    const entry: DayEntry = { type: 'booking', id: moment.id, at: moment.at, moment };
    entries.splice(later < 0 ? entries.length : later, 0, entry);
  }
  return entries;
}
/** Every day of the trip, and days around it that something was booked for. */
export function daysOf(t: Trip, home: string, bookings = true): Day[] {
  const days = new Set(listDaysLocalDate(t.startDate, t.endDate).slice(0, 731));
  for (const p of t.plans ?? []) if (p.day) days.add(p.day);
  if (bookings) for (const m of momentsOf(t, home)) days.add(m.day);
  return [...days].sort();
}
export const ideasOf = (t: Trip) => (t.plans ?? []).filter((p) => !p.day);
/** Puts a plan on a day, or among the ideas, in front of another one or at the end. */
export function movePlan(
  plans: readonly Plan[],
  id: string,
  day: Day | undefined,
  before?: string,
): Plan[] {
  const plan = plans.find((p) => p.id === id);
  if (!plan || before === id) return [...plans];
  const { day: _, ...rest } = plan;
  const moved: Plan = day ? { ...rest, day } : rest;
  const others = plans.filter((p) => p.id !== id);
  const at = before ? others.findIndex((p) => p.id === before) : -1;
  return at < 0 ? [...others, moved] : [...others.slice(0, at), moved, ...others.slice(at)];
}

// ---- Packing ----

export const everythingElse = 'Everything else';
export interface Group {
  name: string;
  things: Known<Thing>[];
  packed: number;
  /** Without what is bought there. */
  of: number;
}
export function groupsOf(things: readonly Known<Thing>[]): Group[] {
  const names = [...new Set(things.map((t) => t.group?.trim() || everythingElse))];
  // What has no group goes last, wherever it was written down.
  names.sort((a, b) => Number(a === everythingElse) - Number(b === everythingElse));
  return names.map((name) => {
    const own = things.filter((t) => (t.group?.trim() || everythingElse) === name);
    const carried = own.filter((t) => !t.there);
    return {
      name,
      things: own,
      packed: carried.filter((t) => t.packed).length,
      of: carried.length,
    };
  });
}
/** "Papers done. 6 things left." */
export function packingWords(things: readonly Known<Thing>[]): string {
  if (!things.length) return 'Nothing on the list yet.';
  const groups = groupsOf(things);
  const left = groups.reduce((n, g) => n + g.of - g.packed, 0);
  const there = things.filter((t) => t.there && !t.packed).length;
  const buy = there ? ` ${count(there, 'thing')} to buy there.` : '';
  if (!left) return `Everything is packed.${buy}`;
  const done = groups.filter((g) => g.of && g.packed === g.of && g.name !== everythingElse);
  const words = done.length && done.length < 4 ? `${listed(done.map((g) => g.name))} done. ` : '';
  return `${words}${count(left, 'thing')} left.${buy}`;
}
export const packedShare = (things: readonly Thing[]) => {
  const carried = things.filter((t) => !t.there);
  return carried.length ? carried.filter((t) => t.packed).length / carried.length : 0;
};
/** Things of one person. An empty name means those for everybody. */
export const broughtBy = <T extends Thing>(things: readonly T[], who: string) =>
  things.filter((t) => (t.who ?? '') === who);

const plain = (label: string) => label.trim().toLocaleLowerCase();
/** "3 socks, charger" as things to pack. */
export function readThings(text: string): Pick<Thing, 'label' | 'n'>[] {
  return text
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [, before, first] = /^(\d{1,3})\s*[x×]?\s+(\p{L}.*)$/iu.exec(part) ?? [];
      const [, second, after] = /^(.*\p{L}.*?)\s*[x×]\s*(\d{1,3})$/iu.exec(part) ?? [];
      const n = Number(before ?? after ?? 0);
      const label = (first ?? second ?? part).slice(0, 80);
      return n > 1 ? { label, n } : { label };
    });
}
export interface Pack {
  id: string;
  name: string;
  things: Pick<Thing, 'label' | 'n' | 'group' | 'there'>[];
  /** What was written down after the last trip with it. */
  note?: string;
}
export const mostPacks = 20;
const mostThings = 150;
/** Takes a list of things into another trip: nothing packed, nobody's yet. */
export const asPack = (things: readonly Thing[]): Pack['things'] =>
  things.slice(0, mostThings).map(({ label, n, group, there }) => ({
    label,
    ...(n ? { n } : {}),
    ...(group ? { group } : {}),
    ...(there ? { there } : {}),
  }));
/** Adds what is not on the list yet. The same word twice stays one thing. */
export function addThings(
  packing: readonly Known<Thing>[],
  more: readonly (Omit<Thing, 'packed' | 'id'> & { id?: string })[],
  id: () => string,
): Known<Thing>[] {
  const next = [...packing];
  for (const thing of more) {
    if (!thing.label.trim()) continue;
    if (next.some((t) => plain(t.label) === plain(thing.label) && t.who === thing.who)) continue;
    next.push({ ...thing, label: thing.label.trim(), id: id(), packed: false });
  }
  return next;
}
/** The lists somebody made, from the settings of the module. Anything unreadable is left out. */
export function packsOf(settings: Record<string, unknown> | undefined): Pack[] {
  const { packs } = settings ?? {};
  if (!Array.isArray(packs)) return [];
  return packs.flatMap((p: Partial<Pack> | null) =>
    typeof p?.id === 'string' && typeof p.name === 'string' && Array.isArray(p.things)
      ? [
          {
            id: p.id,
            name: p.name,
            things: asPack(p.things.filter((t) => typeof t?.label === 'string') as Thing[]),
            ...(typeof p.note === 'string' && p.note ? { note: p.note } : {}),
          },
        ]
      : [],
  );
}
const grouped = (group: string, ...labels: string[]) => labels.map((label) => ({ label, group }));
/** Two lists to begin with. */
export const starters: Pack[] = [
  {
    id: 'weekend',
    name: 'Weekend Carry-On',
    things: [
      ...grouped('Papers', 'Passport / ID'),
      ...grouped('Things', 'Charger & cable', 'Water bottle'),
      ...grouped('Clothes', '2 outfits'),
      ...grouped('Washbag', 'Toiletries'),
    ],
  },
  {
    id: 'international',
    name: 'International Flight',
    things: [
      ...grouped('Papers', 'Passport & visa', 'Travel card & local cash'),
      ...grouped('Things', 'Universal adapter', 'Headphones'),
      ...grouped('Washbag', 'Medications'),
      ...grouped('Clothes', 'Rain layer'),
    ],
  },
];
/** The trips a list can be taken from again, the latest first. */
export const packedBefore = (trips: readonly Row[], trip: Row): Row[] =>
  trips
    .filter((r) => r.id !== trip.id && r.payload.packing.length > 0)
    .filter((r) => r.payload.startDate <= trip.payload.startDate)
    .sort((a, b) => b.payload.endDate.localeCompare(a.payload.endDate));

// ---- Papers ----

/** How long a paper still holds, seen from the end of the trip. */
export function paperWords(p: Paper, t: Trip, today: Day): { words: string; attention: boolean } {
  if (!p.until || !isValidLocalDate(p.until)) return { words: '', attention: false };
  const until = longDay(p.until);
  if (p.until < today) return { words: `Ran out on ${until}`, attention: true };
  if (p.until < t.endDate)
    return { words: `Runs out on ${until}, before you are back`, attention: true };
  if (t.endDate >= today && p.until < addMonthsLocalDate(t.endDate, 6))
    return {
      words: `Valid until ${until}. That is less than six months after this trip, and some countries ask for more`,
      attention: true,
    };
  return { words: `Valid until ${until}`, attention: false };
}

// ---- Money ----

export interface Costs {
  currency: string;
  budget?: number;
  /** Booked but not paid yet. */
  planned: number;
  /** Known only where the viewer may see the money of this space. */
  spent?: number;
  /** Amounts in other currencies. They are named and never added up. */
  others: { currency: string; planned: number; spent: number }[];
  /** Prices of all bookings by kind, in the currency of the budget. */
  kinds: { kind: Kind; label: string; minor: number }[];
}
/** What a trip costs. `facts` are the answers of Money. Without any there is no word about it. */
export function costsOf(t: Trip, facts: readonly Fact[] = [], bookings = true): Costs {
  const told = facts.find((f) => f.pluginId === 'money' && f.currency)?.currency;
  // Without a budget the numbers are easiest to read in the currency Money keeps them in.
  const currency = t.budgetCurrency ?? (t.budget === undefined && told ? told : t.currency);
  const planned = new Map<string, number>();
  const spent = new Map<string, number>();
  const byKind = new Map<Kind, number>();
  const put = <K>(map: Map<K, number>, key: K, n: number) => map.set(key, (map.get(key) ?? 0) + n);
  for (const b of bookings ? t.bookings : []) {
    if (b.minor === undefined) continue;
    const own = b.currency ?? t.currency;
    if (!b.paid) put(planned, own, b.minor);
    if (own === currency) put(byKind, kindOf(b), b.minor);
  }
  for (const f of facts)
    if (f.pluginId === 'money' && f.minorUnits !== undefined && f.currency)
      put(spent, f.currency, f.minorUnits);
  const others = [...new Set([...planned.keys(), ...spent.keys()])]
    .filter((c) => c !== currency)
    .map((c) => ({ currency: c, planned: planned.get(c) ?? 0, spent: spent.get(c) ?? 0 }));
  return {
    currency,
    budget: t.budget,
    planned: planned.get(currency) ?? 0,
    spent: spent.has(currency) ? spent.get(currency) : undefined,
    others,
    kinds: kinds.flatMap((kind) => {
      const minor = byKind.get(kind);
      return minor ? [{ kind, label: several[kind], minor }] : [];
    }),
  };
}
/** The finding above the bar. Nothing to say is an empty text. */
export function costWords(c: Costs, cash: (minor: number, currency: string) => string): string {
  const say = (n: number) => cash(n, c.currency);
  // What is left can only be said by someone who sees what was spent.
  if (c.spent === undefined) {
    if (c.budget === undefined) return c.planned ? `${say(c.planned)} planned in bookings.` : '';
    if (!c.planned) return `${say(c.budget)} set aside.`;
    const more = c.planned - c.budget;
    return `${say(c.planned)} of ${say(c.budget)} planned in bookings${more > 0 ? `, ${say(more)} more than set aside` : ''}.`;
  }
  const first = `${say(c.spent)} spent${c.planned ? ` and ${say(c.planned)} still planned` : ''}`;
  if (c.budget === undefined) return `${first}.`;
  const left = c.budget - c.spent - c.planned;
  const rest = left >= 0 ? `${say(left)} left` : `${say(-left)} more than set aside`;
  return `${first} of ${say(c.budget)}. ${rest}.`;
}

// ---- Diary ----

export const lineOf = (t: Trip, day: Day, by: string) =>
  t.lines?.find((l) => l.day === day && l.by === by);
/** Writes or changes one person's line of a day. An empty one goes away. */
export function withLine(
  t: Trip,
  day: Day,
  by: string,
  text: string,
  id: () => string,
): Line[] | undefined {
  const lines = t.lines ?? [];
  const old = lineOf(t, day, by);
  const words = text.trim();
  if (!words) return lines.filter((l) => l !== old);
  if (old) return lines.map((l) => (l === old ? { ...l, text: words } : l));
  return [...lines, { id: id(), day, by, text: words }];
}

// ---- Years ----

/** Someone took this trip back into planning, so its days did not happen that way. */
const putOff = (t: Trip) => !!t.phaseSet && t.phase === 'Planning';
/** Nights slept away from home, each on the evening it began. Two trips at once are one night. */
export function nightsAway(trips: readonly Row[], from: Day, to: Day): Map<Day, number> {
  const nights = new Map<Day, number>();
  for (const { payload: t } of trips) {
    if (putOff(t)) continue;
    const first = t.startDate > from ? t.startDate : from;
    const last = t.endDate <= to ? add(t.endDate, -1) : to;
    for (const night of first <= last ? listDaysLocalDate(first, last) : []) nights.set(night, 1);
  }
  return new Map([...nights].sort(([a], [b]) => a.localeCompare(b)));
}
export interface Year {
  year: string;
  trips: Row[];
  nights: number;
}
/** Trips by the year they began, the newest first. Nights count in the year they were slept. */
export function yearsOf(trips: readonly Row[], today: Day): Year[] {
  const years = [...new Set(trips.map((r) => r.payload.startDate.slice(0, 4)))];
  return years
    .sort((a, b) => b.localeCompare(a))
    .map((year) => {
      const [until = today] = [add(today, -1), `${year}-12-31` as Day].sort();
      return {
        year,
        trips: trips
          .filter((r) => r.payload.startDate.startsWith(year))
          .sort((a, b) => b.payload.startDate.localeCompare(a.payload.startDate)),
        nights: nightsAway(trips, `${year}-01-01` as Day, until).size,
      };
    });
}
