import { parseEntityUri } from '@core/links/types';
import {
  activityPoints,
  everyItem,
  featureEnabled,
  type Insights,
  rootOf,
  sum,
} from '@core/plugins/live';
import type { Aim, Fact, SpaceContext, TimelineEvent } from '@core/plugins/types';
import { toCsv } from '@shared/csv';
import {
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import {
  aimOf,
  currencyOf,
  type Goal,
  isCounted,
  isKept,
  levels,
  percent,
  reachedOn,
  scaleOf,
  standing,
  toText,
} from './engine';
import { historyOf, isOwn, type Row, readWeeks, standings } from './reading';

const partsOf = (c: SpaceContext) => ({
  milestones: featureEnabled(c.settings, 'milestones'),
  reviews: featureEnabled(c.settings, 'reviews'),
});
const uriOf = (c: SpaceContext, id: string) => `trifena://${rootOf(c)}/goals/items/${id}`;
const todayOf = (c: SpaceContext) => getTodayLocalDate(c.timezone);
/** How far it is, in the words its own page uses. */
const farWords = (goal: Goal, value: number) =>
  isCounted(goal) ? standing(goal, value) : `${percent(goal, value)}% · ${standing(goal, value)}`;

export const timeline: Insights['timeline'] = async (c, r) => {
  const goals = await everyItem<Row>(c, 'goals');
  const { milestones, reviews } = partsOf(c);
  const inside = (day: string | null | undefined): day is Day =>
    !!day && day >= r.startDate && day <= r.endDate;
  const event = (
    { id, payload: g }: Row,
    more: Partial<TimelineEvent> & Pick<TimelineEvent, 'date' | 'kind'>,
  ): TimelineEvent => ({
    id,
    uri: uriOf(c, id),
    pluginId: 'goals',
    title: g.title,
    areaId: g.areaId ?? 'growth',
    tags: g.tags,
    tone: 'accent',
    routePath: `/p/goals/item/${id}`,
    ...more,
  });
  const events: TimelineEvent[] = [];
  // A goal that was reached is remembered on that day, and no longer on the one it was meant for.
  const due = goals.filter(({ payload: g }) =>
    inside(g.state === 'Reached' ? (g.finish?.day ?? g.due) : g.due),
  );
  const now = await standings(c, due, todayOf(c));
  due.forEach((row, i) => {
    const { payload: g } = row;
    const value = now[i]?.value ?? g.progress.value;
    const reached = g.state === 'Reached';
    events.push(
      event(row, {
        date: (reached && g.finish?.day) || g.due || r.endDate,
        kind: 'milestone',
        subtitle: `${reached ? 'Reached' : g.state === 'Resting' ? 'Resting' : 'Its date'} · ${farWords(g, value)}`,
        tone: reached ? 'positive' : 'accent',
      }),
    );
  });
  for (const row of goals) {
    const { payload: g } = row;
    if (milestones)
      g.milestones.forEach((m, i) => {
        const date = m.done ? m.doneOn : g.state === 'Active' ? m.due : undefined;
        if (inside(date))
          events.push(
            event(row, {
              id: `${row.id}-${m.id ?? i}`,
              date,
              kind: 'milestone',
              title: m.title,
              subtitle: `${m.done ? 'Milestone reached' : 'Milestone'} · ${g.title}`,
              tone: m.done ? 'positive' : 'accent',
            }),
          );
      });
    if (reviews && g.state === 'Active' && g.review !== 'None' && inside(g.nextReview))
      events.push(
        event(row, {
          id: `${row.id}-review`,
          date: g.nextReview,
          kind: 'schedule',
          subtitle: 'Time to look at this goal again',
          tone: 'neutral',
        }),
      );
  }
  // The history costs a read, so it is asked only when a review can lie in these days.
  if (reviews && isOwn(c) && goals.some((g) => (g.payload.reviewedOn ?? '') >= r.startDate)) {
    const history = await historyOf(
      c,
      goals.map((g) => ({ ...g, payload: { ...g.payload, start: assertLocalDate(r.startDate) } })),
      assertLocalDate(r.endDate),
    ).catch(() => undefined);
    const looked = new Map<Day, Row[]>();
    for (const row of history ? goals : [])
      for (const e of history?.(row) ?? [])
        if (e.kind === 'review' && inside(e.day))
          looked.set(e.day, [...new Set([...(looked.get(e.day) ?? []), row])]);
    for (const [date, rows] of looked) {
      const [first] = rows;
      if (!first) continue;
      events.push(
        event(first, {
          id: `goals-review-${date}`,
          ...(rows.length > 1 ? { uri: `trifena://${rootOf(c)}/goals/day/${date}` } : {}),
          date,
          kind: 'reflection',
          title: `Looked back on ${rows.length === 1 ? first.payload.title : `${rows.length} goals`}`,
          subtitle:
            rows.length > 1
              ? rows
                  .slice(0, 4)
                  .map((g) => g.payload.title)
                  .join(', ')
              : undefined,
          tone: 'neutral',
          ...(rows.length > 1 ? { routePath: '/p/goals' } : {}),
        }),
      );
    }
  }
  return events;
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
export const digest: Insights['digest'] = async (c, r, rows) => {
  const goals = await everyItem<Row>(c, 'goals');
  const within = (day?: string) => !!day && day >= r.startDate && day <= r.endDate;
  const active = goals.filter((g) => g.payload.state === 'Active');
  const reached = goals.filter(
    (g) => g.payload.state === 'Reached' && within(g.payload.finish?.day),
  );
  const steps = sum(rows[0]);
  if (!active.length && !reached.length && !steps) return { headline: '', highlights: [] };
  const now = await standings(c, active, todayOf(c));
  const [closest] = active
    .map((g, i) => ({ g: g.payload, value: now[i]?.value ?? g.payload.progress.value }))
    .filter(({ g }) => !isKept(g) && (isCounted(g) || g.milestones.length > 0))
    .sort((a, b) => percent(b.g, b.value) - percent(a.g, a.value));
  const kept: string[] = [];
  for (const { payload: g } of active.filter((a) => isKept(a.payload) && a.payload.metric)) {
    const week = { from: assertLocalDate(r.startDate), to: assertLocalDate(r.endDate) };
    if (week.from < g.start) continue;
    const [read] = await readWeeks(
      c,
      g,
      [{ ...week, whole: true, running: false }],
      todayOf(c),
    ).catch(() => []);
    if ((read?.value ?? 0) >= aimOf(g)) kept.push(g.title);
  }
  const done = partsOf(c).milestones
    ? goals.flatMap((g) => g.payload.milestones.filter((m) => m.done && within(m.doneOn)))
    : [];
  return {
    headline: active.length
      ? `${active.length} active ${active.length === 1 ? 'goal' : 'goals'}`
      : `${reached.length} ${reached.length === 1 ? 'goal' : 'goals'} reached`,
    highlights: [
      ...reached.map((g) => `Reached: ${g.payload.title}`),
      ...(done.length ? [`Milestones: ${done.map((m) => m.title).join(', ')}`] : []),
      ...(kept.length ? [`Kept up: ${kept.join(', ')}`] : []),
      ...(closest ? [`Closest: ${closest.g.title}, ${percent(closest.g, closest.value)}%`] : []),
    ],
  };
};

/** What a goal knows about a tag, a record it follows or is linked with, or a day. */
export const facts: Insights['facts'] = async (c, { about }) => {
  const goals = await everyItem<Row>(c, 'goals');
  if ('day' in about) {
    const steps = partsOf(c).milestones
      ? goals.flatMap((g) =>
          g.payload.milestones
            .filter((m) => m.doneOn === about.day)
            .map((m, i) => ({
              id: `${g.id}-${m.id ?? i}`,
              pluginId: 'goals',
              label: m.title,
              formatted: 'Milestone',
              day: about.day,
              uri: uriOf(c, g.id),
            })),
        )
      : [];
    const reached = goals
      .filter((g) => g.payload.finish?.day === about.day && g.payload.state === 'Reached')
      .map((g) => ({
        id: g.id,
        pluginId: 'goals',
        label: g.payload.title,
        formatted: 'Reached',
        day: about.day,
        uri: uriOf(c, g.id),
      }));
    return [...reached, ...steps];
  }
  const target = 'uri' in about ? parseEntityUri(about.uri) : undefined;
  const mine = goals.filter(({ payload: g }) => {
    if (g.state === 'Resting') return false;
    if ('tag' in about) return g.tags.includes(about.tag);
    if (!target) return false;
    return (
      (g.metric?.plugin === target.pluginId && g.metric.id.split(':').includes(target.id)) ||
      g.links.some((l) => l.targetPlugin === target.pluginId && l.targetId === target.id)
    );
  });
  const chosen = mine
    .sort((a, b) => (a.payload.soon ?? '9999').localeCompare(b.payload.soon ?? '9999'))
    .slice(0, 5);
  const now = await standings(c, chosen, todayOf(c));
  return chosen.map(
    (g, i): Fact => ({
      id: g.id,
      pluginId: 'goals',
      label: g.payload.title,
      formatted:
        g.payload.state === 'Reached'
          ? 'Reached'
          : standing(g.payload, now[i]?.value ?? g.payload.progress.value),
      uri: uriOf(c, g.id),
    }),
  );
};

const month = 365.25 / 12;
/** Goals under way that count upward with a measure, as what an even pace asks of each month. */
export const aims: Insights['aims'] = async (c, { plugin, id }) => {
  const today = todayOf(c);
  return (await everyItem<Row>(c, 'goals')).flatMap(({ id: goal, payload: g }): Aim[] => {
    const follows = g.metric?.plugin === plugin && g.metric.id === id;
    if (!follows || g.state !== 'Active' || (g.direction ?? 'up') !== 'up') return [];
    if (!g.due || g.due < today || g.start > today || g.due <= g.start) return [];
    const whole = (aimOf(g) - (g.from ?? 0)) / 10 ** scaleOf(g);
    const months = (diff(g.start, g.due) + 1) / month;
    // A goal shorter than a month asks for all of it in that one.
    const perMonth = Math.round((whole / Math.max(1, months)) * 10) / 10;
    return perMonth > 0 ? [{ id: goal, label: g.title, perMonth }] : [];
  });
};

/** Two tables: the goals as they stand, and everything noted on the way. */
export const exportCsv: Insights['exportCsv'] = async (c) => {
  const goals = await everyItem<Row>(c, 'goals');
  if (!goals.length) return [];
  const today = todayOf(c);
  const now = await standings({ ...c, thrifty: false }, goals, today);
  const text = (g: Goal, value: number) => toText(value, currencyOf(g), scaleOf(g));
  const unit = (g: Goal) => currencyOf(g) || g.unit;
  const history = isOwn(c) ? await historyOf(c, goals, today) : () => [];
  return [
    {
      filename: 'trifena-goals.csv',
      csvContent: toCsv(
        ['title', 'state', 'direction', 'start', 'due', 'reached', 'now', 'target', 'unit', 'why'],
        goals.map(({ payload: g }, i) => [
          g.title,
          g.state,
          g.direction ?? 'up',
          g.start,
          g.due ?? '',
          g.state === 'Reached' ? (reachedOn(g) ?? '') : '',
          isCounted(g) ? text(g, now[i]?.value ?? g.progress.value) : '',
          isCounted(g) ? text(g, aimOf(g)) : '',
          isCounted(g) ? unit(g) : '',
          g.body,
        ]),
      ),
    },
    {
      filename: 'trifena-goals-history.csv',
      csvContent: toCsv(
        ['goal', 'day', 'what', 'change', 'stands at', 'unit', 'note'],
        goals.flatMap((row) => {
          const { payload: g } = row;
          const at = new Map(levels(g, history(row), c.timezone).map((l) => [l.key, l]));
          return history(row).map((e) => {
            const level = at.get(e.key);
            return [
              g.title,
              e.day,
              e.kind === 'review' ? `review: ${e.said ?? ''}` : e.kind,
              e.kind === 'add' && level ? text(g, level.moved) : '',
              level && e.kind !== 'review' ? text(g, level.value) : '',
              unit(g),
              e.note ?? '',
            ];
          });
        }),
      ),
    },
  ];
};
