import { logKey, type Mark, readLog } from '@core/data/logs';
import {
  activityPoints,
  everyItem,
  featureEnabled,
  type Insights,
  rootOf,
  within,
} from '@core/plugins/live';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import { toCsv } from '@shared/csv';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import {
  bornOf,
  byPerson,
  datesOf,
  dateTitle,
  fallsIn,
  type How,
  inLeapYear,
  madeOn,
  type Note,
  type Row,
  spokeWords,
  type Talk,
  talksOf,
  yearsWords,
} from './engine';

const plugin = 'people';
/** Everyone with their contacts. In Mine the days stand on the page of each person already. */
async function load(c: SpaceContext, r: DateRange, kinds = false) {
  const [rows, marks] = await Promise.all([
    everyItem<Row>(c, plugin),
    kinds || c.spaceType === 'circle'
      ? readLog<Note>(c, plugin, r)
      : ({} as Record<string, Mark<Note>>),
  ]);
  const logged = byPerson(marks);
  return rows.map((item) => ({
    item,
    talks: talksOf(item, logged.get(logKey(item.id)), madeOn(item, c.timezone)).filter(
      (t) => t.day >= r.startDate && t.day <= r.endDate,
    ),
  }));
}
export const series: Insights['series'] = async (c, r) => {
  const totals = new Map((await activityPoints(c, plugin, r)).map((p) => [p.date, p.value]));
  // In a circle someone who may not change a page still adds to its history.
  if (c.spaceType === 'circle')
    for (const { item, talks } of await load(c, r)) {
      const signed = new Map<string, number>();
      for (const { day, key } of talks) if (key) signed.set(day, (signed.get(day) ?? 0) + 1);
      for (const [day, n] of signed) {
        const more = n - (item.payload.activity[day] ?? 0);
        if (more > 0) totals.set(day, (totals.get(day) ?? 0) + more);
      }
    }
  return [
    {
      pluginId: plugin,
      seriesId: 'people.checkins',
      label: 'Meaningful catch-ups',
      unit: 'catch-ups',
      aggregation: 'sum',
      correlatable: true,
      better: 'more',
      points: within(totals, r),
    },
  ];
};
const times = (talks: readonly Talk[], p?: Row) =>
  // A day an older app counted twice is still two contacts.
  talks.reduce((n, t) => n + (t.key ? 1 : Math.max(1, p?.payload.activity[t.day] ?? 1)), 0);
export const digest: Insights['digest'] = async (c, r, [all]) => {
  const count = all?.points.reduce((n, p) => n + p.value, 0) ?? 0;
  const reached = (await load(c, r)).filter((f) => f.talks.length);
  const names = reached.map((f) => f.item.payload.title);
  return {
    headline: count ? `Meaningful catch-ups · ${count}` : '',
    highlights: names.length
      ? [`In touch with ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and others' : ''}`]
      : [],
  };
};

const one = 'people.with:';
const most = 24;
export const metrics: Insights['metrics'] = async (c) => {
  const rows = await everyItem<Row>(c, plugin);
  const often = rows
    .filter((i) => !i.payload.noRhythm)
    .sort(
      (a, b) =>
        a.payload.cadenceDays - b.payload.cadenceDays ||
        a.payload.title.localeCompare(b.payload.title),
    )
    .slice(0, most);
  return [
    { id: 'people.contacts', label: 'Contacts with people', unit: 'contacts', better: 'more' },
    { id: 'people.reached', label: 'Different people reached', unit: 'people', better: 'more' },
    ...often.map((i) => ({
      id: `${one}${i.id}`,
      label: `Contacts with ${i.payload.title}`,
      unit: 'contacts',
      better: 'more' as const,
    })),
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const all = await load(c, r);
  const asOf = r.endDate;
  if (id === 'people.reached') return { value: all.filter((f) => f.talks.length).length, asOf };
  if (id === 'people.contacts')
    return { value: all.reduce((n, f) => n + times(f.talks, f.item), 0), asOf };
  const person = id.startsWith(one) && all.find((f) => f.item.id === id.slice(one.length));
  return person ? { value: times(person.talks, person.item), asOf } : null;
};

export const timeline: Insights['timeline'] = async (c, r) => {
  const people = await load(c, r, true);
  const remembrance = featureEnabled(c.settings, 'remembrance');
  return people.flatMap(({ item, talks }) => {
    const { title, relationship, tags } = item.payload;
    const common = {
      uri: `trifena://${rootOf(c)}/people/items/${item.id}`,
      pluginId: plugin,
      areaId: item.payload.areaId ?? 'us',
      tags,
      routePath: `/p/people/item/${item.id}`,
    };
    return [
      ...talks.map((t) => ({
        ...common,
        id: t.key ?? `${item.id}_${t.day}`,
        date: t.day,
        kind: 'memory' as const,
        title: spokeWords(t.how, title),
        subtitle: t.line ?? relationship,
        tone: 'shared' as const,
      })),
      ...datesOf(item, remembrance).flatMap((date) =>
        fallsIn(date, r.startDate as Day, r.endDate as Day).map((day) => {
          const years = date.y === undefined ? undefined : Number(day.slice(0, 4)) - date.y;
          const quiet = date.kind === 'quiet';
          return {
            ...common,
            id: `${item.id}_${date.id}_${day}`,
            date: day,
            timeOfDay: 'all_day' as const,
            kind: quiet ? ('reflection' as const) : ('milestone' as const),
            title: dateTitle(date, title),
            subtitle: quiet ? date.label : yearsWords({ ...date, years }) || relationship,
            tone: quiet ? ('neutral' as const) : ('accent' as const),
          };
        }),
      ),
    ];
  });
};

const dayText = (p: Row['payload']) => {
  const born = bornOf(p);
  return born ? `${born.y ?? '-'}${inLeapYear(born).slice(4)}` : '';
};
export const exportCsv: Insights['exportCsv'] = async (c) => {
  const people = await load(c, { startDate: '1900-01-01', endDate: '9999-12-31' }, true);
  const kind = (how?: How) => how ?? '';
  return [
    {
      filename: 'people.csv',
      csvContent: toCsv(
        ['Name', 'Relationship', 'Tags', 'Birthday', 'Rhythm in days', 'Last contact'],
        people.map(({ item: { payload: p }, talks }) => [
          p.title,
          p.relationship,
          p.tags.join(' '),
          dayText(p),
          p.noRhythm ? '' : p.cadenceDays,
          talks[0]?.day ?? '',
        ]),
      ),
    },
    {
      filename: 'contacts.csv',
      csvContent: toCsv(
        ['Day', 'Person', 'How', 'About'],
        people
          .flatMap(({ item, talks }) => talks.map((t) => ({ ...t, name: item.payload.title })))
          .sort((a, b) => (a.day < b.day ? -1 : 1))
          .map((t) => [t.day, t.name, kind(t.how), t.line ?? '']),
      ),
    },
  ];
};
