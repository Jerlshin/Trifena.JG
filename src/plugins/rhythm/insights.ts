import type { Item } from '@core/data/items';
import { activityPoints, everyItem, type Insights, rootOf } from '@core/plugins/live';
import { assertLocalDate } from '@shared/dates/localDate';
import { occurrencesIn, type RhythmEntry } from './engine';

export const series: Insights['series'] = async (c, r) => [
  {
    pluginId: 'rhythm',
    seriesId: 'rhythm.events',
    label: 'Scheduled events',
    unit: 'events',
    aggregation: 'sum',
    correlatable: false,
    points: await activityPoints(c, 'rhythm', r),
  },
];

export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await everyItem<Item<RhythmEntry>>(c, 'rhythm');
  return rows.flatMap((i) =>
    occurrencesIn(i.payload, assertLocalDate(r.startDate), assertLocalDate(r.endDate)).map(
      (date) => ({
        id: i.id,
        uri: `trifena://${rootOf(c)}/rhythm/items/${i.id}`,
        pluginId: 'rhythm',
        date,
        kind: i.payload.kind === 'countdown' ? ('milestone' as const) : ('schedule' as const),
        title: i.payload.title,
        subtitle: i.payload.time
          ? `${i.payload.time}${i.payload.durationMins ? ` · ${i.payload.durationMins}m` : ''}`
          : i.payload.kind,
        areaId: i.payload.areaId ?? 'growth',
        tags: i.payload.tags,
        tone: i.payload.kind === 'countdown' ? ('shared' as const) : ('accent' as const),
        routePath: `/p/rhythm/item/${i.id}`,
      }),
    ),
  );
};
