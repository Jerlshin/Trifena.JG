import type { Item } from '@core/data/item';
import { entityUri } from '@core/links/types';
import { activityPoints, everyItem, type Insights, rootOf, sum } from '@core/plugins/live';
import type { Fact, SpaceContext, TimelineEvent } from '@core/plugins/types';
import { dayOf, type Note, sealed } from './engine';

const all = (c: SpaceContext) => everyItem<Item<Note>>(c, 'notes');
const uriOf = (c: SpaceContext, id: string) => entityUri(rootOf(c), 'notes', 'items', id);
const counted = (n: number) => `${n} ${n === 1 ? 'note' : 'notes'}`;

/** The day each note was begun, and the day each sealed one opens. */
export const timeline: Insights['timeline'] = async (c, r) => {
  const within = (day: string) => day >= r.startDate && day <= r.endDate;
  const event = (
    item: Item<Note>,
    more: Pick<TimelineEvent, 'date' | 'kind' | 'title' | 'tone'>,
  ) => ({
    id: item.id,
    uri: uriOf(c, item.id),
    pluginId: 'notes',
    areaId: item.payload.areaId ?? 'growth',
    tags: item.payload.tags,
    routePath: `/p/notes/item/${item.id}`,
    ...more,
  });
  const out: TimelineEvent[] = [];
  for (const item of await all(c)) {
    const { title, body, capsule } = item.payload;
    if (capsule && sealed(item.payload)) {
      if (within(capsule.unlockDate))
        out.push(
          event(item, {
            date: capsule.unlockDate,
            kind: 'memory',
            title: `Time capsule opens: ${title}`,
            tone: 'shared',
          }),
        );
      continue;
    }
    const date = dayOf(item, c.timezone);
    if (within(date))
      out.push({
        ...event(item, {
          date,
          kind: 'reflection',
          title: title || 'Untitled note',
          tone: 'neutral',
        }),
        subtitle: body.split('\n').find(Boolean)?.slice(0, 90),
      });
  }
  return out;
};

export const series: Insights['series'] = async (c, r) => [
  {
    pluginId: 'notes',
    seriesId: 'notes.written',
    label: 'Notes written',
    unit: 'notes',
    aggregation: 'sum',
    correlatable: true,
    scale: 0,
    points: await activityPoints(c, 'notes', r),
  },
];
export const digest: Insights['digest'] = async (_c, _r, rows) => {
  const count = sum(rows[0]);
  return { headline: count ? `${counted(count)} written` : '', highlights: [] };
};
export const metrics: Insights['metrics'] = async () => [
  { id: 'written', label: 'Notes written', unit: 'notes', scale: 0 },
];
export const readMetric: Insights['readMetric'] = async (c, _id, r) => ({
  value: (await activityPoints(c, 'notes', r)).reduce((total, p) => total + p.value, 0),
  asOf: new Date().toISOString(),
});

/** Links are shown beside this by `Related`, so a question about one record needs no answer here. */
export const facts: Insights['facts'] = async (c, { about, range }) => {
  if ('uri' in about) return [];
  const notes = await all(c);
  if ('day' in about)
    return notes.flatMap((item): Fact[] => {
      const { title, capsule } = item.payload;
      const opens = sealed(item.payload) && capsule?.unlockDate === about.day;
      if (!opens && (sealed(item.payload) || dayOf(item, c.timezone) !== about.day)) return [];
      return [
        {
          id: item.id,
          pluginId: 'notes',
          label: title || 'Untitled note',
          formatted: opens ? 'Opens' : 'Written',
          day: about.day,
          uri: uriOf(c, item.id),
        },
      ];
    });
  const tag = about.tag.toLowerCase();
  const found = notes.filter((item) => {
    const day = dayOf(item, c.timezone);
    return (
      item.payload.tags.includes(tag) &&
      (!range || (day >= range.startDate && day <= range.endDate))
    );
  });
  const [only] = found;
  if (!only) return [];
  return [
    {
      id: `tag-${tag}`,
      pluginId: 'notes',
      label: found.length === 1 ? only.payload.title || 'Untitled note' : 'Notes with this tag',
      formatted: counted(found.length),
      value: found.length,
      ...(found.length === 1 ? { uri: uriOf(c, only.id) } : {}),
    },
  ];
};
