import type { Item } from '@core/data/items';
import { entityUri } from '@core/links/types';
import { activityPoints, everyItem, type Insights, rootOf } from '@core/plugins/live';
import type { TimelineEvent } from '@core/plugins/types';
import type { DecisionEntry } from './Decisions';

export const series: Insights['series'] = async (c, r) => [
  {
    seriesId: 'decisions.logged',
    pluginId: 'decisions',
    label: 'Decisions & reviews',
    unit: 'entries',
    aggregation: 'sum',
    points: await activityPoints(c, 'decisions', r),
    correlatable: true,
  },
];

export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await everyItem<Item<DecisionEntry>>(c, 'decisions');
  const root = rootOf(c);
  const events: TimelineEvent[] = [];
  for (const item of rows) {
    const createdDay = item.createdAt.slice(0, 10);
    if (createdDay >= r.startDate && createdDay <= r.endDate) {
      events.push({
        id: `decisions:${item.id}`,
        uri: entityUri(root, 'decisions', 'items', item.id),
        pluginId: 'decisions',
        date: createdDay,
        kind: 'reflection',
        title:
          item.payload.kind === 'principle'
            ? `Principle · ${item.payload.title}`
            : `Decision · ${item.payload.title}`,
        subtitle: item.payload.chosen || item.payload.emotionalState,
        areaId: item.payload.areaId ?? 'growth',
        tags: item.payload.tags,
        tone: 'accent',
        routePath: `/p/decisions/item/${item.id}`,
      });
    }
    if (
      item.payload.reviewDate &&
      item.payload.reviewDate >= r.startDate &&
      item.payload.reviewDate <= r.endDate
    ) {
      events.push({
        id: `decisions:review:${item.id}`,
        uri: entityUri(root, 'decisions', 'items', item.id),
        pluginId: 'decisions',
        date: item.payload.reviewDate,
        kind: 'milestone',
        title: `Review decision · ${item.payload.title}`,
        subtitle: item.payload.status,
        areaId: item.payload.areaId ?? 'growth',
        tags: item.payload.tags,
        tone: item.payload.status === 'Reviewed' ? 'positive' : 'warning',
        routePath: `/p/decisions/item/${item.id}`,
      });
    }
  }
  return events;
};
