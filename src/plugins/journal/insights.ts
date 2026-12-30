import { type Insights, monthsIn, readOnce, within } from '@core/plugins/live';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import { type Moods, moods } from './engine';

async function marks(c: SpaceContext, r: DateRange) {
  // Moods are only ever read by the person who recorded them.
  if (c.spaceType !== 'personal' || c.spaceId !== c.viewerUid) return [];
  const docs = await Promise.all(
    monthsIn(r).map((m) => readOnce<Moods>(c, `users/${c.viewerUid}/journalRollups/${m}`)),
  );
  return docs.flatMap((d) => Object.entries(d?.marks ?? {}));
}
export const series: Insights['series'] = async (c, r) => {
  const rows = await marks(c, r);
  if (!rows.length) return [];
  const points = (field: 'mood' | 'energy') =>
    within(new Map(rows.filter(([, m]) => m[field] > 0).map(([day, m]) => [day, m[field]])), r);
  const shared = {
    pluginId: 'journal',
    unit: 'of 5',
    aggregation: 'avg' as const,
    correlatable: true,
  };
  return [
    { ...shared, seriesId: 'journal.mood', label: 'Mood', points: points('mood') },
    { ...shared, seriesId: 'journal.energy', label: 'Energy', points: points('energy') },
  ];
};
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
export const kpis: Insights['kpis'] = async (_c, _r, rows) =>
  rows
    .filter((s) => s.points.length)
    .map((s) => {
      const value = mean(s.points.map((p) => p.value));
      return {
        id: s.seriesId,
        pluginId: 'journal',
        label: `Average ${s.label.toLowerCase()}`,
        value,
        formattedValue: value.toLocaleString(undefined, { maximumFractionDigits: 1 }),
        unit: 'of 5',
      };
    });
export const digest: Insights['digest'] = async (_c, _r, rows) => {
  const mood = rows[0]?.points ?? [];
  if (!mood.length) return { headline: '', highlights: [] };
  const best = mood.reduce((a, b) => (b.value > a.value ? b : a));
  return {
    headline: `${mood.length} ${mood.length === 1 ? 'check-in' : 'check-ins'}, mostly ${(moods[Math.round(mean(mood.map((p) => p.value))) - 1] ?? 'steady').toLowerCase()}`,
    highlights: [
      `Brightest day: ${new Intl.DateTimeFormat(undefined, { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${best.date}T12:00:00Z`))}`,
    ],
  };
};
export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await marks(c, r);
  return rows
    .filter(([day, m]) => day >= r.startDate && day <= r.endDate && (m.mood > 0 || m.energy > 0))
    .map(([day, m]) => ({
      id: day,
      uri: `trifena://users/${c.viewerUid}/journal/items/${day}`,
      pluginId: 'journal',
      date: day,
      kind: 'reflection' as const,
      title: m.mood ? `Mood: ${moods[m.mood - 1] ?? 'Steady'}` : 'Daily check-in',
      subtitle: m.energy ? `Energy ${m.energy}/5` : undefined,
      areaId: 'faith',
      tone: m.mood >= 4 ? ('positive' as const) : ('neutral' as const),
      routePath: '/p/journal',
    }));
};

export const metrics: Insights['metrics'] = async (c) =>
  c.spaceType === 'personal' ? [{ id: 'days', label: 'Days with a check-in', unit: 'days' }] : [];
export const readMetric: Insights['readMetric'] = async (c, _id, r) => ({
  value: (await marks(c, r)).filter(
    ([day, m]) => day >= r.startDate && day <= r.endDate && m.mood > 0,
  ).length,
  asOf: new Date().toISOString(),
});
