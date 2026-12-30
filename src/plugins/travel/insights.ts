import type { Item } from '@core/data/items';
import { everyItem, type Insights, rootOf } from '@core/plugins/live';
import type { Trip } from './Travel';

export const series: Insights['series'] = async (c, r) => {
  const trips = await everyItem<Item<Trip>>(c, 'travel');
  const points = trips
    .filter((t) => t.payload.startDate >= r.startDate && t.payload.startDate <= r.endDate)
    .map((t) => ({ date: t.payload.startDate, value: 1 }));
  return [
    {
      pluginId: 'travel',
      seriesId: 'travel.trips',
      label: 'Trips',
      unit: 'trips',
      aggregation: 'sum',
      correlatable: false,
      points,
    },
  ];
};

export const timeline: Insights['timeline'] = async (c, r) => {
  const trips = await everyItem<Item<Trip>>(c, 'travel');
  return trips
    .filter((t) => t.payload.endDate >= r.startDate && t.payload.startDate <= r.endDate)
    .map((t) => ({
      id: t.id,
      uri: `trifena://${rootOf(c)}/travel/items/${t.id}`,
      pluginId: 'travel',
      date: t.payload.startDate,
      endDate: t.payload.endDate,
      kind: 'milestone' as const,
      title: `${t.payload.title} · ${t.payload.destination}`,
      subtitle: `${t.payload.phase} · ${t.payload.currency} · #${t.payload.envelopeTag}`,
      areaId: 'us',
      tags: [t.payload.envelopeTag, ...t.payload.tags],
      tone: 'shared' as const,
      routePath: `/p/travel/item/${t.id}`,
    }));
};
