import type { Item } from '@core/data/items';
import { activityPoints, everyItem, type Insights, rootOf } from '@core/plugins/live';
import type { Person } from './People';

export const series: Insights['series'] = async (c, r) => [
  {
    pluginId: 'people',
    seriesId: 'people.checkins',
    label: 'Meaningful catch-ups',
    unit: 'catch-ups',
    aggregation: 'sum',
    correlatable: true,
    points: await activityPoints(c, 'people', r),
  },
];

export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await everyItem<Item<Person>>(c, 'people');
  return rows
    .filter((i) => i.payload.lastConnected >= r.startDate && i.payload.lastConnected <= r.endDate)
    .map((i) => ({
      id: i.id,
      uri: `trifena://${rootOf(c)}/people/items/${i.id}`,
      pluginId: 'people',
      date: i.payload.lastConnected,
      kind: 'memory' as const,
      title: `Connected with ${i.payload.title}`,
      subtitle: i.payload.relationship,
      areaId: 'us',
      tags: i.payload.tags,
      tone: 'shared' as const,
      routePath: `/p/people/item/${i.id}`,
    }));
};
