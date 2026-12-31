import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  daysInMonth,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  shiftMonth,
  getWeekStartLocalDate as weekOf,
} from '@shared/dates/localDate';

/** The arithmetic behind the charts. Pure, so every figure can be checked by hand. */
export type Format = (value: number) => string;
/** Fixed slot, so a series keeps its colour when others are hidden. `water` is for a single trace. */
export type Tone = 'water' | 1 | 2 | 3 | 4;
export type Kind = 'solid' | 'outline' | 'hatched';
export interface Range {
  low: number;
  high: number;
}

export const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

/**
 * Clean tick values (1, 2, 2.5 or 5 times a power of ten) that cover the data. `whole` keeps to whole
 * numbers, because half a book or half a day would only be rounded to a wrong label.
 */
export function ticks(low: number, high: number, count = 3, whole = false) {
  const span = high - low || Math.abs(high) || 1;
  const raw = span / count;
  const power = whole
    ? Math.max(1, 10 ** Math.floor(Math.log10(raw)))
    : 10 ** Math.floor(Math.log10(raw));
  const steps = whole && power === 1 ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  const step = (steps.find((m) => m * power >= raw) ?? 10) * power;
  const first = Math.floor(low / step);
  const last = Math.max(first + 1, Math.ceil(high / step));
  // Products of small steps such as 0.1 drift in the last digits, and those would be printed.
  return Array.from({ length: last - first + 1 }, (_, i) =>
    Number(((first + i) * step).toPrecision(12)),
  );
}
/** The part of the scale the data lives in, for values where zero says nothing, such as weight. */
export function around(values: number[]): [number, number] {
  if (!values.length) return [0, 1];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const room = (high - low) * 0.08 || Math.abs(high) * 0.02 || 1;
  // Amounts that cannot be negative get no axis that says they could.
  return [low < 0 ? low - room : Math.max(0, low - room), high + room];
}

const whole = 1440;
const inDay = (minutes: number) => ((minutes % whole) + whole) % whole;
/** 1400 → "23:20", and 1850 → "6:50" the next morning. */
export function clock(minutes: number) {
  const m = Math.round(inDay(minutes)) % whole;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
/** 220 → "3 h 40". */
export function length(minutes: number) {
  const m = Math.round(minutes);
  const hours = Math.floor(m / 60);
  if (!hours) return `${m} min`;
  return m % 60 ? `${hours} h ${m % 60}` : `${hours} h`;
}
/** How long something lasts when it may end after midnight. The same time twice is a moment. */
export const lasting = (from: number, to: number) => (to < from ? to + whole - from : to - from);

/**
 * Lays times of day on one unbroken line. The line begins in the longest stretch where nothing
 * happens, so no night is cut in two. A fixed range overrides that.
 */
export function unwrap(spans: { from: number; to: number }[], fixed?: [number, number]) {
  const arcs = spans
    .map((s) => ({ from: inDay(s.from), length: lasting(s.from, s.to) }))
    .sort((a, b) => a.from - b.from);
  let pivot = whole / 2;
  if (fixed) pivot = fixed[0];
  else if (arcs[0]) {
    let reach = arcs[0].from + arcs[0].length;
    let widest = 0;
    for (const next of [...arcs.slice(1), { from: arcs[0].from + whole, length: 0 }]) {
      if (next.from - reach > widest) {
        widest = next.from - reach;
        pivot = inDay(reach + widest / 2);
      }
      reach = Math.max(reach, next.from + next.length);
    }
  }
  const place = (minute: number) => inDay(minute - pivot) + pivot;
  const placed = spans.map((s) => {
    const from = place(s.from);
    return { from, to: from + lasting(s.from, s.to) };
  });
  if (fixed) return { low: fixed[0], high: fixed[1], placed, place };
  if (!placed.length) return { low: whole / 2, high: whole * 1.5, placed, place };
  const low = Math.floor(Math.min(...placed.map((p) => p.from)) / 60);
  const high = Math.ceil(Math.max(...placed.map((p) => p.to)) / 60);
  return { low: low * 60, high: Math.max(high, low + 1) * 60, placed, place };
}

/** Things that overlap stand side by side. Each knows its lane and how many share the width. */
export function lanes<T extends { from: number; to: number }>(items: T[], least = 0) {
  const placed: (T & { lane: number; of: number })[] = [];
  let group: typeof placed = [];
  let ends: number[] = [];
  let until = Number.NEGATIVE_INFINITY;
  const close = () => {
    for (const item of group) item.of = ends.length;
    group = [];
    ends = [];
  };
  for (const item of [...items].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (item.from >= until) close();
    const end = Math.max(item.to, item.from + least);
    const free = ends.findIndex((e) => e <= item.from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = end;
    until = Math.max(until, end);
    const entry = { ...item, lane, of: 1 };
    group.push(entry);
    placed.push(entry);
  }
  close();
  return placed;
}
export const snap = (minutes: number, step = 15) => Math.round(minutes / step) * step;

export interface Timed {
  id: string;
  day: Day;
  /** Minutes since midnight. */
  from: number;
  /** An end before the start, or past 1440, falls on the next day. */
  to: number;
}
/** Cuts what runs past midnight into one piece a day, and drops what is outside the days shown. */
export function pieces<T extends Timed>(blocks: T[], days: readonly Day[]) {
  return blocks.flatMap((block) => {
    const end = block.from + lasting(block.from, block.to);
    const count = Math.max(1, Math.ceil(end / whole));
    return Array.from({ length: count }, (_, k) => ({
      block,
      day: add(block.day, k),
      from: Math.max(0, block.from - k * whole),
      to: Math.min(whole, end - k * whole),
      head: k === 0,
      tail: k === count - 1,
    })).filter((p) => days.includes(p.day));
  });
}

export interface Placed {
  id: string;
  from: Day;
  to?: Day;
}
/**
 * Puts dated things on the lines of a week. Several-day ones come first and keep one line all the
 * way, single ones fill the gaps. `before` and `after` say that a thing goes on outside the week.
 */
export function rows<T extends Placed>(items: T[], days: readonly Day[]) {
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return [];
  const taken: boolean[][] = [];
  return items
    .map((item) => ({ item, end: item.to && item.to > item.from ? item.to : item.from }))
    .filter(({ item, end }) => end >= first && item.from <= last)
    .map((entry, order) => ({ ...entry, order, long: diff(entry.item.from, entry.end) }))
    .sort(
      (a, b) =>
        Number(b.long > 0) - Number(a.long > 0) ||
        (a.long > 0 ? a.item.from.localeCompare(b.item.from) || b.long - a.long : 0) ||
        a.order - b.order,
    )
    .map(({ item, end }) => {
      const at = Math.max(0, diff(first, item.from));
      const span = Math.min(days.length - 1, diff(first, end)) - at + 1;
      const free = (lane: number) =>
        Array.from({ length: span }, (_, i) => taken[lane]?.[at + i]).every((used) => !used);
      let lane = 0;
      while (!free(lane)) lane++;
      taken[lane] ??= [];
      for (let i = 0; i < span; i++) (taken[lane] as boolean[])[at + i] = true;
      return { item, lane, at, span, before: item.from < first, after: end > last };
    });
}
/** The weeks of a month, with whole weeks at both ends. */
export function weeks(month: string, start: 'monday' | 'sunday' = 'monday') {
  const first = assertLocalDate(`${month}-01`);
  const last = add(first, daysInMonth(month) - 1);
  const from = weekOf(first, start);
  return Array.from({ length: Math.ceil((diff(from, last) + 1) / 7) }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => add(from, w * 7 + d)),
  );
}

/**
 * Full right after the work, empty on the due day, then growing again as time past, up to one more
 * rhythm. Both shares are 0 to 1.
 */
export function freshness(since: number, every: number) {
  const part = since / Math.max(1, every);
  return { left: clamp(1 - part, 0, 1), past: clamp(part - 1, 0, 1), beyond: part > 2 };
}

/** The first of the lowest points ahead. */
export function lowest<T extends { value: number }>(points: T[]): T | undefined {
  return points.reduce<T | undefined>(
    (min, p) => (!min || p.value < min.value ? p : min),
    undefined,
  );
}

/**
 * The likely range behind a share seen in `n` cases (Wilson interval, both ends 0 to 1). The usual
 * z of 1.28 covers the true share about four times in five, 1.96 nineteen times in twenty.
 */
export function likely(share: number, n: number, z = 1.28): Range {
  if (n <= 0) return { low: 0, high: 1 };
  const spread = (z * z) / n;
  const centre = (share + spread / 2) / (1 + spread);
  const half = (z * Math.sqrt((share * (1 - share)) / n + spread / (4 * n))) / (1 + spread);
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/** Distance to scale up to the knee, then compressed, as a share of the width. */
export function bend(days: number, far: number, knee?: number, share = 0.62) {
  if (!knee || knee >= far) return clamp(days / Math.max(1, far), 0, 1);
  if (days <= knee) return clamp((days / knee) * share, 0, share);
  return clamp(share + ((days - knee) / (far - knee)) * (1 - share), share, 1);
}

/** Dates to write under an axis: days for a short stretch, then months, then years. */
export function dateTicks(from: Day, to: Day, room: number): { day: Day; label: string }[] {
  const span = diff(from, to);
  const most = Math.max(2, Math.floor(room / 48));
  const step = [1, 2, 7, 14].find((n) => span / n <= most);
  if (step && span < 60)
    return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => {
      const day = add(from, i * step);
      return { day, label: format(day, undefined, { day: 'numeric', month: 'short' }) };
    });
  const first = from.endsWith('-01') ? from.slice(0, 7) : shiftMonth(from.slice(0, 7), 1);
  const months = Math.max(1, Math.round(span / 30.4));
  const every = [1, 2, 3, 6, 12, 24, 60, 120].find((n) => months / n <= most) ?? 240;
  const found: { day: Day; label: string }[] = [];
  for (let month = first; `${month}-01` <= to; month = shiftMonth(month, 1)) {
    const index = Number(month.slice(5)) - 1;
    const year = Number(month.slice(0, 4));
    if (every < 12 ? index % every : index || year % (every / 12)) continue;
    const day = assertLocalDate(`${month}-01`);
    const label = index ? format(day, undefined, { month: 'short' }) : month.slice(0, 4);
    found.push({ day, label });
  }
  return found;
}

/** Where a key leads in a list, or in a grid `across` wide. Undefined when the key means nothing. */
export function roam(key: string, at: number, count: number, across = 1) {
  const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across }[key];
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (move === undefined) return undefined;
  const next = at + move;
  return next < 0 || next >= count ? at : next;
}
