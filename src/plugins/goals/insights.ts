import type { Item } from '@core/data/items';
import { activityPoints, everyItem, type Insights, rootOf, sum } from '@core/plugins/live';
import { type Goal, ratio } from './engine';

export const timeline: Insights['timeline'] = async (c, r) => {
  const goals = await everyItem<Item<Goal>>(c, 'goals');
  return goals
    .filter((g) => g.payload.due && g.payload.due >= r.startDate && g.payload.due <= r.endDate)
    .map((g) => ({
      id: g.id,
      uri: `trifena://${rootOf(c)}/goals/items/${g.id}`,
      pluginId: 'goals',
      date: g.payload.due ?? r.endDate,
      kind: 'milestone' as const,
      title: g.payload.title,
      subtitle: `${Math.min(100, Math.round(ratio(g.payload) * 100))}% · ${g.payload.state}`,
      areaId: g.payload.areaId ?? 'growth',
      tags: g.payload.tags,
      tone: g.payload.state === 'Reached' ? ('positive' as const) : ('accent' as const),
      routePath: `/p/goals/item/${g.id}`,
    }));
};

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
