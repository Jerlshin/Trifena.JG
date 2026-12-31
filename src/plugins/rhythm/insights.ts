import type { Item } from '@core/data/item';
import { parseEntityUri } from '@core/links/types';
import { everyItem, type Insights, rootOf } from '@core/plugins/live';
import type { Fact, SpaceContext } from '@core/plugins/types';
import { wallAt } from '@shared/calendar/zones';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate,
  getUserTimezone,
  getWeekStartLocalDate,
} from '@shared/dates/localDate';
import { median } from '@shared/stats';
import {
  type Happening,
  happeningsIn,
  inWords,
  isOver,
  lengthWords,
  minutesIn,
  nextOf,
  partsOf,
  type RhythmEntry,
  shown,
  timeWords,
} from './engine';

type Row = Item<RhythmEntry>;
const zoneOf = (c: SpaceContext) => c.timezone ?? getUserTimezone();
async function rowsOf(c: SpaceContext): Promise<Row[]> {
  return shown(await everyItem<Row>(c, 'rhythm'), partsOf(c.settings));
}
const between = (r: { startDate: string; endDate: string }) =>
  [assertLocalDate(r.startDate), assertLocalDate(r.endDate)] as const;
const uriOf = (c: SpaceContext, id: string) => `trifena://${rootOf(c)}/rhythm/items/${id}`;
const notCountdown = (row: Row) => row.payload.kind !== 'countdown';

export const series: Insights['series'] = async (c, r) => {
  const [from, to] = between(r);
  const perDay = new Map<Day, number>();
  // Something that began earlier was counted on the day it began.
  for (const { day } of happeningsIn((await rowsOf(c)).filter(notCountdown), from, to, zoneOf(c)))
    if (day >= from) perDay.set(day, (perDay.get(day) ?? 0) + 1);
  return [
    {
      pluginId: 'rhythm',
      seriesId: 'rhythm.events',
      label: 'Scheduled events',
      unit: 'events',
      aggregation: 'sum',
      correlatable: false,
      points: [...perDay].sort().map(([date, value]) => ({ date, value })),
    },
  ];
};

export const timeline: Insights['timeline'] = async (c, r) => {
  const [from, to] = between(r);
  return happeningsIn(await rowsOf(c), from, to, zoneOf(c)).map((h) => {
    const { entry, id } = h;
    const { kind, tags, place } = entry;
    return {
      id,
      uri: uriOf(c, id),
      pluginId: 'rhythm',
      date: h.day,
      ...(h.endDay > h.day ? { endDate: h.endDay } : {}),
      ...(h.time ? { at: h.time } : {}),
      ...(h.minutes ? { minutes: h.minutes } : {}),
      kind: kind === 'countdown' ? ('milestone' as const) : ('schedule' as const),
      title: entry.title,
      ...(kind === 'countdown' ? { subtitle: 'Countdown' } : place ? { subtitle: place } : {}),
      areaId: entry.areaId ?? 'growth',
      tags,
      tone: kind === 'countdown' ? ('shared' as const) : ('accent' as const),
      routePath: `/p/rhythm/item/${id}`,
    };
  });
};

export const digest: Insights['digest'] = async (c, r) => {
  const [from, to] = between(r);
  const all = happeningsIn(await rowsOf(c), from, to, zoneOf(c)).filter((h) => h.day >= from);
  const booked = all.filter((h) => h.entry.kind !== 'countdown');
  const minutes = booked.reduce((n, h) => n + minutesIn(h, from, to), 0);
  if (!all.length) return { headline: '', highlights: [] };
  const days = new Map<Day, number>();
  for (const h of booked) days.set(h.day, (days.get(h.day) ?? 0) + 1);
  const fullest = [...days].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const weekday = (day: Day) => formatLocalDate(day, undefined, { weekday: 'long' });
  const count = booked.length;
  return {
    headline: count
      ? `${count} ${count === 1 ? 'entry' : 'entries'} in your calendar${minutes ? `, ${lengthWords(minutes)} booked` : ''}`
      : `${all.length} ${all.length === 1 ? 'countdown reached its day' : 'countdowns reached their day'}`,
    highlights: [
      ...(fullest && fullest[1] > 1 ? [`Fullest day: ${weekday(fullest[0])}, ${fullest[1]}`] : []),
      ...all
        .filter((h) => h.entry.kind === 'countdown')
        .slice(0, 2)
        .map((h) => `${h.entry.title} on ${weekday(h.day)}`),
    ],
  };
};

/** Tenths of an hour, so a goal can say "12.5 h" without a fraction in storage. */
const tenths = (minutes: number) => Math.round(minutes / 6);
const blocksFor = (rows: Row[], tag?: string) =>
  rows.filter(({ payload: e }) => e.kind === 'timeblock' && (!tag || e.tags.includes(tag)));
const minutesFor = (rows: Row[], from: Day, to: Day, zone: string) =>
  happeningsIn(rows, from, to, zone).reduce((n, h) => n + minutesIn(h, from, to), 0);

export const metrics: Insights['metrics'] = async (c, only) => {
  const blocks = blocksFor(await rowsOf(c));
  if (!blocks.length) return [];
  const zone = zoneOf(c);
  const { day: today } = wallAt(Date.now(), zone);
  const monday = getWeekStartLocalDate(today, 'monday');
  const usual = (rows: Row[]) =>
    // Twelve full weeks. The one that is running would pull it down.
    tenths(
      median(
        Array.from({ length: 12 }, (_, i) => {
          const from = add(monday, -7 * (i + 1));
          return minutesFor(rows, from, add(from, 6), zone);
        }),
      ) ?? 0,
    );
  const option = (id: string, label: string, rows: Row[]) => {
    const middle = usual(rows);
    return {
      id,
      label,
      unit: 'h',
      scale: 1 as const,
      better: 'more' as const,
      ...(middle ? { usual: middle } : {}),
    };
  };
  const tags = [...new Set(blocks.flatMap((b) => b.payload.tags))].sort();
  return [
    option('hours', 'Hours in time blocks', blocks),
    ...tags
      // A list to choose from stays short. What a goal follows already is found however long it is.
      .filter((tag, i) => i < 30 || only === `hours:${tag}`)
      .map((tag) => option(`hours:${tag}`, `Hours in #${tag}`, blocksFor(blocks, tag))),
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const [from, to] = between(r);
  const zone = zoneOf(c);
  const { day: today } = wallAt(Date.now(), zone);
  let end = to;
  // A block that has not begun yet is a plan and no hour spent.
  if (end > today) end = today;
  const tag = id.startsWith('hours:') ? id.slice(6) : undefined;
  if (tag === undefined && id !== 'hours') return null;
  const rows = blocksFor(await rowsOf(c), tag);
  return {
    value: end < from ? 0 : tenths(minutesFor(rows, from, end, zone)),
    asOf: new Date().toISOString(),
  };
};

export const facts: Insights['facts'] = async (c, { about }) => {
  const zone = zoneOf(c);
  const { day: today, time: now } = wallAt(Date.now(), zone);
  const rows = await rowsOf(c);
  const fact = (h: Happening, formatted: string): Fact => ({
    id: `${h.id}_${h.of}`,
    pluginId: 'rhythm',
    label: h.entry.title,
    formatted,
    day: h.day,
    uri: uriOf(c, h.id),
  });
  if ('day' in about)
    return happeningsIn(rows, about.day, about.day, zone).map((h) =>
      fact(h, timeWords(h, about.day)),
    );
  const target = 'uri' in about ? parseEntityUri(about.uri) : undefined;
  const mine = rows.filter(({ payload: e }) =>
    'tag' in about
      ? e.tags.includes(about.tag)
      : e.links.some(
          (l) =>
            l.uri === about.uri ||
            (l.targetId === target?.id && l.targetPlugin === target?.pluginId),
        ),
  );
  const ahead = mine
    .map((row) => nextOf(row, today, zone, now))
    .filter((h) => !isOver(h, today, now))
    .sort((a, b) => a.day.localeCompare(b.day));
  const from = add(today, -89);
  const spent = minutesFor(mine.filter(notCountdown), from, today, zone);
  return [
    ...ahead
      .slice(0, 3)
      .map((h) => fact(h, h.day < today ? 'Going on now' : inWords(h.day, today))),
    ...(spent
      ? [
          {
            id: 'booked',
            pluginId: 'rhythm',
            label: `Booked in the last ${diff(from, today) + 1} days`,
            formatted: lengthWords(spent),
            value: spent,
          },
        ]
      : []),
  ];
};

/** A calendar file, which every calendar reads, where other modules give a table. */
export const exportCsv: Insights['exportCsv'] = async (c) => {
  const rows = await everyItem<Row>(c, 'rhythm');
  if (!rows.length) return [];
  const { exportEvents } = await import('./calendar');
  return [{ filename: 'trifena-time.ics', csvContent: exportEvents(rows, 'Trifena') }];
};
