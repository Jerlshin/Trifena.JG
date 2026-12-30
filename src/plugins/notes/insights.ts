import { activityPoints, type Insights, sum } from '@core/plugins/live';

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
