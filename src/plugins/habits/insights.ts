import { collect } from '@core/data/documents';
import { everyItem, type Insights, monthsIn, readOnce, repository } from '@core/plugins/live';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import { toCsv } from '@shared/csv';
import {
  assertLocalDate,
  type LocalDateString as Day,
  getTodayLocalDate,
  listDaysLocalDate,
} from '@shared/dates/localDate';
import {
  activity,
  asOf,
  consistency,
  counting,
  counts,
  type Entry,
  type Frame,
  key,
  type Marks,
  type Month,
  rootFor,
  scoreOf,
} from './engine';

/** Check-ins belong to the person who made them, so another person's page has none to show. */
function own(c: SpaceContext) {
  return c.spaceType === 'circle' || c.spaceId === c.viewerUid;
}
async function marksIn(c: SpaceContext, r: DateRange) {
  const start = assertLocalDate(r.startDate);
  const end = assertLocalDate(r.endDate);
  const months = await Promise.all(
    monthsIn(r).map((m) => readOnce<Month>(c, `users/${c.viewerUid}/habitRollups/${m}`)),
  );
  const root = rootFor(c);
  /** Every mark of these months. A week that began before the range needs the days before it too. */
  const around: Marks = {};
  const marks: Marks = {};
  /** What this person kept together with others, noted in the same months. */
  const shared: Marks = {};
  for (const m of months)
    for (const [id, mark] of Object.entries(m?.marks ?? {})) {
      // Months arrive whole, so the days outside the range are left out here.
      const date = id.slice(-10);
      const inside = date >= start && date <= end;
      if (mark.root === root) {
        around[id] = mark;
        if (inside) marks[id] = mark;
      } else if (inside && mark.root?.startsWith('circles/')) shared[id] = mark;
    }
  const today = getTodayLocalDate(c.timezone);
  const frame: Frame = { today, since: `${start.slice(0, 7)}-01` as Day };
  return { marks, around, shared, frame, days: listDaysLocalDate(start, end) };
}
const kept = (marks: Marks) => Object.values(marks).filter((m) => scoreOf(m) === 1).length;
/** Habits someone chose to compare by themselves, in the settings of this module. */
const compared = (c: SpaceContext) => {
  const ids = c.settings?.compare;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
};
export const series: Insights['series'] = async (c, r) => {
  const all = {
    pluginId: 'habits',
    seriesId: 'habits.done',
    label: 'Habits kept',
    unit: 'habits',
    aggregation: 'sum' as const,
    correlatable: true,
    better: 'more' as const,
    points: await activity(c, r),
  };
  const ids = own(c) ? compared(c) : [];
  if (!ids.length) return [all];
  const [{ marks, days }, habits] = await Promise.all([
    marksIn(c, r),
    everyItem<Entry>(c, 'habits'),
  ]);
  return [
    all,
    ...habits
      .filter((h) => ids.includes(h.id))
      .map((h) => ({
        ...all,
        seriesId: `habits.${h.id}`,
        label: h.payload.title,
        unit: 'times kept',
        // Rests are left out. Any other day without a mark says that it was not kept.
        points: days.flatMap((date) => {
          const value = scoreOf(marks[key(h.id, date)]);
          return value ? [{ date, value }] : [];
        }),
      })),
  ];
};
export const kpis: Insights['kpis'] = async (c, r) => {
  if (!own(c)) return [];
  const [{ marks, around, days, frame }, habits] = await Promise.all([
    marksIn(c, r),
    everyItem<Entry>(c, 'habits'),
  ]);
  const done = kept(marks);
  const rate = consistency(counting(habits), days, around, frame);
  return [
    {
      id: 'habits.done',
      pluginId: 'habits',
      label: 'Habits kept',
      value: done,
      formattedValue: String(done),
    },
    ...(rate === null
      ? []
      : [
          {
            id: 'habits.consistency',
            pluginId: 'habits',
            label: 'Consistency',
            value: rate,
            formattedValue: `${Math.round(rate * 100)}%`,
          },
        ]),
  ];
};
export const digest: Insights['digest'] = async (c, r) => {
  if (!own(c)) return { headline: '', highlights: [] };
  const [{ marks, around, days, frame }, habits] = await Promise.all([
    marksIn(c, r),
    everyItem<Entry>(c, 'habits'),
  ]);
  const done = kept(marks);
  if (!done) return { headline: '', highlights: [] };
  const best = counting(habits)
    .map((h) => ({ title: h.payload.title, rate: consistency([h], days, around, frame) ?? 0 }))
    .sort((a, b) => b.rate - a.rate)[0];
  const rested = Object.values(marks).filter((m) => m.skip).length;
  return {
    headline: `${done} ${done === 1 ? 'habit' : 'habits'} kept`,
    highlights: [
      ...(best && best.rate >= 0.5
        ? [`Steadiest: ${best.title}, ${Math.round(best.rate * 100)}% of plan`]
        : []),
      ...(rested ? [`${rested} rest ${rested === 1 ? 'day' : 'days'} taken`] : []),
    ],
  };
};
/** All of them, one habit, the minutes or pages of one habit, and what is kept with others. */
export const metrics: Insights['metrics'] = async (c) => {
  // A shared goal must read the same for everyone, and check-ins differ from person to person.
  if (c.spaceType === 'circle' || !own(c)) return [];
  const habits = (await everyItem<Entry>(c, 'habits')).filter(
    (h) => h.payload.state !== 'Archived',
  );
  const better = 'more' as const;
  return [
    { id: 'all', label: 'Every habit kept', unit: 'check-ins', better },
    ...habits.map((h) => ({
      id: `habit:${h.id}`,
      label: `${h.payload.title} kept`,
      unit: 'days',
      better,
    })),
    ...habits
      .filter((h) => counts(h.payload))
      .map(({ id, payload: h }) => ({
        id: `amount:${id}`,
        label: `${h.title}, ${h.unit || 'amount'}`,
        unit: h.unit,
        better: h.mode === 'Limit' ? ('less' as const) : better,
      })),
    { id: 'circles', label: 'Circle habits you kept', unit: 'check-ins', better },
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const [kind = '', ...rest] = id.split(':');
  const habit = rest.join(':');
  if (!['all', 'habit', 'amount', 'circles'].includes(kind)) return null;
  const { marks, shared, days } = await marksIn(c, r);
  const mine = days.flatMap((d) => marks[key(habit, d)] ?? []);
  const read: Record<string, () => number> = {
    all: () => kept(marks),
    habit: () => mine.filter((m) => scoreOf(m) === 1).length,
    amount: () => Math.round(mine.reduce((n, m) => n + (m.recorded && !m.skip ? m.value : 0), 0)),
    circles: () => kept(shared),
  };
  return { value: read[kind]?.() ?? 0, asOf: new Date().toISOString() };
};
export const timeline: Insights['timeline'] = async (c, r) => {
  if (!own(c)) return [];
  const [{ marks }, habits] = await Promise.all([marksIn(c, r), everyItem<Entry>(c, 'habits')]);
  const names = new Map(habits.map((h) => [h.id, h.payload]));
  const byDay = new Map<string, string[]>();
  for (const [id, m] of Object.entries(marks)) {
    if (scoreOf(m) !== 1) continue;
    const day = id.slice(-10);
    const title = names.get(id.slice(0, -11))?.title ?? 'Habit';
    byDay.set(day, [...(byDay.get(day) ?? []), title]);
  }
  return [...byDay.entries()].map(([date, titles]) => ({
    id: `habits-${date}`,
    uri: `trifena://${rootFor(c)}/habits/day/${date}`,
    pluginId: 'habits',
    date,
    kind: 'log',
    title: `${titles.length} ${titles.length === 1 ? 'habit' : 'habits'} kept`,
    subtitle: titles.slice(0, 4).join(', '),
    areaId: 'health',
    tone: 'positive',
    routePath: '/p/habits',
  }));
};

export const exportCsv: Insights['exportCsv'] = async (c) => {
  if (!own(c)) return [];
  const [months, habits] = await Promise.all([
    collect<Month>(repository(c), `users/${c.viewerUid}/habitRollups`),
    everyItem<Entry>(c, 'habits'),
  ]);
  const root = rootFor(c);
  const names = new Map(habits.map((h) => [h.id, h.payload]));
  const rows = months
    .flatMap((m) => Object.entries(m.marks))
    .filter(([, m]) => m.root === root)
    .map(([id, m]) => {
      const habit = names.get(id.slice(0, -11));
      const date = assertLocalDate(id.slice(-10));
      return [
        date,
        habit?.title ?? 'Removed habit',
        habit?.mode ?? '',
        m.value,
        habit?.unit ?? '',
        habit ? asOf(habit, date).goal : '',
        m.score ?? '',
        m.skip ? 'Rest day' : '',
        m.note ?? '',
        m.timezone,
        m.at ?? '',
        m.low ? 'Low battery' : '',
      ];
    })
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const header = [
    'Date',
    'Habit',
    'Type',
    'Value',
    'Unit',
    'Goal',
    'Score from 0 to 1',
    'Rest',
    'Note',
    'Timezone',
    'Noted at',
    'Minimum',
  ];
  return [{ filename: 'trifena-habits.csv', csvContent: toCsv(header, rows) }];
};
