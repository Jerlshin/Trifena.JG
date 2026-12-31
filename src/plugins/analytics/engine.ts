import type { DigestLine } from '@core/insights/digest';
import { overall } from '@core/plugins/live';
import type { DateRange, NormalizedKPI, NormalizedTimeSeries } from '@core/plugins/types';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  listDaysLocalDate as listDays,
  getWeekStartLocalDate as weekOf,
} from '@shared/dates/localDate';
import { quantile as at, type Usual, usual } from '@shared/stats';

export const spans = ['7 days', '30 days', '90 days', 'This year', 'Custom'] as const;
export type Span = (typeof spans)[number];
export function rangeFor(span: Span, today: Day, custom?: DateRange): DateRange {
  if (span === 'Custom' && custom) return custom;
  if (span === 'This year') return { startDate: `${today.slice(0, 4)}-01-01`, endDate: today };
  const length = span === '7 days' ? 7 : span === '90 days' ? 90 : 30;
  return { startDate: addDays(today, 1 - length), endDate: today };
}
export function daysOf(r: DateRange): Day[] {
  return listDays(assertLocalDate(r.startDate), assertLocalDate(r.endDate));
}
/** The stretch of equal length just before a range, for a fair comparison. */
export function before(r: DateRange): DateRange {
  const start = assertLocalDate(r.startDate);
  const length = diff(start, assertLocalDate(r.endDate)) + 1;
  return { startDate: addDays(start, -length), endDate: addDays(start, -1) };
}
/**
 * One value per day. A total counts silent days as zero, but only from the first day the module was
 * used. An average leaves them out: a day without a check-in is unknown, not a bad day.
 */
export function daily(series: NormalizedTimeSeries, days: Day[]): (number | null)[] {
  const values = new Map(series.points.map((p) => [p.date, p.value]));
  const first = [...values.keys()].sort()[0] ?? '9999';
  return days.map((day) => {
    const value = values.get(day);
    if (value !== undefined) return value;
    return series.aggregation === 'sum' && day >= first ? 0 : null;
  });
}
export const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
/** One number for a stretch of days. Counts add up, a level is where it stands, the rest is averaged. */
export function total(series: NormalizedTimeSeries) {
  const { aggregation, points } = series;
  if (aggregation === 'sum') return overall(series);
  if (aggregation === 'last') return points.at(-1)?.value ?? 0;
  return mean(points.map((p) => p.value));
}
export type WeekStart = 'monday' | 'sunday';
/** Weeks for long ranges, days for short ones, so a chart never becomes a comb. */
export function buckets(series: NormalizedTimeSeries, days: Day[], weekStart?: WeekStart) {
  const values = daily(series, days);
  if (days.length <= 31) return { labels: days, values };
  const groups = new Map<Day, number[]>();
  days.forEach((day, i) => {
    const week = weekOf(day, weekStart);
    const row = groups.get(week) ?? [];
    const value = values[i];
    if (value !== null && value !== undefined) row.push(value);
    groups.set(week, row);
  });
  return {
    labels: [...groups.keys()],
    values: [...groups.values()].map((row) =>
      !row.length
        ? null
        : series.aggregation === 'sum'
          ? row.reduce((a, b) => a + b, 0)
          : mean(row),
    ),
  };
}

/** The smallest number of shared days before a comparison is attempted at all. */
export const enoughDays = 14;
function ranks(values: number[]) {
  const order = values.map((value, i) => ({ value, i })).sort((a, b) => a.value - b.value);
  const result = new Array<number>(values.length).fill(0);
  for (let i = 0; i < order.length; ) {
    let end = i;
    while (order[end + 1]?.value === order[i]?.value) end++;
    for (let j = i; j <= end; j++) {
      const at = order[j]?.i;
      if (at !== undefined) result[at] = (i + end) / 2;
    }
    i = end + 1;
  }
  return result;
}
export function correlation(a: number[], b: number[]) {
  const ma = mean(a);
  const mb = mean(b);
  let top = 0;
  let sa = 0;
  let sb = 0;
  a.forEach((x, i) => {
    const y = b[i] ?? 0;
    top += (x - ma) * (y - mb);
    sa += (x - ma) ** 2;
    sb += (y - mb) ** 2;
  });
  return sa > 0 && sb > 0 ? top / Math.sqrt(sa * sb) : null;
}
/** Inverse of the normal distribution (Acklam's approximation, good to nine digits). */
export function quantile(p: number): number {
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716,
    2.506628277459239,
  ];
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972,
    -13.28068155288572,
  ];
  const c = [
    -0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734,
    4.374664141464968, 2.938163982698783,
  ];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const poly = (k: number[], x: number) => k.reduce((sum, v) => sum * x + v, 0);
  if (p > 0.97575) return -quantile(1 - p);
  if (p < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p));
    return poly(c, q) / poly([...d, 1], q);
  }
  const q = p - 0.5;
  const r = q * q;
  return (poly(a, r) * q) / poly([...b, 1], r);
}
export interface Link {
  a: NormalizedTimeSeries;
  b: NormalizedTimeSeries;
  /** 1 compares a day with the following day. */
  lag: 0 | 1;
  days: number;
  r: number;
  low: number;
  high: number;
  /** Average of b on days when a was above its middle value, and on the rest. */
  more: number;
  less: number;
  /** `below`: a is at its highest on most days, so the days it fell short stand against the rest. */
  split: 'above' | 'below';
  strength: 'slight' | 'moderate' | 'strong';
}
export interface Findings {
  links: Link[];
  compared: number;
  /** Pairs left out because there are too few days, or nothing varies. */
  waiting: number;
}
function pair(a: (number | null)[], b: (number | null)[], lag: number) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i + lag < a.length; i++) {
    const x = a[i];
    const y = b[i + lag];
    if (typeof x === 'number' && typeof y === 'number') {
      xs.push(x);
      ys.push(y);
    }
  }
  return { xs, ys };
}
/** A yes-or-no pattern needs a few days on each side before it means anything. */
export const fewest = 5;
function varies(values: number[]) {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return values.length - Math.max(0, ...counts.values()) >= fewest;
}
/**
 * Compares modules with each other and reports only what is unlikely to be chance.
 *
 * Ranks are compared rather than raw values, so one expensive day cannot create a pattern. Days next
 * to each other resemble each other, so the sample is counted as smaller than it looks. The more
 * pairs are tried, the more certain each one has to be.
 */
export function* comparing(
  all: NormalizedTimeSeries[],
  days: Day[],
  /** A question somebody asked may also be about two measures of one room. */
  asked = false,
): Generator<void, Findings> {
  const series = all
    .filter((s) => asked || s.correlatable)
    .map((s) => ({ s, values: daily(s, days) }));
  const tests: {
    a: NormalizedTimeSeries;
    b: NormalizedTimeSeries;
    lag: 0 | 1;
    xs: number[];
    ys: number[];
  }[] = [];
  let waiting = 0;
  for (const [i, one] of series.entries())
    for (const two of series.slice(i + 1)) {
      if (!asked && one.s.pluginId === two.s.pluginId) continue;
      yield;
      const usable = [
        { from: one, to: two, lag: 0 as const },
        { from: one, to: two, lag: 1 as const },
        { from: two, to: one, lag: 1 as const },
      ]
        .map((c) => ({
          a: c.from.s,
          b: c.to.s,
          lag: c.lag,
          ...pair(c.from.values, c.to.values, c.lag),
        }))
        .filter((c) => c.xs.length >= enoughDays && varies(c.xs) && varies(c.ys));
      if (usable.length) tests.push(...usable);
      else waiting++;
    }
  // Every pair is looked at three ways, and all of them count, also where one had too few days.
  const critical = tests.length ? at95(tests.length) : 0;
  const links: Link[] = [];
  for (const { a, b, lag, xs, ys } of tests) {
    yield;
    const found = measure(xs, ys, critical);
    if (!found || (found.low <= 0 && found.high >= 0) || Math.abs(found.r) < 0.25) continue;
    const halves = halved(xs, ys);
    if (!halves) continue;
    const size = Math.abs(found.r);
    links.push({
      a,
      b,
      lag,
      days: xs.length,
      ...found,
      ...halves,
      strength: size >= 0.6 ? 'strong' : size >= 0.4 ? 'moderate' : 'slight',
    });
  }
  // One pair can show up on the same day and the next. The clearer of the two speaks for both.
  const best = new Map<string, Link>();
  for (const link of links) {
    const key = pairKey(link.a.seriesId, link.b.seriesId);
    const known = best.get(key);
    if (!known || Math.abs(link.r) > Math.abs(known.r)) best.set(key, link);
  }
  return {
    links: [...best.values()].sort((p, q) => Math.abs(q.r) - Math.abs(p.r)),
    compared: tests.length,
    waiting,
  };
}
export const pairKey = (a: string, b: string) => [a, b].sort().join(' ');
/** How far out a result has to be, when this many are tried and at most one in twenty may be chance. */
const at95 = (tests: number) => quantile(1 - 0.05 / (2 * tests));
function measure(xs: number[], ys: number[], critical: number) {
  const rx = ranks(xs);
  const ry = ranks(ys);
  const r = correlation(rx, ry);
  if (r === null) return null;
  const drift =
    (correlation(rx.slice(1), rx.slice(0, -1)) ?? 0) *
    (correlation(ry.slice(1), ry.slice(0, -1)) ?? 0);
  const size = xs.length * (drift > 0 ? (1 - drift) / (1 + drift) : 1);
  if (size < 8) return null;
  const z = Math.atanh(Math.max(-0.999, Math.min(0.999, r)));
  const margin = (critical * 1.03) / Math.sqrt(size - 3);
  return { r, low: Math.tanh(z - margin), high: Math.tanh(z + margin) };
}
function halved(xs: number[], ys: number[]) {
  const middle = [...xs].sort((p, q) => p - q)[Math.floor((xs.length - 1) / 2)] ?? 0;
  const above = xs.some((x) => x > middle);
  // A habit kept nearly every day has nothing above its middle. The days without it do the telling.
  const isMore = (x: number) => (above ? x > middle : x >= middle);
  const more = ys.filter((_, i) => isMore(xs[i] ?? 0));
  const less = ys.filter((_, i) => !isMore(xs[i] ?? 0));
  if (!more.length || !less.length) return null;
  return {
    more: mean(more),
    less: mean(less),
    split: above ? ('above' as const) : ('below' as const),
  };
}
export function compare(all: NormalizedTimeSeries[], days: Day[], asked = false): Findings {
  const steps = comparing(all, days, asked);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

// ---- One question ----

export interface Seen {
  day: Day;
  r: number;
  low: number;
  high: number;
  n: number;
}
export type Verdict = 'seen' | 'unseen' | 'waiting';
export interface Answer {
  state: Verdict;
  /** Days on which both were known. */
  days: number;
  link?: Link;
  seen?: Omit<Seen, 'day'>;
}
/**
 * Two measures and nothing else, so three comparisons are made instead of hundreds, and a much
 * weaker link is enough. Whether it was seen is still only said when chance is unlikely.
 */
export function answer(a: NormalizedTimeSeries, b: NormalizedTimeSeries, days: Day[]): Answer {
  const values = [daily(a, days), daily(b, days)] as const;
  const { xs, ys } = pair(...values, 0);
  const found = compare([a, b], days, true);
  if (!found.compared) return { state: 'waiting', days: xs.length };
  const [link] = found.links;
  if (link)
    return {
      state: 'seen',
      days: link.days,
      link,
      seen: { r: link.r, low: link.low, high: link.high, n: link.days },
    };
  const same = measure(xs, ys, at95(found.compared));
  return {
    state: 'unseen',
    days: xs.length,
    ...(same ? { seen: { ...same, n: xs.length } } : {}),
  };
}

// ---- What is usual ----

/** So many days, before the middle half of them is called usual. */
export const enoughForUsual = 28;
export function usualOf(series: NormalizedTimeSeries, days: Day[]): Usual | null {
  const range = usual(daily(series, days).filter((v) => v !== null));
  return range && range.n >= enoughForUsual ? range : null;
}
/** A week is worth a word only when most of its days lie outside the usual range, on one side. */
export function shift(series: NormalizedTimeSeries, week: Day[], range: Usual | null) {
  if (!range || week.length < 7) return null;
  const known = daily(series, week).filter((v) => v !== null);
  if (known.filter((v) => v > range.high).length >= 5) return 'above' as const;
  if (known.filter((v) => v < range.low).length >= 5) return 'below' as const;
  return null;
}

// ---- By weekday ----

/** Eight weeks, before a weekday is said to have a pattern. */
export const enoughWeekdays = 8;
export interface Weekday {
  /** 0 is Sunday, as calendars in code have it. */
  weekday: number;
  n: number;
  low: number | null;
  mid: number | null;
  high: number | null;
}
export function byWeekday(series: NormalizedTimeSeries, days: Day[], weekStart?: WeekStart) {
  const values = daily(series, days);
  const first = weekStart === 'sunday' ? 0 : 1;
  const rows: Weekday[] = Array.from({ length: 7 }, (_, i) => {
    const weekday = (first + i) % 7;
    const known = values
      .filter((v, k): v is number => v !== null && dayOfWeek(days[k]) === weekday)
      .sort((p, q) => p - q);
    return {
      weekday,
      n: known.length,
      low: at(known, 0.25),
      mid: at(known, 0.5),
      high: at(known, 0.75),
    };
  });
  const ready = rows.every((r) => r.n >= enoughWeekdays);
  const order = [...rows].sort((p, q) => (q.mid ?? 0) - (p.mid ?? 0));
  const [top, last] = [order[0], order.at(-1)];
  // The middle halves must not even touch, or the two days are alike.
  const apart = ready && top && last && (top.low ?? 0) > (last.high ?? 0);
  return { rows, ready, stands: apart ? { top, last } : null };
}
const dayOfWeek = (day?: Day) => (day ? new Date(`${day}T12:00:00Z`).getUTCDay() : -1);

// ---- Life areas ----

/** A day and the area something on it belongs to. */
export interface Touch {
  day: string;
  area: string;
}
export const unassigned = 'unassigned';
/**
 * How many days touched each area. A day counts once for an area, however much happened on it.
 * An area that no longer exists hands its days to "Not assigned".
 */
export function areaDays(touches: readonly Touch[], areas: readonly { id: string }[], days: Day[]) {
  const within = new Set<string>(days);
  const known = new Set(areas.map((a) => a.id));
  const found = new Map<string, Set<string>>();
  for (const { day, area } of touches) {
    if (!within.has(day)) continue;
    const id = known.has(area) ? area : unassigned;
    const row = found.get(id) ?? new Set();
    row.add(day);
    found.set(id, row);
  }
  return new Map([...found].map(([id, set]) => [id, set.size]));
}
/** Attention from 1 to 5, as days in a week. Five is every day, and one is a single day. */
export const intended = (level: number) => 1 + ((Math.max(1, Math.min(5, level)) - 1) * 6) / 4;
export const perWeek = (count: number, days: number) => (days ? (count * 7) / days : 0);

// ---- Weeks, months and years ----

export interface Figure {
  id: string;
  value: number;
  unit: string;
  currency?: string;
  /** How many digits of `value` are decimals. */
  scale?: 1 | 2;
  /** An average over `days`. Without it the value is a sum. */
  avg?: boolean;
  days: number;
}
/**
 * What a measure came to. A room may count a half-kept habit in its line and only whole ones in its
 * figure. The figure it names itself is the one people see in the room, so it is the one told here.
 */
export function came(series: NormalizedTimeSeries, numbers: readonly NormalizedKPI[]) {
  const own = numbers.find((n) => n.id === series.seriesId);
  return own && series.aggregation === 'sum' ? own.value : total(series);
}
export function figuresOf(
  all: NormalizedTimeSeries[],
  numbers: readonly NormalizedKPI[] = [],
): Figure[] {
  return all.flatMap((s) => {
    if (!s.points.length) return [];
    return [
      {
        id: s.seriesId,
        value: Math.round(came(s, numbers) * 1e4) / 1e4,
        unit: s.unit,
        ...(s.currency ? { currency: s.currency } : {}),
        ...(s.scale ? { scale: s.scale } : {}),
        ...(s.aggregation === 'sum' ? {} : { avg: true }),
        days: s.points.length,
      },
    ];
  });
}
/**
 * Several weeks as one. Sums are added, averages weighed by their days. Different currencies stay
 * apart, because no rate is stored with a digest.
 */
export function rolled(weeks: readonly (readonly Figure[])[]): Figure[] {
  const all = new Map<string, Figure>();
  for (const f of weeks.flat()) {
    const key = `${f.id} ${f.currency ?? ''} ${f.unit}`;
    const old = all.get(key);
    const days = (old?.days ?? 0) + f.days;
    const value = !old
      ? f.value
      : f.avg
        ? (old.value * old.days + f.value * f.days) / days
        : old.value + f.value;
    all.set(key, { ...f, value, days });
  }
  return [...all.values()];
}
/** A week belongs to the month and the year that hold its fourth day, so none counts twice. */
export const periodOf = (week: Day, by: 'month' | 'year') =>
  addDays(week, 3).slice(0, by === 'month' ? 7 : 4);

/** A week in words. `final` is only true when it is over and every room answered. */
export interface Snapshot {
  kind: 'numbers' | 'digest';
  title: string;
  day: Day;
  asOf: string;
  final: boolean;
  numbers: Pick<NormalizedKPI, 'id' | 'pluginId' | 'label' | 'formattedValue'>[];
  lines: DigestLine[];
  /** Modules that could not be counted, because their records had not arrived on this device. */
  missing?: string[];
  figures?: Figure[];
  /** A line of one's own. */
  line?: string;
  /** When someone last asked for it to be written again. */
  refreshed?: string;
}
/** The last day of a week belongs to it. From the day after, the digest looks back at that week. */
export function digestWeek(today: Day, weekStart: WeekStart = 'monday') {
  const start = weekOf(today, weekStart);
  const last = diff(start, today) === 6;
  return { start: last ? start : addDays(start, -7), final: !last };
}
/** Whether a week may be written again: until the next one appears, or while something is missing. */
export const renewable = (s: Snapshot, latest: Day) =>
  s.day >= latest || !s.figures || !!s.missing?.length;
export function digestText({ lines, day: start, title, line }: Snapshot) {
  return [
    title,
    '',
    ...(line ? [line, ''] : []),
    ...lines.flatMap((l) => [`${l.name}: ${l.headline}`, ...l.highlights.map((h) => `  ${h}`)]),
  ]
    .join('\n')
    .concat(`\n\n${start} to ${addDays(start, 6)}`);
}
