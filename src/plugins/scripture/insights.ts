import type { Item } from '@core/data/items';
import { activityPoints, everyItem, type Insights, rootOf, sum } from '@core/plugins/live';
import { type Entry, isPlan, isPrayer, isVerse } from './engine';

export const timeline: Insights['timeline'] = async (c, r) => {
  const items = await everyItem<Item<Entry>>(c, 'scripture');
  const out = [];
  for (const item of items) {
    const day = Object.keys(item.payload.activity).sort().at(-1);
    if (!day || day < r.startDate || day > r.endDate) continue;
    out.push({
      id: item.id,
      uri: `trifena://${rootOf(c)}/scripture/items/${item.id}`,
      pluginId: 'scripture',
      date: day,
      kind: 'reflection' as const,
      title: isPrayer(item) ? `Prayer: ${item.payload.title}` : item.payload.title,
      subtitle: isPrayer(item)
        ? item.payload.status
        : isPlan(item)
          ? `${item.payload.done} of ${item.payload.days} readings`
          : isVerse(item)
            ? item.payload.translation || 'Kept passage'
            : 'Scripture',
      areaId: 'faith',
      tags: item.payload.tags,
      tone: 'accent' as const,
      routePath: `/p/scripture/item/${item.id}`,
    });
  }
  return out;
};

export const series: Insights['series'] = async (c, r) => [
  {
    pluginId: 'scripture',
    seriesId: 'scripture.time',
    label: 'Passages kept or read',
    unit: 'passages',
    aggregation: 'sum',
    correlatable: true,
    points: await activityPoints(c, 'scripture', r),
  },
];
export const digest: Insights['digest'] = async (c, _r, rows) => {
  const count = sum(rows[0]);
  if (!count) return { headline: '', highlights: [] };
  const plans = (await everyItem<Item<Entry>>(c, 'scripture')).filter(isPlan);
  const current = plans.find((p) => p.payload.done > 0 && p.payload.done < p.payload.days);
  return {
    headline: `${count} ${count === 1 ? 'passage' : 'passages'} kept or read`,
    highlights: current
      ? [`${current.payload.title}: ${current.payload.done} of ${current.payload.days} readings`]
      : [],
  };
};
export const metrics: Insights['metrics'] = async (c) => {
  const plans = (await everyItem<Item<Entry>>(c, 'scripture')).filter(isPlan);
  return [
    { id: 'all', label: 'Passages kept or read', unit: 'passages' },
    ...plans.map((p) => ({
      id: `plan:${p.id}`,
      label: `${p.payload.title} readings`,
      unit: 'readings',
    })),
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const asOf = new Date().toISOString();
  if (!id.startsWith('plan:'))
    return {
      value: (await activityPoints(c, 'scripture', r)).reduce((total, p) => total + p.value, 0),
      asOf,
    };
  const plan = (await everyItem<Item<Entry>>(c, 'scripture'))
    .filter(isPlan)
    .find((p) => `plan:${p.id}` === id);
  return plan ? { value: plan.payload.done, asOf } : null;
};
