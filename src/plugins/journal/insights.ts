import type { Item } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { entityUri, parseEntityUri } from '@core/links/types';
import { type Insights, monthsIn, readOnce, sum, within } from '@core/plugins/live';
import type { DateRange, Fact, SpaceContext } from '@core/plugins/types';
import {
  assertLocalDate,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { type Entry, hasPage, type Mark, type Moods, momentsIn, moods } from './engine';

/** Pages are only ever read by the person who wrote them, also when a circle asks. */
const own = (c: SpaceContext) => c.spaceType === 'personal' && c.spaceId === c.viewerUid;
async function marks(c: SpaceContext, r: DateRange): Promise<[string, Mark][]> {
  if (!own(c)) return [];
  const docs = await Promise.all(
    monthsIn(r).map((m) => readOnce<Moods>(c, `users/${c.viewerUid}/journalRollups/${m}`)),
  );
  return docs
    .flatMap((d) => Object.entries(d?.marks ?? {}))
    .filter(([day, m]) => day >= r.startDate && day <= r.endDate && hasPage(m));
}
export const series: Insights['series'] = async (c, r) => {
  const rows = await marks(c, r);
  if (!rows.length) return [];
  const points = (value: (m: Mark) => number) =>
    within(new Map(rows.filter(([, m]) => value(m) > 0).map(([day, m]) => [day, value(m)])), r);
  const rated = {
    pluginId: 'journal',
    unit: 'of 5',
    aggregation: 'avg' as const,
    correlatable: true,
  };
  return [
    { ...rated, seriesId: 'journal.mood', label: 'Mood', points: points((m) => m.mood ?? 0) },
    { ...rated, seriesId: 'journal.energy', label: 'Energy', points: points((m) => m.energy ?? 0) },
    {
      pluginId: 'journal',
      seriesId: 'journal.moments',
      label: 'Moments',
      unit: 'moments',
      aggregation: 'sum',
      correlatable: false,
      scale: 0,
      points: points(momentsIn),
    },
  ];
};
export const kpis: Insights['kpis'] = async (_c, _r, rows) =>
  rows
    .filter((s) => s.points.length)
    .map((s) => {
      const average = s.aggregation === 'avg';
      const value = average ? sum(s) / s.points.length : sum(s);
      return {
        id: s.seriesId,
        pluginId: 'journal',
        label: average ? `Average ${s.label.toLowerCase()}` : s.label,
        value,
        formattedValue: value.toLocaleString(undefined, { maximumFractionDigits: 1 }),
        unit: s.unit,
      };
    });
/** A count and a range. An average would call a week of highs and lows steady. */
export const digest: Insights['digest'] = async (c, r) => {
  const rows = await marks(c, r);
  if (!rows.length) return { headline: '', highlights: [] };
  const rated = rows.map(([, m]) => m).filter((m) => m.mood);
  const name = (n: number) => (moods[n - 1] ?? '').toLowerCase();
  const low = Math.min(...rated.map((m) => m.lo ?? m.mood ?? 0));
  const high = Math.max(...rated.map((m) => m.hi ?? m.mood ?? 0));
  const range = low === high ? `Mood: ${name(low)}` : `Mood from ${name(low)} to ${name(high)}`;
  return {
    headline: `${rows.length} ${rows.length === 1 ? 'day' : 'days'} in your journal`,
    highlights: rated.length ? [range] : [],
  };
};
const uriOf = (c: SpaceContext, id: string) =>
  entityUri(`users/${c.viewerUid}`, 'journal', 'items', id);
/** That a page exists, and never what it says. */
export const timeline: Insights['timeline'] = async (c, r) =>
  (await marks(c, r)).map(([day, m]) => {
    const n = momentsIn(m);
    return {
      id: day,
      uri: uriOf(c, day),
      pluginId: 'journal',
      date: assertLocalDate(day),
      kind: 'reflection' as const,
      title: 'A page in your journal',
      subtitle: n > 1 ? `${n} moments` : undefined,
      areaId: 'faith',
      tone: 'neutral' as const,
      routePath: `/p/journal/item/${day}`,
    };
  });

export const metrics: Insights['metrics'] = async (c) =>
  own(c) ? [{ id: 'days', label: 'Days written', unit: 'days', scale: 0 }] : [];
export const readMetric: Insights['readMetric'] = async (c, _id, r) => ({
  value: (await marks(c, r)).length,
  asOf: new Date().toISOString(),
});

/** The mood of a day as one word, and which days link to a record. Only in one's own space. */
export const facts: Insights['facts'] = async (c, { about }) => {
  if (!own(c) || 'tag' in about) return [];
  if ('day' in about) {
    const { day } = about;
    const [found] = await marks(c, { startDate: day, endDate: day });
    const mood = moods[(found?.[1].mood ?? 0) - 1];
    if (!mood) return [];
    return [
      { id: day, pluginId: 'journal', label: 'Mood', formatted: mood, day, uri: uriOf(c, day) },
    ];
  }
  const target = parseEntityUri(about.uri);
  const path = `users/${c.viewerUid}/modules/journal/items`;
  // Answered only from pages that are here for the Journal's own search. Nothing is read for it.
  if (!target || !(c.repo instanceof LocalDocuments) || !c.repo.holds(path)) return [];
  return (c.repo.peek<Item<Entry>>({ path, whole: true }) ?? []).flatMap(
    ({ id, deletedAt, payload: p }): Fact[] => {
      const linked = p.links.some(
        (l) => l.targetId === target.id && l.targetPlugin === target.pluginId,
      );
      if (deletedAt || p.conflictOf || !linked || !isValidLocalDate(p.day)) return [];
      const label = p.kind === 'week' ? `Week of ${format(p.day)}` : format(p.day);
      return [
        { id, pluginId: 'journal', label, formatted: 'Links here', day: p.day, uri: uriOf(c, id) },
      ];
    },
  );
};
