import { instantOf, minutesBetween } from '@shared/calendar/zones';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getUserTimezone,
  listDaysLocalDate as listDays,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { mean, median, type Usual, usual } from '@shared/stats';

// ---- What a day holds ----

export const recoveries = ['Rest & Recover', 'Light', 'Steady', 'Strong'] as const;
export type Recovery = (typeof recoveries)[number];
export interface Move {
  id: string;
  kind: string;
  /** Zero when only a distance is known. */
  mins: number;
  metres?: number;
  /** 1 easy, 2 steady, 3 hard. */
  effort?: number;
}
/** Whole numbers: kilograms in hundredths, degrees Celsius in tenths. */
export interface Measures {
  kg100?: number;
  pulse?: number;
  sys?: number;
  dia?: number;
  temp10?: number;
}
export interface Lift {
  x: string;
  /** A list inside a list cannot be stored, so every set has names for its two numbers. */
  sets: { reps: number; kg10: number }[];
}
/**
 * One day as it is stored, in `bodyRollups/{YYYY-MM}`. A field nobody touched is absent. The first
 * seven are what earlier versions wrote, always all of them, with defaults for what nobody had said.
 */
export interface Mark {
  sleepHours?: number;
  moveMins?: number;
  moveType?: string;
  water?: number;
  recovery?: Recovery;
  factors?: string[];
  note?: string;
  /** Times of day, "HH:MM". The night belongs to the day it ends on. */
  bed?: string;
  up?: string;
  /** 1 to 5. */
  quality?: number;
  woke?: number;
  nap?: number;
  moves?: Move[];
  ml?: number;
  m?: Measures;
  /** Symptoms of one's own, 1 to 3. */
  sym?: Record<string, number>;
  /** When each care item was taken, by its id. */
  meds?: Record<string, string[]>;
  lifts?: Lift[];
  /** 0 spotting, 1 light, 2 medium, 3 heavy. */
  flow?: number;
}
type Named<T> = { [K in keyof T]?: T[K] | null };
/** Only what changed. Null takes a field away. */
export type Patch = Omit<Named<Mark>, 'm' | 'sym' | 'meds'> & {
  m?: Named<Measures>;
  sym?: Record<string, number | null>;
  meds?: Record<string, string[] | null>;
};
export interface BodyMonth extends BaseDocument {
  marks: Record<string, Mark>;
}

const glass = 250;
const glassesOf = (ml: number) => (ml > 0 ? Math.max(1, Math.round(ml / glass)) : 0);
const total = (moves: readonly Move[]) => moves.reduce((sum, m) => sum + m.mins, 0);

/** A day as a person would tell it. What is not known is null or empty, never zero. */
export interface Noted {
  /** Minutes from falling asleep to getting up. */
  slept: number | null;
  bed: string | null;
  up: string | null;
  quality: number | null;
  woke: number | null;
  nap: number | null;
  moves: Move[];
  moved: number;
  /** Someone said that this was a day of rest. */
  rest: boolean;
  ml: number | null;
  recovery: Recovery | null;
  factors: string[];
  sym: Record<string, number>;
  note: string;
  m: Measures;
  meds: Record<string, string[]>;
  lifts: Lift[];
  flow: number | null;
}
const always = [
  'sleepHours',
  'moveMins',
  'moveType',
  'water',
  'recovery',
  'factors',
  'note',
] as const;
/** What earlier versions wrote by themselves cannot be told from a choice when nothing else was one. */
function doubts(raw: Mark) {
  const byItself =
    always.every((name) => raw[name] !== undefined) && !raw.factors?.length && !raw.note;
  const rest = raw.moveType === 'Rest';
  return {
    steady: byItself && raw.recovery === 'Steady' && rest,
    rest: byItself && rest && raw.recovery === 'Steady',
  };
}
const some = (n: number | null | undefined) => (typeof n === 'number' && n > 0 ? n : null);
const known = <T extends object>(map: T | undefined) =>
  Object.fromEntries(Object.entries(map ?? {}).filter(([, v]) => v !== null)) as T;
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
export const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export function timeOf(minute: number) {
  const m = ((Math.round(minute) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** An earlier version may have changed the sum it knows. Then the sum is right and the list is not. */
function movesOf(raw: Mark): Move[] {
  const moves = raw.moves ?? [];
  const mins = raw.moveMins ?? total(moves);
  const more = mins - total(moves);
  if (more === 0) return moves;
  // "Rest" beside minutes was only the default.
  const kind = raw.moveType && raw.moveType !== 'Rest' ? raw.moveType : '';
  if (more < 0) return mins > 0 ? [{ id: 'old', kind, mins }] : [];
  const id = moves.some((m) => m.id === 'old') ? `old${moves.length}` : 'old';
  return [...moves, { id, kind, mins: more }];
}
export function read(raw: Mark = {}): Noted {
  const doubt = doubts(raw);
  const slept = some(raw.sleepHours) && Math.round((raw.sleepHours ?? 0) * 60);
  const [bed, up] = [raw.bed ?? '', raw.up ?? ''];
  const timed = clock.test(bed) && clock.test(up);
  const lasted = timed ? (minuteOf(up) - minuteOf(bed) + 1440) % 1440 : 0;
  // An hour is lost or won when the clocks change. More than that was changed by an earlier version.
  const fits = timed && slept !== null && Math.abs(lasted - slept) <= 75;
  const moves = movesOf(raw);
  const water = raw.water ?? 0;
  // Glasses added by an earlier version count on top of the millilitres it does not know.
  const ml = raw.ml === undefined ? water * glass : raw.ml + (water - glassesOf(raw.ml)) * glass;
  return {
    slept,
    bed: fits ? bed : null,
    up: fits ? up : null,
    quality: some(raw.quality),
    woke: raw.woke ?? null,
    nap: some(raw.nap),
    moves,
    moved: total(moves),
    rest: raw.moveType === 'Rest' && !doubt.rest && !moves.length,
    ml: some(ml),
    recovery: raw.recovery && !doubt.steady ? raw.recovery : null,
    factors: raw.factors ?? [],
    sym: known(raw.sym),
    note: raw.note ?? '',
    m: known(raw.m),
    meds: known(raw.meds),
    lifts: raw.lifts ?? [],
    flow: raw.flow ?? null,
  };
}
const filled = (map: object) => Object.keys(map).length > 0;
export const isNoted = (d: Noted) =>
  d.slept !== null ||
  d.quality !== null ||
  d.woke !== null ||
  d.nap !== null ||
  d.moves.length > 0 ||
  d.rest ||
  d.ml !== null ||
  d.recovery !== null ||
  d.factors.length > 0 ||
  filled(d.sym) ||
  !!d.note ||
  filled(d.m) ||
  Object.values(d.meds).some((t) => t.length > 0) ||
  d.lifts.length > 0 ||
  d.flow !== null;

// ---- Changing one thing ----

/** Real minutes from bed to getting up, also over the night the clocks change. */
export function night(day: Day, bed: string, up: string, tz = getUserTimezone()) {
  if (!clock.test(bed) || !clock.test(up) || bed === up) return null;
  const from = instantOf(bed > up ? add(day, -1) : day, bed, tz);
  return minutesBetween(from, instantOf(day, up, tz));
}
const inHours = (minutes: number) => Math.round((minutes * 100) / 60) / 100;
export function sleepPatch(
  day: Day,
  what: { bed: string; up: string } | { minutes: number | null },
  tz?: string,
): Patch | null {
  if ('minutes' in what) {
    const { minutes } = what;
    // A length alone takes the place of times that no longer fit it.
    if (!minutes) return { sleepHours: null, bed: null, up: null };
    if (minutes > 1440) return null;
    return { sleepHours: inHours(minutes), bed: null, up: null };
  }
  const minutes = night(day, what.bed, what.up, tz);
  return minutes && minutes > 0
    ? { sleepHours: inHours(minutes), bed: what.bed, up: what.up }
    : null;
}
export function waterPatch(ml: number): Patch {
  const now = Math.max(0, Math.min(20_000, Math.round(ml)));
  return now ? { ml: now, water: glassesOf(now) } : { ml: null, water: null };
}
/** The list goes as a whole, with the two sums that earlier versions read. */
export function movePatch(moves: readonly Move[]): Patch {
  const [first, ...rest] = moves;
  if (!first) return { moves: null, moveMins: null, moveType: null };
  const longest = rest.reduce((a, b) => (b.mins > a.mins ? b : a), first);
  return { moves: [...moves], moveMins: total(moves), moveType: longest.kind || 'Rest' };
}
/**
 * A choice on a day an earlier version filled with defaults. Its empty fields go, or the choice could
 * still not be told from one of them.
 */
export function choicePatch(raw: Mark = {}, choice: Pick<Patch, 'recovery' | 'moveType'>): Patch {
  const doubt = doubts(raw);
  if (!doubt.steady && !doubt.rest) return choice;
  return {
    note: null,
    factors: null,
    ...(raw.sleepHours ? {} : { sleepHours: null }),
    ...(raw.water ? {} : { water: null }),
    ...(raw.moveMins ? {} : { moveMins: null }),
    ...('recovery' in choice ? { moveType: null } : { recovery: null }),
    ...choice,
  };
}
/** The way back: what the fields of a patch held before it. */
export function undoing(raw: Mark = {}, patch: Patch): Patch {
  const back: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(patch)) {
    const was = Reflect.get(raw, name) as unknown;
    back[name] =
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(
            Object.keys(value).map((k) => [k, (was as Record<string, unknown>)?.[k] ?? null]),
          )
        : (was ?? null);
  }
  return back as Patch;
}

// ---- What is usual ----

/**
 * The way back some time later. A list or the water may hold something newer by then, so only what
 * the patch added goes and only what it took away returns.
 */
export function takingBack(now: Mark = {}, before: Mark = {}, patch: Patch): Patch {
  const back = undoing(before, patch) as Record<string, unknown>;
  const list = (from: object, name: string) => {
    const value = Reflect.get(from, name) as unknown;
    return Array.isArray(value) ? value : [];
  };
  const same = (a: unknown) => (b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  /** Undefined when nothing came in between, so the old list returns exactly as it was. */
  const mend = (is: object, was: object, made: object, name: string) => {
    const [here, gave, set] = [list(is, name), list(was, name), list(made, name)];
    if (same(here)(set)) return undefined;
    const kept = here.filter((x) => !set.some(same(x)) || gave.some(same(x)));
    return [...kept, ...gave.filter((x) => !set.some(same(x)) && !kept.some(same(x)))];
  };
  for (const name of ['factors', 'lifts', 'moves'] as const) {
    if (!(name in patch)) continue;
    const next = mend(
      { ...now, moves: read(now).moves },
      { ...before, moves: read(before).moves },
      patch,
      name,
    );
    if (!next) continue;
    if (name === 'moves') Object.assign(back, movePatch(next as Move[]));
    else back[name] = next.length ? next : null;
  }
  if (patch.ml !== undefined && now.ml !== (patch.ml ?? undefined))
    Object.assign(back, waterPatch((read(now).ml ?? 0) - (patch.ml ?? 0) + (read(before).ml ?? 0)));
  if (patch.meds) {
    const meds = { ...(back.meds as Record<string, unknown>) };
    for (const id of Object.keys(patch.meds)) {
      const next = mend(now.meds ?? {}, before.meds ?? {}, patch.meds, id);
      if (next) meds[id] = next.length ? next : null;
    }
    back.meds = meds;
  }
  return back as Patch;
}

export type Days = ReadonlyMap<Day, Noted>;
export const reach = 28;
/** Fewer days say more about chance than about a person. */
export const enough = 7;
export const before = (day: Day, length = reach) => listDays(add(day, -length), add(day, -1));

const numbers = (days: Days, of: readonly Day[], get: (d: Noted) => number | null) =>
  of.flatMap((d) => {
    const noted = days.get(d);
    const value = noted ? get(noted) : null;
    return value === null ? [] : [value];
  });
/** The middle half of the days before this one. Null while there are too few. */
export function usualOf(days: Days, day: Day, get: (d: Noted) => number | null): Usual | null {
  const found = usual(numbers(days, before(day), get));
  return found && found.n >= enough ? found : null;
}
/** The middle time of day. Counted from noon, so times around midnight stay together. */
export function middleTime(times: readonly string[]) {
  const mid = median(times.map((t) => (minuteOf(t) + 720) % 1440));
  return mid === null ? null : timeOf(Math.round(mid / 5) * 5 + 720);
}
/** When someone usually goes to bed and gets up, from the nights with both times. */
export function usualNight(days: Days, day: Day) {
  const nights = before(day).flatMap((d) => {
    const n = days.get(d);
    return n?.bed && n.up ? [{ bed: n.bed, up: n.up }] : [];
  });
  const bed = middleTime(nights.map((n) => n.bed));
  const up = middleTime(nights.map((n) => n.up));
  return bed && up ? { bed, up, n: nights.length } : null;
}
/** Later is positive. Never more than half a day either way. */
export const shift = (from: string, to: string) =>
  ((minuteOf(to) - minuteOf(from) + 720 + 1440) % 1440) - 720;

/** A middle value on each side of a factor, and how many days stand behind it. */
export interface Side {
  mid: number;
  n: number;
}
export const least = 5;
/**
 * Days with something and days without it. `after` compares the day that follows, for sleep: the
 * night after a day is noted on the next one. Days without any record count on neither side.
 */
export function apart(
  days: Days,
  range: readonly Day[],
  has: (d: Noted) => boolean,
  get: (d: Noted) => number | null,
  after = 0,
) {
  const found: { with: number[]; without: number[] } = { with: [], without: [] };
  for (const day of range) {
    const noted = days.get(day);
    const seen = days.get(add(day, after));
    const value = seen ? get(seen) : null;
    if (!noted || !isNoted(noted) || value === null) continue;
    found[has(noted) ? 'with' : 'without'].push(value);
  }
  return found;
}
/** Null while either side has too few days to say anything. */
export function sides(...given: Parameters<typeof apart>): { with: Side; without: Side } | null {
  const found = apart(...given);
  const [yes, no] = [median(found.with), median(found.without)];
  if (yes === null || no === null) return null;
  if (found.with.length < least || found.without.length < least) return null;
  return {
    with: { mid: yes, n: found.with.length },
    without: { mid: no, n: found.without.length },
  };
}
export const hasNamed = (name: string) => (d: Noted) => d.factors.includes(name) || !!d.sym[name];

/** The average of the seven days up to each one, for a value that jumps from day to day. */
export function averages(days: Days, range: readonly Day[], get: (d: Noted) => number | null) {
  return range.map((day) => {
    const value = mean(numbers(days, listDays(add(day, -6), day), get));
    return value === null ? null : Math.round(value);
  });
}

export interface Kind {
  kind: string;
  mins: number[];
}
/** Minutes for each day by kind. The three with most minutes keep their names, the rest is one. */
export function byKind(days: Days, groups: readonly (readonly Day[])[]): Kind[] {
  const found = new Map<string, number[]>();
  groups.forEach((group, i) => {
    for (const day of group)
      for (const { kind, mins } of days.get(day)?.moves ?? []) {
        const name = kind || 'Movement';
        const row = found.get(name) ?? groups.map(() => 0);
        row[i] = (row[i] ?? 0) + mins;
        found.set(name, row);
      }
  });
  const all = [...found]
    .map(([kind, mins]) => ({ kind, mins }))
    .filter((k) => k.mins.some(Boolean))
    .sort((a, b) => sumOf(b.mins) - sumOf(a.mins));
  if (all.length <= 4) return all;
  const rest = all.slice(3);
  return [
    ...all.slice(0, 3),
    { kind: 'Other', mins: groups.map((_, i) => sumOf(rest.map((k) => k.mins[i] ?? 0))) },
  ];
}
const sumOf = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

// ---- Care and medicine ----

export interface Exercise {
  id: string;
  name: string;
  sets: number;
  reps: number;
  kg10?: number;
}
export interface Care {
  kind: 'workout' | 'care';
  title: string;
  category: string;
  targetMins: number;
  body: string;
  tags: string[];
  links: [];
  activity: Record<string, number>;
  areaId?: string;
  soon?: string;
  /** When it is planned, "HH:MM". */
  times?: string[];
  /** 0 is Sunday. Every day when absent. */
  days?: number[];
  /** How many were there when they were last counted, and how many a planned day needs. */
  left?: number;
  perDay?: number;
  /** The day they no longer last for. */
  refillAt?: string;
  moves?: Exercise[];
}
const weekday = (day: Day) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const planned = ({ days }: Pick<Care, 'days'>, day: Day) =>
  !days?.length || days.includes(weekday(day));

export interface Dose {
  /** The time that was planned, or null for "some time today". */
  at: string | null;
  /** Empty when it was noted later, without a time. */
  taken: string | null;
}
/** Each time it was taken goes to the planned time nearest to it. What was extra comes last. */
export function doses(item: Pick<Care, 'times' | 'days'>, taken: readonly string[], day: Day) {
  const times = planned(item, day) ? [...(item.times ?? [])].sort() : [];
  const slots: Dose[] = (times.length ? times : planned(item, day) ? [null] : []).map((at) => ({
    at,
    taken: null,
  }));
  const extra: Dose[] = [];
  // What has a time finds its place first.
  for (const time of [...taken].sort().sort((a, b) => Number(!a) - Number(!b))) {
    const free = slots.filter((s) => s.taken === null);
    const near = (s: Dose) => (s.at && time ? Math.abs(minuteOf(s.at) - minuteOf(time)) : 0);
    const [slot] = free.sort((a, b) => near(a) - near(b));
    if (slot) slot.taken = time;
    else extra.push({ at: null, taken: time });
  }
  return [...slots, ...extra];
}
/** The first planned day there is not enough for. Null without a count, or when it is far away. */
export function runsOut(
  { left, perDay, days, times }: Pick<Care, 'left' | 'perDay' | 'days' | 'times'>,
  from: Day,
): Day | null {
  if (left === undefined) return null;
  const need = perDay || times?.length || 1;
  let enoughFor = Math.floor(left / need);
  for (let i = 0; i < 1000; i++) {
    const day = add(from, i);
    if (!planned({ days }, day)) continue;
    if (enoughFor-- <= 0) return day;
  }
  return null;
}
/** About how many are there now, if they were taken as planned. */
export function leftNow(item: Care, today: Day) {
  const { refillAt, left } = item;
  if (left === undefined || !refillAt) return null;
  if (refillAt <= today) return 0;
  const need = item.perDay || item.times?.length || 1;
  const ahead = listDays(today, add(refillAt as Day, -1)).filter((d) => planned(item, d));
  return Math.min(left, ahead.length * need);
}

// ---- Workouts ----

/** What was lifted the last time, for the fields beside the next set. */
export function lastSets(days: Days, name: string, until: Day) {
  const same = (x: string) => x.trim().toLowerCase() === name.trim().toLowerCase();
  const found = [...days]
    .filter(([day]) => day < until)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .flatMap(([day, d]) => d.lifts.filter((l) => same(l.x)).map((l) => ({ day, sets: l.sets })));
  return found[0] ?? null;
}

/** A workout that was finished carries the routine it came from in the id of its movement. */
export const fromRoutine = (routine: string, entry: string) => `${routine}.${entry}`;
/** The last day a routine was done, also when an earlier version kept that on the routine. */
export function lastDone(days: Days, id: string, item: Pick<Care, 'activity'>, until: Day) {
  const own = [...days]
    .filter(([, d]) => d.moves.some((m) => m.id.startsWith(`${id}.`)))
    .map(([day]) => day);
  const old = Object.keys(item.activity).filter((d) => item.activity[d]) as Day[];
  return (
    [...own, ...old]
      .filter((d) => d <= until)
      .sort()
      .at(-1) ?? null
  );
}

// ---- Cycle ----

const pause = 7;
/**
 * Where each bleeding began and how long until the next one began. Nothing is ever predicted. One
 * that was under way when the days since `since` begin has an unknown beginning, so it is left out.
 */
export function cycles(days: Days, since?: Day) {
  const bled = [...days].flatMap(([day, d]) => ((d.flow ?? 0) > 0 ? [day] : [])).sort();
  const starts: { start: Day; last: Day; days: number }[] = [];
  for (const day of bled) {
    const now = starts.at(-1);
    if (now && diff(now.last, day) <= pause) {
      now.last = day;
      now.days++;
    } else starts.push({ start: day, last: day, days: 1 });
  }
  const sure = starts.filter(({ start }) => !since || diff(since, start) > pause);
  return sure.map(({ start, days: count }, i) => {
    const next = sure[i + 1];
    return { start, days: count, length: next ? diff(start, next.start) : null };
  });
}
