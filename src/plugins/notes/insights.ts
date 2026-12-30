import type { Item } from '@core/data/items';
import { activityPoints, everyItem, type Insights, rootOf, sum } from '@core/plugins/live';
import type { Note } from './engine';

export const timeline: Insights['timeline'] = async (c, r) => {
  const notes = await everyItem<Item<Note>>(c, 'notes');
  const out = [];
  for (const item of notes) {
    const n = item.payload;
    if (n.capsule && !n.capsule.opened) {
      if (n.capsule.unlockDate >= r.startDate && n.capsule.unlockDate <= r.endDate) {
        out.push({
          id: item.id,
          uri: `trifena://${rootOf(c)}/notes/items/${item.id}`,
          pluginId: 'notes',
          date: n.capsule.unlockDate,
          kind: 'memory' as const,
          title: `Time capsule opens: ${n.title}`,
          areaId: n.areaId ?? 'growth',
          tags: n.tags,
          tone: 'shared' as const,
          routePath: `/p/notes/item/${item.id}`,
        });
      }
      continue;
    }
    const day = Object.keys(n.activity).sort().at(-1) ?? item.updatedAt.slice(0, 10);
    if (day >= r.startDate && day <= r.endDate) {
      out.push({
        id: item.id,
        uri: `trifena://${rootOf(c)}/notes/items/${item.id}`,
        pluginId: 'notes',
        date: day,
        kind: 'reflection' as const,
        title: n.title || 'Untitled note',
        subtitle: n.body.split('\n').find(Boolean)?.slice(0, 90),
        areaId: n.areaId ?? 'growth',
        tags: n.tags,
        tone: 'neutral' as const,
        routePath: `/p/notes/item/${item.id}`,
      });
    }
  }
  return out;
};

export const series: Insights['series'] = async (c, r) => [
  {
    pluginId: 'notes',
    seriesId: 'notes.written',
    label: 'Notes started',
    unit: 'notes',
    aggregation: 'sum',
    correlatable: true,
    points: await activityPoints(c, 'notes', r),
  },
];
export const digest: Insights['digest'] = async (_c, _r, rows) => {
  const count = sum(rows[0]);
  return {
    headline: count ? `${count} ${count === 1 ? 'note' : 'notes'} started` : '',
    highlights: [],
  };
};
export const metrics: Insights['metrics'] = async () => [
  { id: 'written', label: 'Notes started', unit: 'notes' },
];
export const readMetric: Insights['readMetric'] = async (c, _id, r) => ({
  value: (await activityPoints(c, 'notes', r)).reduce((total, p) => total + p.value, 0),
  asOf: new Date().toISOString(),
});
