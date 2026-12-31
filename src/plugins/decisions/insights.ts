import {
  activityPoints,
  everyItem,
  featureEnabled,
  type Insights,
  rootOf,
} from '@core/plugins/live';
import type { DateRange, SpaceContext, TimelineEvent } from '@core/plugins/types';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { decidedDay, happenedWords, phaseOf, type Row, reviewDay, reviewsOf } from './engine';

const plugin = 'decisions';
const load = (c: SpaceContext) => everyItem<Row>(c, plugin);
const inside = (day: string | undefined, r: DateRange): day is string =>
  !!day && day >= r.startDate && day <= r.endDate;
const reviewed = (c: SpaceContext) => featureEnabled(c.settings, 'reviews');

export const series: Insights['series'] = async (c, r) => [
  {
    seriesId: 'decisions.logged',
    pluginId: plugin,
    label: 'Decisions & reviews',
    unit: 'entries',
    aggregation: 'sum',
    points: await activityPoints(c, plugin, r),
    correlatable: true,
  },
];

const looks = (rows: readonly Row[], r: DateRange) =>
  rows.flatMap((row) => reviewsOf(row.payload).filter((x) => inside(x.day, r))).length;
export const metrics: Insights['metrics'] = async (c) =>
  reviewed(c)
    ? [{ id: 'reviews', label: 'Decisions looked back on', unit: 'reviews', better: 'more' }]
    : [];
export const readMetric: Insights['readMetric'] = async (c, id, r) =>
  id === 'reviews' ? { value: looks(await load(c), r), asOf: r.endDate } : null;

export const digest: Insights['digest'] = async (c, r) => {
  const rows = (await load(c)).filter((x) => x.payload.kind === 'decision');
  const made = rows.filter((x) => inside(decidedDay(x, c.timezone), r)).length;
  const seen = reviewed(c) ? looks(rows, r) : 0;
  const open = rows.filter((x) => phaseOf(x.payload) === 'weighing').length;
  if (!made && !seen) return { headline: '', highlights: [] };
  const say = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
  const words = [
    ...say(made, 'decision made', 'decisions made'),
    ...say(seen, 'looked back on', 'looked back on'),
  ];
  return {
    headline: words.join(', '),
    highlights: say(open, 'question still open', 'questions still open'),
  };
};

/** What was decided, what wants an answer and what was looked back on, each on its local day. */
export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await load(c);
  const today = getTodayLocalDate(c.timezone);
  const reviews = reviewed(c);
  return rows.flatMap((row): TimelineEvent[] => {
    const p = row.payload;
    const event = (
      id: string,
      date: string | undefined,
      more: Pick<TimelineEvent, 'kind' | 'title' | 'subtitle' | 'tone'>,
    ): TimelineEvent[] =>
      inside(date, r)
        ? [
            {
              id: `decisions:${id}${row.id}`,
              uri: `trifena://${rootOf(c)}/${plugin}/items/${row.id}`,
              pluginId: plugin,
              date,
              areaId: p.areaId ?? 'growth',
              tags: p.tags,
              routePath: `/p/decisions/item/${row.id}`,
              ...more,
            },
          ]
        : [];
    if (p.kind === 'principle') {
      const day =
        Object.keys(p.activity).sort()[0] ?? getTodayLocalDate(c.timezone, new Date(row.createdAt));
      return featureEnabled(c.settings, 'principles')
        ? event('', day, {
            kind: 'reflection',
            title: p.title,
            subtitle: 'Principle',
            tone: 'accent',
          })
        : [];
    }
    const phase = phaseOf(p);
    if (phase === 'let_go') return [];
    if (phase === 'weighing')
      return event('by:', p.decideBy, {
        kind: 'milestone',
        title: `Decide: ${p.title}`,
        subtitle: 'Open question',
        tone: 'neutral',
      });
    const next = reviews ? reviewDay(p) : undefined;
    return [
      ...event('', decidedDay(row, c.timezone), {
        kind: 'reflection',
        title: `Decided: ${p.title}`,
        subtitle: p.chosen,
        tone: 'accent',
      }),
      ...(reviews ? reviewsOf(p) : []).flatMap((x) =>
        event(`look:${x.id}:`, x.day, {
          kind: 'reflection',
          title: `Looked back: ${p.title}`,
          subtitle: x.happened ? happenedWords[x.happened] : 'Review',
          tone: 'positive',
        }),
      ),
      ...event('review:', next, {
        kind: 'milestone',
        title: `Look back: ${p.title}`,
        subtitle: next && next < today ? 'Waiting for review' : 'Review',
        tone: 'neutral',
      }),
    ];
  });
};

export const facts: Insights['facts'] = async (c, { about }) => {
  if (!('day' in about) && !('tag' in about)) return [];
  const rows = (await load(c)).filter((x) => x.payload.kind === 'decision');
  const found =
    'day' in about
      ? rows.filter((x) => decidedDay(x, c.timezone) === about.day)
      : rows.filter((x) => x.payload.tags.includes(about.tag) && phaseOf(x.payload) !== 'let_go');
  return found.slice(0, 5).map((x) => ({
    id: x.id,
    pluginId: plugin,
    label: x.payload.title,
    formatted: phaseOf(x.payload) === 'weighing' ? 'Open question' : x.payload.chosen || 'Decided',
    uri: `trifena://${rootOf(c)}/${plugin}/items/${x.id}`,
  }));
};
