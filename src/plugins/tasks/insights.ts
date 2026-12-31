import { activityPoints, everyItem, type Insights, rootOf, sum, within } from '@core/plugins/live';
import type { SpaceContext } from '@core/plugins/types';
import { toCsv } from '@shared/csv';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  getTodayLocalDate,
  listDaysLocalDate,
} from '@shared/dates/localDate';
import { describe } from '@shared/repeat';
import { median } from '@shared/stats';
import { finishes, isOpen, nameKey, projects, type Row, ruleOf, span } from './engine';

const all = (c: SpaceContext) => everyItem<Row>(c, 'tasks');
const plural = (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`;

/** The day it is due, and every day it was finished on. */
export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await all(c);
  return rows.flatMap((row) => {
    const t = row.payload;
    const event = {
      id: row.id,
      uri: `trifena://${rootOf(c)}/tasks/items/${row.id}`,
      pluginId: 'tasks',
      title: t.title,
      areaId: t.areaId ?? 'growth',
      tags: t.tags,
      routePath: `/p/tasks/item/${row.id}`,
    };
    const inside = (day: string) => day >= r.startDate && day <= r.endDate;
    const due =
      isOpen(t) && t.due && inside(t.due)
        ? [
            {
              ...event,
              date: t.due as string,
              kind: 'schedule' as const,
              tone: 'accent' as const,
              ...(t.at ? { at: t.at } : {}),
              ...(t.estimateMins ? { minutes: t.estimateMins } : {}),
              subtitle: t.waiting
                ? `Waiting for ${t.waiting}`
                : t.priority === 'high'
                  ? 'Due · high priority'
                  : 'Due',
            },
          ]
        : [];
    const done = finishes(row, c.timezone)
      .filter((f) => inside(f.day))
      .map((f) => ({
        ...event,
        date: f.day as string,
        kind: 'log' as const,
        tone: 'positive' as const,
        subtitle: f.times > 1 ? `Finished ${f.times} times` : 'Finished',
      }));
    return [...due, ...done];
  });
};

async function focus(c: SpaceContext) {
  const minutes = new Map<string, number>();
  for (const { payload } of await all(c))
    for (const [day, n] of Object.entries(payload.spent ?? {}))
      minutes.set(day, (minutes.get(day) ?? 0) + n);
  return minutes;
}
export const series: Insights['series'] = async (c, r) => {
  const end = assertLocalDate(r.endDate);
  const twelve = { startDate: add(end, -83), endDate: r.endDate };
  const [points, before, minutes] = await Promise.all([
    activityPoints(c, 'tasks', r),
    activityPoints(c, 'tasks', twelve),
    focus(c),
  ]);
  const byDay = new Map(before.map((p) => [p.date, p.value]));
  const usual = before.length
    ? median(listDaysLocalDate(add(end, -83), end).map((d) => byDay.get(d) ?? 0))
    : null;
  return [
    {
      pluginId: 'tasks',
      seriesId: 'tasks.done',
      label: 'Tasks finished',
      unit: 'tasks',
      aggregation: 'sum',
      correlatable: true,
      better: 'more',
      ...(usual === null ? {} : { usual }),
      points,
    },
    {
      pluginId: 'tasks',
      seriesId: 'tasks.focus',
      label: 'Minutes of focus',
      unit: 'min',
      aggregation: 'sum',
      correlatable: true,
      points: within(minutes, r),
    },
  ];
};

export const digest: Insights['digest'] = async (c, r, rows) => {
  const done = sum(rows.find((s) => s.seriesId === 'tasks.done'));
  const minutes = sum(rows.find((s) => s.seriesId === 'tasks.focus'));
  const items = await all(c);
  const open = items.filter((i) => isOpen(i.payload)).length;
  const high = items.find(
    (i) =>
      i.payload.priority === 'high' &&
      Object.keys(i.payload.activity).some((d) => d >= r.startDate && d <= r.endDate),
  );
  return {
    headline: done ? `${plural(done)} finished` : '',
    highlights: [
      ...(high ? [`Finished something important: ${high.payload.title}`] : []),
      ...(minutes ? [`${span(minutes)} of focus`] : []),
      ...(open ? [`${open} still open, whenever you are ready`] : []),
    ],
  };
};

/** Finished tasks: all of them, with one tag, or in one project. */
export const metrics: Insights['metrics'] = async (c, only) => {
  const items = await all(c);
  const tags = [...new Set(items.flatMap((i) => i.payload.tags))].sort();
  // A list to choose from stays short. What a goal follows already is found however long it is.
  const offered = (option: { id: string }, i: number) => i < 30 || option.id === only;
  const one = (id: string, label: string) => ({
    id,
    label,
    unit: 'tasks',
    better: 'more' as const,
  });
  return [
    one('done', 'Tasks finished'),
    ...tags.map((tag) => one(`tag:${tag}`, `Finished with #${tag}`)).filter(offered),
    ...projects(items)
      .map((p) => one(`project:${nameKey(p.name)}`, `Finished in ${p.name}`))
      .filter(offered),
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const [kind, ...rest] = id.split(':');
  const name = rest.join(':');
  if (!['done', 'tag', 'project'].includes(kind ?? '')) return null;
  const value = (await all(c))
    .map((i) => i.payload)
    .filter((t) => kind !== 'tag' || t.tags.includes(name))
    .filter((t) => kind !== 'project' || nameKey(t.project) === name)
    .flatMap((t) => Object.entries(t.activity))
    .filter(([day]) => day >= r.startDate && day <= r.endDate)
    .reduce((total, [, n]) => total + n, 0);
  return { value, asOf: new Date().toISOString() };
};

export const facts: Insights['facts'] = async (c, { about, range }) => {
  const rows = await all(c);
  const inside = (day: string) => !range || (day >= range.startDate && day <= range.endDate);
  if ('day' in about) {
    const done = rows.filter((r) => finishes(r, c.timezone).some((f) => f.day === about.day));
    if (!done.length) return [];
    const titles = done.map((r) => r.payload.title);
    const more = titles.length > 3 ? ` and ${titles.length - 3} more` : '';
    return [
      {
        id: `tasks.day.${about.day}`,
        pluginId: 'tasks',
        label: `${plural(done.length)} finished`,
        formatted: titles.slice(0, 3).join(', ') + more,
        value: done.length,
        day: about.day,
      },
    ];
  }
  const mine = rows.filter(({ payload: t }) =>
    'tag' in about
      ? t.tags.includes(about.tag)
      : t.links.some(
          (l) => l.uri === about.uri || (!l.uri && about.uri.endsWith(`/items/${l.targetId}`)),
        ),
  );
  const open = mine.filter((r) => isOpen(r.payload)).length;
  const done = mine
    .flatMap((r) => finishes(r, c.timezone))
    .filter((f) => inside(f.day))
    .reduce((n, f) => n + f.times, 0);
  if (!open && !done) return [];
  return [
    {
      id: `tasks.${'tag' in about ? about.tag : about.uri}`,
      pluginId: 'tasks',
      label: 'Tasks',
      formatted: [open && `${open} open`, done && `${done} finished`].filter(Boolean).join(', '),
      value: open,
    },
  ];
};

export const exportCsv: Insights['exportCsv'] = async (c) => {
  const today = getTodayLocalDate(c.timezone);
  const rows = (await all(c)).map((row) => {
    const t = row.payload;
    const rule = ruleOf(t);
    const days = finishes(row, c.timezone);
    return [
      t.title,
      t.stage === 'Done' ? 'Finished' : t.waiting ? `Waiting for ${t.waiting}` : t.stage,
      t.project ?? '',
      t.section ?? '',
      t.due ?? '',
      t.at ?? '',
      t.from ?? '',
      rule ? describe(rule, undefined, t.anchor) : '',
      t.priority,
      t.tags.join(' '),
      t.estimateMins ?? '',
      Object.values(t.spent ?? {}).reduce((n, m) => n + m, 0) || '',
      days.filter((d) => d.day <= today).reduce((n, d) => n + d.times, 0),
      days
        .map((d) => d.day)
        .sort()
        .at(-1) ?? '',
      t.subtasks.map((s) => `${s.done ? '[x]' : '[ ]'} ${s.title}`).join('; '),
      t.notes ?? '',
    ];
  });
  const header = [
    'Task',
    'State',
    'Project',
    'Section',
    'Due',
    'Time',
    'Not before',
    'Repeats',
    'Priority',
    'Tags',
    'Estimate in minutes',
    'Focus in minutes',
    'Times finished',
    'Last finished',
    'Steps',
    'Notes',
  ];
  return [{ filename: 'trifena-tasks.csv', csvContent: toCsv(header, rows) }];
};
