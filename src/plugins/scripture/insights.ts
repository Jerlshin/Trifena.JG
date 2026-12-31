import type { Item } from '@core/data/item';
import { readLog } from '@core/data/logs';
import { everyItem, featureEnabled, type Insights, rootOf, sum, within } from '@core/plugins/live';
import type { DateRange, Fact, SpaceContext, TimelineEvent } from '@core/plugins/types';
import { type LocalDateString as Day, getTodayLocalDate } from '@shared/dates/localDate';
import { type Entry, isPlan, isPrayer, isVerse, label, type Plan } from './engine';
import {
  type Kept,
  type Marks,
  type Note,
  passagesOf,
  placeIn,
  readingsIn,
  spotOf,
} from './readings';
import { topicsOf } from './topics';

const plugin = 'scripture';
const load = (c: SpaceContext) => everyItem<Item<Entry>>(c, plugin);
const recorded = (c: SpaceContext) => featureEnabled(c.settings, 'record');
/** Readings of everyone in this space. With the record switched off there are none. */
async function readingsOf(c: SpaceContext, r: DateRange): Promise<Kept[]> {
  if (!recorded(c)) return [];
  const all = readingsIn((await readLog<Note>(c, plugin, r)) as Marks);
  return all.filter((x) => x.day >= r.startDate && x.day <= r.endDate);
}
/** How often a plan was read on a day. The plan and the log both count it, and it is one reading. */
function countsOf(items: readonly Item<Entry>[], readings: readonly Kept[], r: DateRange) {
  const totals = new Map<string, number>();
  const plus = (day: string, n: number) => totals.set(day, (totals.get(day) ?? 0) + n);
  const logged = new Map<string, number>();
  for (const x of readings) {
    const key = x.plan ? `${x.plan} ${x.day}` : '';
    if (key) logged.set(key, (logged.get(key) ?? 0) + 1);
    else plus(x.day, 1);
  }
  for (const item of items) {
    if (isPrayer(item)) continue;
    for (const [day, n] of Object.entries(item.payload.activity)) {
      const key = `${item.id} ${day}`;
      plus(day, Math.max(n, logged.get(key) ?? 0));
      logged.delete(key);
    }
  }
  // What is left was read by someone who may not change the plan, or in a plan that is gone.
  for (const [key, n] of logged) plus(key.slice(key.lastIndexOf(' ') + 1), n);
  return within(totals, r);
}

export const series: Insights['series'] = async (c, r) => [
  {
    pluginId: plugin,
    seriesId: 'scripture.time',
    label: 'Passages kept or read',
    unit: 'passages',
    aggregation: 'sum',
    correlatable: true,
    better: 'more',
    points: countsOf(
      ...((await Promise.all([load(c), readingsOf(c, r)])) as [Item<Entry>[], Kept[]]),
      r,
    ),
  },
];
const chaptersIn = (readings: readonly Kept[]) =>
  readings
    .flatMap(passagesOf)
    .filter((p) => !p.verse)
    .reduce((n, p) => n + p.toChapter - p.chapter + 1, 0);

export const digest: Insights['digest'] = async (c, r, rows) => {
  const count = sum(rows[0]);
  if (!count) return { headline: '', highlights: [] };
  const [items, readings] = await Promise.all([load(c), readingsOf(c, r)]);
  const chapters = chaptersIn(readings);
  const answered = items.filter((i) => isPrayer(i) && inside(i.payload.answeredOn, r)).length;
  const current = items.find(
    (p): p is Item<Plan> => isPlan(p) && p.payload.done > 0 && p.payload.done < p.payload.days,
  );
  return {
    headline: `${count} ${count === 1 ? 'passage' : 'passages'} kept or read`,
    highlights: [
      ...(chapters ? [`${chapters} ${chapters === 1 ? 'chapter' : 'chapters'} read`] : []),
      ...(current && c.spaceType === 'personal'
        ? [`${current.payload.title}: ${current.payload.done} of ${current.payload.days} readings`]
        : []),
      ...(answered ? [`${answered} answered ${answered === 1 ? 'prayer' : 'prayers'}`] : []),
    ],
  };
};
const inside = (day: string | undefined, r: DateRange) =>
  !!day && day >= r.startDate && day <= r.endDate;

export const metrics: Insights['metrics'] = async (c, only) => {
  // Only a plan has to be looked up. The other two are always the same.
  const wanted = featureEnabled(c.settings, 'plans') && (!only || only.startsWith('plan:'));
  const plans = wanted ? (await load(c)).filter(isPlan) : [];
  return [
    { id: 'all', label: 'Passages kept or read', unit: 'passages', better: 'more' },
    ...(recorded(c)
      ? [
          {
            id: 'scripture.chapters',
            label: 'Chapters read',
            unit: 'chapters',
            better: 'more' as const,
          },
        ]
      : []),
    ...plans.map((p) => ({
      id: `plan:${p.id}`,
      label: `${p.payload.title} readings`,
      unit: 'readings',
      better: 'more' as const,
    })),
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const asOf = r.endDate;
  if (id === 'scripture.chapters') return { value: chaptersIn(await readingsOf(c, r)), asOf };
  if (!id.startsWith('plan:')) {
    const [first] = await series(c, r);
    return { value: sum(first), asOf };
  }
  const plan = (await load(c)).filter(isPlan).find((p) => `plan:${p.id}` === id);
  if (!plan) return null;
  if (c.spaceType !== 'circle') return { value: plan.payload.done, asOf };
  // In a circle a goal follows the place of whoever set it.
  const marks = (await readLog<Note>(c, plugin, {
    startDate: plan.payload.start,
    endDate: r.endDate,
  })) as Marks;
  return { value: placeIn(plan.payload, spotOf(plan, marks, c.viewerUid, true)).done, asOf };
};

const names = (list: string[]) =>
  list.length > 3 ? `${list.slice(0, 3).join(', ')} and ${list.length - 3} more` : list.join(', ');

export const timeline: Insights['timeline'] = async (c, r) => {
  const [items, readings] = await Promise.all([load(c), readingsOf(c, r)]);
  const root = `trifena://${rootOf(c)}/${plugin}/items`;
  const common = { pluginId: plugin, areaId: 'faith', kind: 'reflection' as const };
  const about = (item: Item<Entry>) => ({
    ...common,
    ...(item.payload.areaId ? { areaId: item.payload.areaId } : {}),
    uri: `${root}/${item.id}`,
    tags: item.payload.tags,
    routePath: `/p/scripture/item/${item.id}`,
  });
  const plans = new Map(items.filter(isPlan).map((p) => [p.id, p]));
  const byDay = new Map<string, Kept[]>();
  for (const x of readings) byDay.set(x.day, [...(byDay.get(x.day) ?? []), x]);
  const read = [...byDay].map(([day, all]): TimelineEvent => {
    const title = names([...new Set(all.flatMap(passagesOf).map(label))]);
    const plan = plans.get(all.find((x) => x.plan && plans.has(x.plan))?.plan ?? '');
    return {
      ...(plan
        ? about(plan)
        : { ...common, uri: `trifena://${rootOf(c)}/${plugin}`, routePath: '/p/scripture' }),
      id: `read_${day}`,
      date: day,
      title: `Read ${title}`,
      subtitle: plan?.payload.title ?? 'Scripture',
      tone: 'accent' as const,
    };
  });
  const rest = items.flatMap((item): TimelineEvent[] => {
    if (isPlan(item))
      // Before the record existed, or with it switched off, a plan knows only the day.
      return Object.entries(item.payload.activity)
        .filter(([day, n]) => n > 0 && inside(day, r) && !byDay.has(day))
        .map(([day]) => ({
          ...about(item),
          id: `${item.id}_${day}`,
          date: day,
          title: item.payload.title,
          subtitle: 'Reading',
          tone: 'accent' as const,
        }));
    if (isPrayer(item)) {
      const { status, answeredOn, answer, title } = item.payload;
      if (status !== 'Answered' || !answeredOn || !inside(answeredOn, r)) return [];
      return [
        {
          ...about(item),
          id: item.id,
          date: answeredOn,
          kind: 'memory' as const,
          title: `Answered: ${title}`,
          subtitle: answer || 'Prayer',
          tone: 'positive' as const,
        },
      ];
    }
    if (!isVerse(item)) return [];
    const day =
      Object.keys(item.payload.activity).sort()[0] ??
      getTodayLocalDate(c.timezone, new Date(item.createdAt));
    if (!inside(day, r)) return [];
    return [
      {
        ...about(item),
        id: item.id,
        date: day,
        title: label(item.payload),
        subtitle: item.payload.translation || 'Kept passage',
        tone: 'accent' as const,
      },
    ];
  });
  return [...read, ...rest];
};

export const facts: Insights['facts'] = async (c, { about }) => {
  const root = `trifena://${rootOf(c)}/${plugin}/items`;
  const items = await load(c);
  const prayers = featureEnabled(c.settings, 'prayers') ? items.filter(isPrayer) : [];
  const fact = (id: string, words: string, formatted: string, item?: Item<Entry>): Fact => ({
    id,
    pluginId: plugin,
    label: words,
    formatted,
    ...(item ? { uri: `${root}/${item.id}` } : {}),
  });
  if ('day' in about) {
    const day = about.day as Day;
    const readings = await readingsOf(c, { startDate: day, endDate: day });
    const read = names([...new Set(readings.flatMap(passagesOf).map(label))]);
    return [
      ...(read ? [{ ...fact('read', read, 'Read'), day }] : []),
      ...prayers
        .filter((p) => p.payload.status === 'Answered' && p.payload.answeredOn === day)
        .map((p) => ({ ...fact(p.id, p.payload.title, 'Answered', p), day })),
    ];
  }
  if ('tag' in about) {
    const kept = items.filter(isVerse).filter((v) => topicsOf(v.payload).includes(about.tag));
    const [only] = kept;
    if (!only) return [];
    const words = kept.length === 1 ? 'A verse on this' : 'Verses on this';
    const at = kept.length === 1 ? label(only.payload) : String(kept.length);
    return [
      { ...fact('topic', words, at, kept.length === 1 ? only : undefined), value: kept.length },
    ];
  }
  return prayers
    .filter((p) => p.payload.person?.uri === about.uri)
    .slice(0, 5)
    .map((p) =>
      fact(p.id, p.payload.title, p.payload.status === 'Active' ? 'Praying' : 'Answered', p),
    );
};
