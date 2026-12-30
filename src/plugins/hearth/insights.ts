import type { Item } from '@core/data/items';
import { entityUri } from '@core/links/types';
import { activityPoints, everyItem, type Insights, rootOf } from '@core/plugins/live';
import type { TimelineEvent } from '@core/plugins/types';
import type { HearthEntry } from './Hearth';

export const series: Insights['series'] = async (c, r) => [
  {
    seriesId: 'hearth.activity',
    pluginId: 'hearth',
    label: 'Hearth & meals',
    unit: 'updates',
    aggregation: 'sum',
    points: await activityPoints(c, 'hearth', r),
    correlatable: true,
  },
];

export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await everyItem<Item<HearthEntry>>(c, 'hearth');
  const root = rootOf(c);
  const events: TimelineEvent[] = [];
  for (const item of rows) {
    if (
      item.payload.kind === 'wishlist' &&
      item.payload.revealAt &&
      item.payload.revealAt >= r.startDate &&
      item.payload.revealAt <= r.endDate
    ) {
      events.push({
        id: `hearth:wish:${item.id}`,
        uri: entityUri(root, 'hearth', 'items', item.id),
        pluginId: 'hearth',
        date: item.payload.revealAt,
        kind: 'milestone',
        title: `Wishlist reveal · ${item.payload.title}`,
        subtitle: item.payload.priceHint || 'Hearth',
        areaId: item.payload.areaId ?? 'home',
        tags: item.payload.tags,
        tone: 'shared',
        routePath: `/p/hearth/item/${item.id}`,
      });
    }
  }
  return events;
};
