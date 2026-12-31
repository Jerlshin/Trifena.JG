import { everyItem, featureEnabled, type Insights, rootOf, within } from '@core/plugins/live';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
  getUserTimezone,
} from '@shared/dates/localDate';
import {
  dayGap,
  kindNames,
  kindOf,
  lasting,
  momentsOf,
  moves,
  nightsAway,
  type Row,
  span,
  zoneName,
} from './engine';

const plugin = 'travel';
const nightsId = 'travel.nights';
/** Nights already slept. Tonight counts from tomorrow on. */
async function nights(c: SpaceContext, r: DateRange) {
  const last = add(getTodayLocalDate(c.timezone), -1);
  const [to = last] = [last, r.endDate as Day].sort();
  return nightsAway(await everyItem<Row>(c, plugin), r.startDate as Day, to);
}
export const series: Insights['series'] = async (c, r) => {
  const begun = new Map<string, number>();
  for (const { payload } of await everyItem<Row>(c, plugin))
    begun.set(payload.startDate, (begun.get(payload.startDate) ?? 0) + 1);
  const common = { pluginId: plugin, aggregation: 'sum' as const, correlatable: false };
  return [
    {
      ...common,
      seriesId: 'travel.trips',
      label: 'Trips',
      unit: 'trips',
      points: within(begun, r),
    },
    {
      ...common,
      seriesId: nightsId,
      label: 'Nights away',
      unit: 'nights',
      points: within(await nights(c, r), r),
    },
  ];
};
export const metrics: Insights['metrics'] = async () => [
  { id: nightsId, label: 'Nights away', unit: 'nights' },
];
export const readMetric: Insights['readMetric'] = async (c, id, r) =>
  id === nightsId ? { value: (await nights(c, r)).size, asOf: r.endDate } : null;

/** The whole trip as one stretch, and every booking on the day and hour of its own place. */
export const timeline: Insights['timeline'] = async (c, r) => {
  const trips = await everyItem<Row>(c, plugin);
  const bookings = featureEnabled(c.settings, 'bookings');
  const home = c.timezone ?? getUserTimezone();
  return trips.flatMap(({ id, payload: t }) => {
    const common = {
      uri: `trifena://${rootOf(c)}/travel/items/${id}`,
      pluginId: plugin,
      areaId: t.areaId ?? 'us',
      tags: [...new Set([t.envelopeTag, ...t.tags])].filter(Boolean),
      tone: 'shared' as const,
      routePath: `/p/travel/item/${id}`,
    };
    const where = t.destination && t.destination !== t.title ? ` · ${t.destination}` : '';
    const moments = bookings
      ? momentsOf(t, home).filter((m) => m.day >= r.startDate && m.day <= r.endDate)
      : [];
    return [
      ...(t.endDate >= r.startDate && t.startDate <= r.endDate
        ? [
            {
              ...common,
              id,
              date: t.startDate,
              endDate: t.endDate,
              kind: 'milestone' as const,
              title: `${t.title}${where}`,
              subtitle: span(t),
            },
          ]
        : []),
      ...moments.map(({ id: moment, booking, edge, day, at, tz, label }) => ({
        ...common,
        id: `${id}_${moment}`,
        date: day,
        kind: 'schedule' as const,
        title: `${label}: ${booking.title}`,
        subtitle: [
          kindNames[kindOf(booking)],
          at && tz !== home ? `${zoneName(tz)} time` : '',
          edge === 'end' && moves(kindOf(booking)) ? dayGap(booking) : '',
          t.title,
        ]
          .filter(Boolean)
          .join(' · '),
        ...(at ? { at } : {}),
        // The length belongs to a journey. A week in a room is no appointment.
        ...(edge === 'start' && moves(kindOf(booking)) && lasting(booking, home)
          ? { minutes: lasting(booking, home) }
          : {}),
      })),
    ];
  });
};
