import { collect } from '@core/data/documents';
import { everyItem, type Insights, monthsIn, readOnce, repository } from '@core/plugins/live';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import { toCsv } from '@shared/csv';
import { assertLocalDate, listDaysLocalDate } from '@shared/dates/localDate';
import { activity, consistency, type Entry, key, type Marks, type Month, rootFor } from './engine';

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
  const marks: Marks = {};
  for (const m of months)
    for (const [id, mark] of Object.entries(m?.marks ?? {})) {
      // Months arrive whole, so the days outside the range are left out here.
      const date = id.slice(-10);
      if (mark.root === root && date >= start && date <= end) marks[id] = mark;
    }
  return { marks, days: listDaysLocalDate(start, end) };
}
export const series: Insights['series'] = async (c, r) => [
  {
    pluginId: 'habits',
    seriesId: 'habits.done',
    label: 'Habits kept',
    unit: 'habits',
    aggregation: 'sum',
    correlatable: true,
    points: await activity(c, r),
  },
];
export const kpis: Insights['kpis'] = async (c, r) => {
  if (!own(c)) return [];
  const [{ marks, days }, habits] = await Promise.all([
    marksIn(c, r),
    everyItem<Entry>(c, 'habits'),
  ]);
  const active = habits.filter((h) => h.payload.state === 'Active');
  const kept = Object.values(marks).filter((m) => m.score === 1).length;
  const rate = consistency(active, days, marks);
  return [
    {
      id: 'habits.done',
      pluginId: 'habits',
      label: 'Habits kept',
      value: kept,
      formattedValue: String(kept),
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
  const [{ marks, days }, habits] = await Promise.all([
    marksIn(c, r),
    everyItem<Entry>(c, 'habits'),
  ]);
  const active = habits.filter((h) => h.payload.state === 'Active');
  const kept = Object.values(marks).filter((m) => m.score === 1).length;
  if (!kept) return { headline: '', highlights: [] };
  const best = active
    .map((h) => ({ title: h.payload.title, rate: consistency([h], days, marks) ?? 0 }))
    .sort((a, b) => b.rate - a.rate)[0];
  const rested = Object.values(marks).filter((m) => m.skip).length;
  return {
    headline: `${kept} ${kept === 1 ? 'habit' : 'habits'} kept`,
    highlights: [
      ...(best && best.rate >= 0.5
        ? [`Steadiest: ${best.title}, ${Math.round(best.rate * 100)}% of plan`]
        : []),
      ...(rested ? [`${rested} rest ${rested === 1 ? 'day' : 'days'} taken`] : []),
    ],
  };
};
export const metrics: Insights['metrics'] = async (c) => {
  // A shared goal must read the same for everyone, and check-ins differ from person to person.
  if (c.spaceType === 'circle' || !own(c)) return [];
  const habits = await everyItem<Entry>(c, 'habits');
  return [
    { id: 'all', label: 'Every habit kept', unit: 'check-ins' },
    ...habits
      .filter((h) => h.payload.state !== 'Archived')
      .map((h) => ({ id: `habit:${h.id}`, label: `${h.payload.title} kept`, unit: 'days' })),
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const { marks, days } = await marksIn(c, r);
  const habit = id.startsWith('habit:') ? id.slice(6) : null;
  const value =
    habit === null
      ? Object.values(marks).filter((m) => m.score === 1).length
      : days.filter((d) => marks[key(habit, d)]?.score === 1).length;
  return { value, asOf: new Date().toISOString() };
};
export const timeline: Insights['timeline'] = async (c, r) => {
  if (!own(c)) return [];
  const [{ marks }, habits] = await Promise.all([marksIn(c, r), everyItem<Entry>(c, 'habits')]);
  const names = new Map(habits.map((h) => [h.id, h.payload]));
  const byDay = new Map<string, string[]>();
  for (const [id, m] of Object.entries(marks)) {
    if (m.score !== 1) continue;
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
      return [
        id.slice(-10),
        habit?.title ?? 'Removed habit',
        habit?.mode ?? '',
        m.value,
        habit?.unit ?? '',
        habit?.goal ?? '',
        m.score ?? '',
        m.skip ? 'Rest day' : '',
        m.note,
        m.timezone,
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
  ];
  return [{ filename: 'trifena-habits.csv', csvContent: toCsv(header, rows) }];
};
