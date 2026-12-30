import type { DigestLine } from '@core/insights/digest';
import type { DateRange, NormalizedKPI, NormalizedTimeSeries } from '@core/plugins/types';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  listDaysLocalDate as listDays,
  getWeekStartLocalDate as monday,
} from '@shared/dates/localDate';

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
export function total(series: NormalizedTimeSeries) {
  const values = series.points.map((p) => p.value);
  return series.aggregation === 'sum' ? values.reduce((a, b) => a + b, 0) : mean(values);
}
/** Weeks for long ranges, days for short ones, so a chart never becomes a comb. */
export function buckets(series: NormalizedTimeSeries, days: Day[]) {
  const values = daily(series, days);
  if (days.length <= 31) return { labels: days, values };
  const groups = new Map<Day, number[]>();
  days.forEach((day, i) => {
    const week = monday(day);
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
function varies(values: number[]) {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return values.length - Math.max(0, ...counts.values()) >= 4;
}
/**
 * Compares modules with each other and reports only what is unlikely to be chance.
 *
 * Ranks are compared rather than raw values, so one expensive day cannot create a pattern. Days next
 * to each other resemble each other, so the sample is counted as smaller than it looks. The more
 * pairs are tried, the more certain each one has to be.
 */
export function compare(all: NormalizedTimeSeries[], days: Day[]): Findings {
  const series = all.filter((s) => s.correlatable).map((s) => ({ s, values: daily(s, days) }));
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
      if (one.s.pluginId === two.s.pluginId) continue;
      const candidates = [
        { from: one, to: two, lag: 0 as const },
        { from: one, to: two, lag: 1 as const },
        { from: two, to: one, lag: 1 as const },
      ].map((c) => ({
        a: c.from.s,
        b: c.to.s,
        lag: c.lag,
        ...pair(c.from.values, c.to.values, c.lag),
      }));
      const usable = candidates.filter(
        (c) => c.xs.length >= enoughDays && varies(c.xs) && varies(c.ys),
      );
      if (usable.length) tests.push(...usable);
      else waiting++;
    }
  const critical = tests.length ? quantile(1 - 0.05 / (2 * tests.length)) : 0;
  const links: Link[] = [];
  for (const { a, b, lag, xs, ys } of tests) {
    const rx = ranks(xs);
    const ry = ranks(ys);
    const r = correlation(rx, ry);
    if (r === null) continue;
    const drift =
      (correlation(rx.slice(1), rx.slice(0, -1)) ?? 0) *
      (correlation(ry.slice(1), ry.slice(0, -1)) ?? 0);
    const size = xs.length * (drift > 0 ? (1 - drift) / (1 + drift) : 1);
    if (size < 8) continue;
    const z = Math.atanh(Math.max(-0.999, Math.min(0.999, r)));
    const margin = (critical * 1.03) / Math.sqrt(size - 3);
    const low = Math.tanh(z - margin);
    const high = Math.tanh(z + margin);
    if ((low <= 0 && high >= 0) || Math.abs(r) < 0.25) continue;
    const middle = [...xs].sort((p, q) => p - q)[Math.floor((xs.length - 1) / 2)] ?? 0;
    const more = ys.filter((_, i) => (xs[i] ?? 0) > middle);
    const less = ys.filter((_, i) => (xs[i] ?? 0) <= middle);
    if (!more.length || !less.length) continue;
    const size2 = Math.abs(r);
    links.push({
      a,
      b,
      lag,
      days: xs.length,
      r,
      low,
      high,
      more: mean(more),
      less: mean(less),
      strength: size2 >= 0.6 ? 'strong' : size2 >= 0.4 ? 'moderate' : 'slight',
    });
  }
  // One pair can show up on the same day and the next. The clearer of the two speaks for both.
  const best = new Map<string, Link>();
  for (const link of links) {
    const key = [link.a.seriesId, link.b.seriesId].sort().join(' ');
    const known = best.get(key);
    if (!known || Math.abs(link.r) > Math.abs(known.r)) best.set(key, link);
  }
  return {
    links: [...best.values()].sort((p, q) => Math.abs(q.r) - Math.abs(p.r)),
    compared: tests.length,
    waiting,
  };
}

/** Saved results, so the dashboard shows them for one read instead of asking every module again. */
export interface Snapshot {
  kind: 'numbers' | 'digest';
  title: string;
  day: Day;
  asOf: string;
  /** A digest written before its week ended is written once more afterwards. */
  final: boolean;
  numbers: Pick<NormalizedKPI, 'id' | 'pluginId' | 'label' | 'formattedValue'>[];
  lines: DigestLine[];
}
/** Sunday belongs to the week that is ending. From Monday the digest looks back at that same week. */
export function digestWeek(today: Day) {
  const start = monday(today);
  const sunday = diff(start, today) === 6;
  return { start: sunday ? start : addDays(start, -7), final: !sunday };
}
export function digestText(lines: DigestLine[], start: Day, title: string) {
  return [
    title,
    '',
    ...lines.flatMap((l) => [`${l.name}: ${l.headline}`, ...l.highlights.map((h) => `  ${h}`)]),
  ]
    .join('\n')
    .concat(`\n\n${start} to ${addDays(start, 6)}`);
}
