import type { Item } from '@core/data/items';
import { entityUri } from '@core/links/types';
import {
  everyItem,
  type Insights,
  monthsIn,
  NotHereYet,
  overall,
  readOnce,
  repository,
  within,
} from '@core/plugins/live';
import type {
  DateRange,
  NormalizedTimeSeries,
  SpaceContext,
  TimelineEvent,
} from '@core/plugins/types';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { usual } from '@shared/stats';
import {
  averages,
  type BodyMonth,
  before,
  type Care,
  enough,
  hasNamed,
  isNoted,
  least,
  type Noted,
  reach,
  read,
  recoveries,
} from './engine';
import { exportDays } from './file';
import { pathOf } from './marks';
import { has, prefsOf } from './prefs';
import { dayWords, title } from './words';

/** Read only by the person it is about, and only in their own space. */
const own = (c: SpaceContext) => c.spaceType === 'personal' && c.spaceId === c.viewerUid;
async function load(c: SpaceContext, r: DateRange): Promise<Map<Day, Noted>> {
  if (!own(c)) return new Map();
  const last = getTodayLocalDate(c.timezone).slice(0, 7);
  const months = await Promise.all(
    monthsIn(r)
      .filter((m) => m <= last)
      .map((m) => readOnce<BodyMonth>(c, `${pathOf(c.viewerUid)}/${m}`)),
  );
  return new Map(
    months
      .flatMap((d) => Object.entries(d?.marks ?? {}))
      .filter(([day]) => day >= r.startDate && day <= r.endDate)
      .map(([day, mark]) => [day as Day, read(mark)]),
  );
}

export const series: Insights['series'] = async (c, r) => {
  const days = await load(c, r);
  if (!days.size) return [];
  const on = (key: Parameters<typeof has>[1]) => has(c.settings, key);
  const points = (get: (d: Noted) => number | null) =>
    within(
      new Map(
        [...days].flatMap(([day, d]) => {
          const value = get(d);
          return value === null ? [] : [[day, value]];
        }),
      ),
      r,
    );
  const line = (
    id: string,
    label: string,
    unit: string,
    aggregation: 'avg' | 'sum',
    get: (d: Noted) => number | null,
  ): NormalizedTimeSeries => ({
    pluginId: 'body',
    seriesId: `body.${id}`,
    label,
    unit,
    aggregation,
    correlatable: true,
    points: points(get),
  });
  const names = new Set([...days.values()].flatMap((d) => [...d.factors, ...Object.keys(d.sym)]));
  // A factor says something only when there are days with it and days without it.
  const factors = [...names].flatMap((name) => {
    const found = line(`factor.${name}`, title(name), 'days', 'sum', (d) =>
      isNoted(d) ? Number(hasNamed(name)(d)) : null,
    );
    const yes = found.points.filter((p) => p.value).length;
    return yes >= least && found.points.length - yes >= least ? [found] : [];
  });
  return [
    ...(on('sleep')
      ? [
          line('sleep', 'Sleep', 'hours', 'avg', ({ slept }) =>
            slept === null ? null : Math.round((slept * 100) / 60) / 100,
          ),
        ]
      : []),
    line('movement', 'Movement', 'mins', 'sum', (d) => d.moved || null),
    ...(on('hydration') ? [line('water', 'Water', 'ml', 'avg', (d) => d.ml)] : []),
    line('recovery', 'Recovery', 'of 4', 'avg', (d) =>
      d.recovery ? recoveries.indexOf(d.recovery) + 1 : null,
    ),
    ...(on('care') ? factors : []),
  ];
};

const amount = (s: NormalizedTimeSeries) => {
  const value = overall(s);
  if (s.seriesId === 'body.sleep')
    return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} h a night`;
  if (s.seriesId === 'body.water') return `${Math.round(value).toLocaleString()} ml a day`;
  if (s.seriesId === 'body.recovery')
    return `mostly ${(recoveries[Math.round(value) - 1] ?? 'Steady').toLowerCase()}`;
  return `${Math.round(value).toLocaleString()} min`;
};
const plainOnes = (rows: NormalizedTimeSeries[]) =>
  rows.filter((s) => s.points.length && !s.seriesId.startsWith('body.factor.'));
export const kpis: Insights['kpis'] = async (_c, _r, rows) =>
  plainOnes(rows).map((s) => ({
    id: s.seriesId,
    pluginId: 'body',
    label: s.label,
    value: overall(s),
    formattedValue: amount(s),
  }));
export const digest: Insights['digest'] = async (_c, _r, rows) => {
  const [first, ...rest] = plainOnes(rows);
  return {
    headline: first ? `${first.label}: ${amount(first)}` : '',
    highlights: rest.map((s) => `${s.label}: ${amount(s)}`),
  };
};

// ---- What a goal can follow ----

const kg = (d: Noted) => d.m.kg100 ?? null;
const weighing = (c: SpaceContext) =>
  has(c.settings, 'measures') && prefsOf(c.settings).measures.includes('weight');
/** The average of the week up to a day, or of the last week in which there was a number. */
async function weightAt(c: SpaceContext, day: Day) {
  const days = await load(c, { startDate: add(day, -reach), endDate: day });
  const last = [...days.keys()].filter((d) => kg(days.get(d) ?? read()) !== null).sort();
  const [value = null] = averages(days, last.slice(-1), kg);
  return value;
}
export const metrics: Insights['metrics'] = async (c) => {
  if (!own(c)) return [];
  const weight = weighing(c) ? await weightAt(c, getTodayLocalDate(c.timezone)) : null;
  return [
    { id: 'move_mins', label: 'Movement minutes', unit: 'mins', better: 'more' as const },
    { id: 'active_days', label: 'Active movement days', unit: 'days', better: 'more' as const },
    ...(has(c.settings, 'sleep')
      ? [
          {
            id: 'usual_nights',
            label: 'Nights in your usual range',
            unit: 'nights',
            better: 'more' as const,
          },
        ]
      : []),
    // Which way is good is for the person to say, so nothing is said here.
    ...(weighing(c)
      ? [
          {
            id: 'weight',
            label: 'Weight, 7-day average',
            unit: 'kg',
            scale: 2 as const,
            ...(weight === null ? {} : { usual: weight }),
          },
        ]
      : []),
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  if (!own(c)) return null;
  const asOf = new Date().toISOString();
  const today = getTodayLocalDate(c.timezone);
  const [from, end] = [assertLocalDate(r.startDate), assertLocalDate(r.endDate)];
  const [last = today] = [end, today].sort();
  if (id === 'weight') {
    const value = weighing(c) ? await weightAt(c, last) : null;
    return value === null ? null : { value, asOf };
  }
  if (id === 'usual_nights') {
    if (!has(c.settings, 'sleep')) return null;
    // What was usual before the period began, so the measure does not move with what it measures.
    const days = await load(c, { startDate: add(from, -reach), endDate: last });
    const lengths = (which: Day[]) =>
      which.flatMap((d) => {
        const slept = days.get(d)?.slept ?? null;
        return slept === null ? [] : [slept];
      });
    const range = usual(lengths(before(from)));
    if (!range || range.n < enough) return null;
    const nights = lengths([...days.keys()].filter((d) => d >= from));
    return { value: nights.filter((n) => n >= range.low && n <= range.high).length, asOf };
  }
  const moved = [...(await load(c, r)).values()].map((d) => d.moved);
  if (id === 'active_days') return { value: moved.filter(Boolean).length, asOf };
  return id === 'move_mins' ? { value: moved.reduce((a, b) => a + b, 0), asOf } : null;
};

// ---- In the River ----

/** What has to be bought again is shown on its day. A dashboard asks only for these records. */
async function refills(c: SpaceContext, r: DateRange): Promise<TimelineEvent[]> {
  const today = getTodayLocalDate(c.timezone);
  if (!own(c) || !has(c.settings, 'care') || r.endDate < today) return [];
  let items: Item<Care>[];
  try {
    items = await everyItem<Item<Care>>(c, 'body');
  } catch (error) {
    if (!(error instanceof NotHereYet)) throw error;
    const only = { 'payload.kind': 'care', deletedAt: null };
    const path = `users/${c.viewerUid}/modules/body/items`;
    items = await repository(c).page<Item<Care>>(path, only, undefined, 50);
  }
  return items.flatMap(({ id, payload }) => {
    const date = payload.kind === 'care' ? payload.refillAt : undefined;
    if (!date || date < r.startDate || date > r.endDate) return [];
    return [
      {
        id: `body-refill-${id}`,
        uri: entityUri(`users/${c.viewerUid}`, 'body', 'items', id),
        pluginId: 'body',
        date,
        kind: 'schedule' as const,
        title: `Refill ${payload.title}`,
        subtitle:
          diff(today, date as Day) >= 0
            ? 'None left from this day, if taken as planned'
            : 'Used up',
        areaId: payload.areaId ?? 'health',
        tone: 'neutral' as const,
        routePath: `/p/body/item/${id}`,
      },
    ];
  });
}
export const timeline: Insights['timeline'] = async (c, r, plans) => {
  if (plans) return refills(c, r);
  const [days, ahead] = await Promise.all([load(c, r), refills(c, r)]);
  const parts = {
    sleep: has(c.settings, 'sleep'),
    hydration: has(c.settings, 'hydration'),
    care: has(c.settings, 'care'),
    measures: has(c.settings, 'measures'),
  };
  const prefs = prefsOf(c.settings);
  const noted = [...days].flatMap(([date, d]) => {
    const [first, ...rest] = dayWords(d, parts, prefs);
    if (!first) return [];
    return [
      {
        id: `body-${date}`,
        uri: entityUri(`users/${c.viewerUid}`, 'body', 'day', date),
        pluginId: 'body',
        date,
        kind: 'log' as const,
        title: first,
        subtitle: rest.join(' · '),
        areaId: 'health',
        tone: 'neutral' as const,
        routePath: '/p/body',
      },
    ];
  });
  return [...noted, ...ahead];
};

export const exportCsv: Insights['exportCsv'] = async (c) =>
  own(c) ? exportDays(repository(c), c.viewerUid) : [];
