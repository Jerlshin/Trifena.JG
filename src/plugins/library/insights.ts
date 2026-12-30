import type { Item } from '@core/data/items';
import { entityUri } from '@core/links/types';
import { activityPoints, everyItem, type Insights, rootOf } from '@core/plugins/live';
import type { TimelineEvent } from '@core/plugins/types';
import type { LibraryEntry } from './Library';

export const series: Insights['series'] = async (c, r) => [
  {
    seriesId: 'library.sessions',
    pluginId: 'library',
    label: 'Reading & learning touches',
    unit: 'sessions',
    aggregation: 'sum',
    points: await activityPoints(c, 'library', r),
    correlatable: true,
  },
];

export const metrics: Insights['metrics'] = async () => [
  { id: 'library.finished', label: 'Library works finished', unit: 'works' },
  { id: 'library.books_finished', label: 'Books finished', unit: 'books' },
];

export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const rows = await everyItem<Item<LibraryEntry>>(c, 'library');
  const finished = rows.filter(
    (item) =>
      item.payload.status === 'Finished' &&
      (!item.payload.finishedOn ||
        (item.payload.finishedOn >= r.startDate && item.payload.finishedOn <= r.endDate)),
  );
  if (id === 'library.finished') return { value: finished.length, asOf: r.endDate };
  if (id === 'library.books_finished') {
    return {
      value: finished.filter((item) => item.payload.mediaType === 'Book').length,
      asOf: r.endDate,
    };
  }
  return null;
};

export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await everyItem<Item<LibraryEntry>>(c, 'library');
  const root = rootOf(c);
  const events: TimelineEvent[] = [];
  for (const item of rows) {
    const day = item.payload.finishedOn;
    if (!day || day < r.startDate || day > r.endDate) continue;
    events.push({
      id: `library:${item.id}`,
      uri: entityUri(root, 'library', 'items', item.id),
      pluginId: 'library',
      date: day,
      kind: 'milestone',
      title: `Finished · ${item.payload.title}`,
      subtitle: [item.payload.mediaType, item.payload.creator].filter(Boolean).join(' · '),
      areaId: item.payload.areaId ?? 'growth',
      tags: item.payload.tags,
      tone: 'positive',
      routePath: `/p/library/item/${item.id}`,
    });
  }
  return events;
};
