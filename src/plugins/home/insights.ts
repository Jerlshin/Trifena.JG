import type { Item } from '@core/data/items';
import { entityUri } from '@core/links/types';
import { activityPoints, everyItem, type Insights, rootOf } from '@core/plugins/live';
import type { TimelineEvent } from '@core/plugins/types';
import type { HomeEntry } from './Home';

export const series: Insights['series'] = async (c, r) => [
  {
    seriesId: 'home.completed',
    pluginId: 'home',
    label: 'Home care completed',
    unit: 'tasks',
    aggregation: 'sum',
    points: await activityPoints(c, 'home', r),
    correlatable: true,
  },
];

export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await everyItem<Item<HomeEntry>>(c, 'home');
  const root = rootOf(c);
  const events: TimelineEvent[] = [];
  for (const item of rows) {
    if (item.payload.kind === 'chore' && item.payload.lastDone) {
      if (item.payload.lastDone >= r.startDate && item.payload.lastDone <= r.endDate) {
        events.push({
          id: `home:${item.id}`,
          uri: entityUri(root, 'home', 'items', item.id),
          pluginId: 'home',
          date: item.payload.lastDone,
          kind: 'log',
          title: item.payload.title,
          subtitle: `${item.payload.room} · Every ${item.payload.cadenceDays ?? 14}d`,
          areaId: item.payload.areaId ?? 'home',
          tags: item.payload.tags,
          tone: 'positive',
          routePath: `/p/home/item/${item.id}`,
        });
      }
    }
    if (
      item.payload.kind === 'asset' &&
      item.payload.warrantyUntil &&
      item.payload.warrantyUntil >= r.startDate &&
      item.payload.warrantyUntil <= r.endDate
    ) {
      events.push({
        id: `home:warranty:${item.id}`,
        uri: entityUri(root, 'home', 'items', item.id),
        pluginId: 'home',
        date: item.payload.warrantyUntil,
        kind: 'milestone',
        title: `Warranty ends · ${item.payload.title}`,
        subtitle: item.payload.room,
        areaId: item.payload.areaId ?? 'home',
        tags: item.payload.tags,
        tone: 'warning',
        routePath: `/p/home/item/${item.id}`,
      });
    }
  }
  return events;
};
