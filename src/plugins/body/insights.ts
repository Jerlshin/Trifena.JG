import { type Insights, monthsIn, overall, readOnce, within } from '@core/plugins/live';
import type { DateRange, NormalizedTimeSeries, SpaceContext } from '@core/plugins/types';
import type { BodyDay, BodyMonth } from './Body';

async function loadMarks(c: SpaceContext, r: DateRange): Promise<[string, BodyDay][]> {
  if (c.spaceType !== 'personal' || c.spaceId !== c.viewerUid) return [];
  const docs = await Promise.all(
    monthsIn(r).map((m) => readOnce<BodyMonth>(c, `users/${c.viewerUid}/bodyRollups/${m}`)),
  );
  return docs.flatMap((d) => Object.entries(d?.marks ?? {}));
}

export const series: Insights['series'] = async (c, r) => {
  const rows = await loadMarks(c, r);
  if (!rows.length) return [];
  const sleep = within(
    new Map(rows.filter(([, d]) => d.sleepHours > 0).map(([day, d]) => [day, d.sleepHours])),
    r,
  );
  const move = within(
    new Map(rows.filter(([, d]) => d.moveMins > 0).map(([day, d]) => [day, d.moveMins])),
    r,
  );
  return [
    {
      pluginId: 'body',
      seriesId: 'body.sleep',
      label: 'Sleep',
      unit: 'hours',
      aggregation: 'avg',
      correlatable: true,
      points: sleep,
    },
    {
      pluginId: 'body',
      seriesId: 'body.movement',
      label: 'Movement',
      unit: 'mins',
      aggregation: 'sum',
      correlatable: true,
      points: move,
    },
  ];
};

const amount = (s: NormalizedTimeSeries) =>
  s.seriesId === 'body.sleep'
    ? `${overall(s).toLocaleString(undefined, { maximumFractionDigits: 1 })} h a night`
    : `${Math.round(overall(s)).toLocaleString()} min`;
export const kpis: Insights['kpis'] = async (_c, _r, rows) =>
  rows.map((s) => ({
    id: s.seriesId,
    pluginId: 'body',
    label: s.label,
    value: overall(s),
    formattedValue: amount(s),
  }));
export const digest: Insights['digest'] = async (_c, _r, rows) => {
  const [first, ...rest] = rows.filter((s) => s.points.length);
  return {
    headline: first ? `${first.label}: ${amount(first)}` : '',
    highlights: rest.map((s) => `${s.label}: ${amount(s)}`),
  };
};

export const metrics: Insights['metrics'] = async (c) =>
  c.spaceType === 'personal'
    ? [
        { id: 'move_mins', label: 'Movement minutes', unit: 'mins' },
        { id: 'active_days', label: 'Active movement days', unit: 'days' },
      ]
    : [];

export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const rows = (await loadMarks(c, r)).filter(([d]) => d >= r.startDate && d <= r.endDate);
  const value =
    id === 'active_days'
      ? rows.filter(([, m]) => m.moveMins > 0).length
      : rows.reduce((s, [, m]) => s + m.moveMins, 0);
  return { value, asOf: new Date().toISOString() };
};

export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await loadMarks(c, r);
  return rows
    .filter(
      ([day, m]) => day >= r.startDate && day <= r.endDate && (m.moveMins > 0 || m.sleepHours > 0),
    )
    .map(([day, m]) => ({
      id: `body-${day}`,
      uri: `trifena://users/${c.viewerUid}/body/day/${day}`,
      pluginId: 'body',
      date: day,
      kind: 'log' as const,
      title: m.moveMins > 0 ? `${m.moveType}: ${m.moveMins} min` : `Recovery · ${m.recovery}`,
      subtitle: [m.sleepHours ? `${m.sleepHours}h sleep` : '', m.water ? `${m.water} glasses` : '']
        .filter(Boolean)
        .join(' · '),
      areaId: 'health',
      tone: 'positive' as const,
      routePath: '/p/body',
    }));
};
