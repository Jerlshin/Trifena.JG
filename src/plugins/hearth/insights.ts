import { readLog } from '@core/data/logs';
import { entityUri } from '@core/links/types';
import { everyItem, featureEnabled, type Insights, rootOf, sum, within } from '@core/plugins/live';
import type { DateRange, Fact, SpaceContext, TimelineEvent } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { type HearthEntry, isHome, type Meal, mealsOf, type Row, slotNames } from './engine';

const parts = { grocery: 'groceries', recipe: 'meals', wishlist: 'wishlists' } as const;
/** A part that is switched off is not counted, listed or found anywhere. */
const shown = (c: SpaceContext, kind: HearthEntry['kind']) =>
  featureEnabled(c.settings, parts[kind]);
const records = async (c: SpaceContext) =>
  (await everyItem<Row>(c, 'hearth')).filter((r) => shown(c, r.payload.kind));
async function meals(c: SpaceContext, r: DateRange) {
  if (!shown(c, 'recipe')) return [];
  return mealsOf(await readLog<Meal>(c, 'hearth', r)).filter(
    (m) => m.day >= r.startDate && m.day <= r.endDate,
  );
}

export const series: Insights['series'] = async (c, r) => {
  const [rows, eaten] = await Promise.all([records(c), meals(c, r)]);
  const all = new Map<string, number>();
  const cooked = new Map<string, number>();
  const count = (to: Map<string, number>, day: string, n: number) =>
    to.set(day, (to.get(day) ?? 0) + n);
  for (const { payload } of rows)
    for (const [day, n] of Object.entries(payload.activity ?? {})) count(all, day, n);
  for (const meal of eaten.filter(isHome)) {
    count(all, meal.day, 1);
    count(cooked, meal.day, 1);
  }
  const base = { pluginId: 'hearth', aggregation: 'sum', correlatable: true } as const;
  return [
    {
      ...base,
      seriesId: 'hearth.activity',
      label: 'Hearth & meals',
      unit: 'updates',
      points: within(all, r),
    },
    ...(shown(c, 'recipe')
      ? [
          {
            ...base,
            seriesId: 'hearth.cooked',
            label: 'Meals cooked at home',
            unit: 'meals',
            points: within(cooked, r),
          },
        ]
      : []),
  ];
};

export const digest: Insights['digest'] = async (c, r, all) => {
  const cooked = sum(all.find((s) => s.seriesId === 'hearth.cooked'));
  const bought = (await records(c)).filter(
    ({ payload: p }) => p.boughtOn && p.boughtOn >= r.startDate && p.boughtOn <= r.endDate,
  ).length;
  const lines = [
    cooked ? `${cooked} ${cooked === 1 ? 'meal' : 'meals'} cooked at home` : '',
    bought ? `${bought} ${bought === 1 ? 'thing' : 'things'} bought` : '',
  ].filter(Boolean);
  return { headline: lines[0] ?? '', highlights: lines.slice(1) };
};

export const metrics: Insights['metrics'] = async (c) =>
  shown(c, 'recipe')
    ? [{ id: 'hearth.cooked', label: 'Meals cooked at home', unit: 'meals', better: 'more' }]
    : [];
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  if (id !== 'hearth.cooked' || !shown(c, 'recipe')) return null;
  return { value: (await meals(c, r)).filter(isHome).length, asOf: r.endDate };
};

export const timeline: Insights['timeline'] = async (c, r) => {
  const [rows, eaten] = await Promise.all([records(c), meals(c, r)]);
  const root = rootOf(c);
  const known = new Map(rows.map((row) => [row.id, row]));
  const events: TimelineEvent[] = [];
  for (const meal of eaten.filter(isHome)) {
    const recipe = known.get(meal.recipe ?? '');
    events.push({
      id: `hearth:meal:${meal.key}`,
      uri: entityUri(root, 'hearth', 'items', recipe?.id ?? meal.key),
      pluginId: 'hearth',
      date: meal.day,
      kind: 'log',
      title: `Cooked · ${meal.title}`,
      subtitle: slotNames[meal.slot],
      areaId: recipe?.payload.areaId ?? 'home',
      tags: recipe?.payload.tags ?? [],
      tone: 'neutral',
      routePath: recipe ? `/p/hearth/item/${recipe.id}` : '/p/hearth',
    });
  }
  for (const { id, payload: p } of rows) {
    const { revealAt } = p;
    if (p.kind !== 'wishlist' || !revealAt || revealAt < r.startDate || revealAt > r.endDate)
      continue;
    // The day belongs to the wish. Whether anybody took care of it is never said here.
    events.push({
      id: `hearth:wish:${id}`,
      uri: entityUri(root, 'hearth', 'items', id),
      pluginId: 'hearth',
      date: revealAt,
      kind: 'milestone',
      title: `Wish day · ${p.title}`,
      subtitle: p.priceHint || 'Hearth',
      areaId: p.areaId ?? 'home',
      tags: p.tags,
      tone: 'shared',
      routePath: `/p/hearth/item/${id}`,
    });
  }
  return events;
};

export const facts: Insights['facts'] = async (c, { about }) => {
  const root = rootOf(c);
  const uri = (id: string) => entityUri(root, 'hearth', 'items', id);
  if ('day' in about) {
    const { day } = about;
    if (!isValidLocalDate(day)) return [];
    return (await meals(c, { startDate: day, endDate: day })).map(
      (m): Fact => ({
        id: m.key,
        pluginId: 'hearth',
        label: m.title,
        formatted: slotNames[m.slot],
        day,
        ...(m.recipe ? { uri: uri(m.recipe) } : {}),
      }),
    );
  }
  const names = { grocery: 'To buy', recipe: 'Recipe', wishlist: 'Wish' };
  return (await records(c))
    .filter(({ payload: p }) => p.kind !== 'grocery' || !p.checked)
    .filter(({ payload: p }) =>
      'tag' in about ? p.tags.includes(about.tag) : p.links.some((l) => l.uri === about.uri),
    )
    .slice(0, 5)
    .map((r) => ({
      id: r.id,
      pluginId: 'hearth',
      label: r.payload.title,
      formatted: names[r.payload.kind],
      uri: uri(r.id),
    }));
};
