import type { Item } from '@core/data/items';
import { activityPoints, everyItem, type Insights, sum } from '@core/plugins/live';
import { type Goal, ratio } from './engine';

export const series: Insights['series'] = async (c, r) => [
  {
    pluginId: 'goals',
    seriesId: 'goals.steps',
    label: 'Steps toward goals',
    unit: 'steps',
    aggregation: 'sum',
    // Progress follows other modules, so comparing it with them would only find itself.
    correlatable: false,
    points: await activityPoints(c, 'goals', r),
  },
];
export const digest: Insights['digest'] = async (c, _r, rows) => {
  const goals = await everyItem<Item<Goal>>(c, 'goals');
  const active = goals.filter((g) => g.payload.state === 'Active');
  const closest = active.sort((a, b) => ratio(b.payload) - ratio(a.payload))[0];
  const steps = sum(rows[0]);
  if (!closest && !steps) return { headline: '', highlights: [] };
  return {
    headline: `${active.length} active ${active.length === 1 ? 'goal' : 'goals'}`,
    highlights: closest
      ? [
          `Closest: ${closest.payload.title}, ${Math.min(100, Math.round(ratio(closest.payload) * 100))}%`,
        ]
      : [],
  };
};
