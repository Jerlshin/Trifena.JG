import type { Item } from '@core/data/items';
import { activityPoints, everyItem, type Insights, rootOf, sum } from '@core/plugins/live';
import type { Task } from './engine';

export const timeline: Insights['timeline'] = async (c, r) => {
  const items = await everyItem<Item<Task>>(c, 'tasks');
  const out = [];
  for (const item of items) {
    const t = item.payload;
    if (t.due && t.due >= r.startDate && t.due <= r.endDate) {
      out.push({
        id: item.id,
        uri: `trifena://${rootOf(c)}/tasks/items/${item.id}`,
        pluginId: 'tasks',
        date: t.due,
        kind: t.stage === 'Done' ? ('log' as const) : ('schedule' as const),
        title: t.title,
        subtitle: t.stage === 'Done' ? 'Completed' : `${t.priority} priority`,
        areaId: t.areaId ?? 'growth',
        tags: t.tags,
        tone: t.stage === 'Done' ? ('positive' as const) : ('accent' as const),
        routePath: `/p/tasks/item/${item.id}`,
      });
    }
  }
  return out;
};

export const series: Insights['series'] = async (c, r) => [
  {
    pluginId: 'tasks',
    seriesId: 'tasks.done',
    label: 'Tasks finished',
    unit: 'tasks',
    aggregation: 'sum',
    correlatable: true,
    points: await activityPoints(c, 'tasks', r),
  },
];
export const digest: Insights['digest'] = async (c, r, rows) => {
  const done = sum(rows[0]);
  const items = await everyItem<Item<Task>>(c, 'tasks');
  const open = items.filter((i) => i.payload.stage !== 'Done');
  const high = items.filter(
    (i) =>
      i.payload.priority === 'high' &&
      Object.keys(i.payload.activity).some((d) => d >= r.startDate && d <= r.endDate),
  );
  return {
    headline: done ? `${done} ${done === 1 ? 'task' : 'tasks'} finished` : '',
    highlights: [
      ...high.slice(0, 1).map((i) => `Finished something important: ${i.payload.title}`),
      ...(open.length ? [`${open.length} still open, whenever you are ready`] : []),
    ],
  };
};
export const metrics: Insights['metrics'] = async (c) => {
  const items = await everyItem<Item<Task>>(c, 'tasks');
  const tags = [...new Set(items.flatMap((i) => i.payload.tags))].sort().slice(0, 30);
  return [
    { id: 'done', label: 'Tasks finished', unit: 'tasks' },
    ...tags.map((tag) => ({ id: `tag:${tag}`, label: `Finished with #${tag}`, unit: 'tasks' })),
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const tag = id.startsWith('tag:') ? id.slice(4) : null;
  const items = await everyItem<Item<Task>>(c, 'tasks');
  const value = items
    .filter((i) => tag === null || i.payload.tags.includes(tag))
    .flatMap((i) => Object.entries(i.payload.activity))
    .filter(([day]) => day >= r.startDate && day <= r.endDate)
    .reduce((total, [, n]) => total + n, 0);
  return { value, asOf: new Date().toISOString() };
};
