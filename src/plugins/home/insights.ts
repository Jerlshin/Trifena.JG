import { readLog } from '@core/data/logs';
import { entityUri } from '@core/links/types';
import { everyItem, featureEnabled, type Insights, rootOf, sum, within } from '@core/plugins/live';
import type { DateRange, Fact, SpaceContext, TimelineEvent } from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { toCsv } from '@shared/csv';
import {
  addDaysLocalDate as add,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { createMoney, formatMinorToPlainDecimal } from '@shared/money/minorUnits';
import {
  type Care,
  careOf,
  careWords,
  type Past,
  pastOf,
  type Row,
  rhythmWords,
  tagOf,
  type Work,
  warrantyWords,
} from './engine';
import { dayOr, warrantyDays } from './rhythm';

const on = (c: SpaceContext, part: string) => featureEnabled(c.settings, part);
/** A part that is switched off is not counted, listed or found anywhere. */
const records = async (c: SpaceContext) =>
  (await everyItem<Row>(c, 'home')).filter((r) =>
    on(c, r.payload.kind === 'chore' ? 'chores' : 'assets'),
  );
async function past(c: SpaceContext, rows: readonly Row[], r: DateRange): Promise<Past[]> {
  return pastOf(rows, await readLog<Work>(c, 'home', r)).filter(
    ({ day }) => day >= r.startDate && day <= r.endDate,
  );
}
const home = (c: SpaceContext) => c.currency ?? 'EUR';

export const series: Insights['series'] = async (c, r) => {
  const done = new Map<string, number>();
  for (const { day, work, times = 1 } of await past(c, await records(c), r))
    if (work.kind === 'done') done.set(day, (done.get(day) ?? 0) + times);
  return [
    {
      seriesId: 'home.completed',
      pluginId: 'home',
      label: 'Home care completed',
      unit: 'tasks',
      aggregation: 'sum',
      points: within(done, r),
      correlatable: true,
    },
  ];
};

export const digest: Insights['digest'] = async (c, r, all) => {
  const n = sum(all.find((s) => s.seriesId === 'home.completed'));
  const rows = await past(c, await records(c), r);
  const rooms = new Set(rows.filter((x) => x.work.kind === 'done').map((x) => x.of.payload.room));
  const spent = spentIn(rows, home(c));
  return {
    headline: n ? `${n} ${n === 1 ? 'job' : 'jobs'} done around the house` : '',
    highlights: [
      rooms.size > 1 ? `In ${rooms.size} rooms` : '',
      spent && on(c, 'costs') ? `${cash(spent, home(c))} noted for upkeep` : '',
    ].filter(Boolean),
  };
};
const spentIn = (rows: readonly Past[], currency: string) =>
  rows.reduce((n, { work }) => n + (work.currency === currency ? (work.minor ?? 0) : 0), 0);

export const metrics: Insights['metrics'] = async (c) => [
  { id: 'home.done', label: 'Jobs done around the house', unit: 'jobs', better: 'more' },
  // Only costs in the home currency can be added up, and the name says so.
  ...(on(c, 'costs')
    ? [
        {
          id: 'home.spent',
          label: `Upkeep costs noted in ${home(c)}`,
          unit: home(c),
          currency: home(c),
          better: 'less' as const,
        },
      ]
    : []),
];
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  if (id !== 'home.done' && !(id === 'home.spent' && on(c, 'costs'))) return null;
  const rows = await past(c, await records(c), r);
  const value =
    id === 'home.spent'
      ? spentIn(rows, home(c))
      : rows.reduce((n, { work, times = 1 }) => n + (work.kind === 'done' ? times : 0), 0);
  return { value, asOf: r.endDate };
};

export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await records(c);
  const root = rootOf(c);
  const today = getTodayLocalDate(c.timezone);
  const about = ({ id, payload: p }: Row) => ({
    uri: entityUri(root, 'home', 'items', id),
    pluginId: 'home',
    areaId: p.areaId ?? 'home',
    tags: p.tags,
    routePath: `/p/home/item/${id}`,
  });
  const events: TimelineEvent[] = [];
  const costs = on(c, 'costs');
  for (const { key, of, day, work, times } of await past(c, rows, r)) {
    if (work.kind === 'skip' || work.kind === 'share') continue;
    const cost = costs && work.minor && work.currency ? cash(work.minor, work.currency) : '';
    events.push({
      ...about(of),
      id: `home:${key ?? `${of.id}:${day}`}`,
      date: day,
      kind: 'log',
      title: `${work.kind === 'repair' ? 'Repaired' : 'Done'} · ${of.payload.title}`,
      subtitle: [
        of.payload.room,
        times && times > 1 ? `${times} times` : '',
        work.mins ? `${work.mins} min` : '',
        cost,
        work.line,
      ]
        .filter(Boolean)
        .join(' · '),
      tone: 'positive',
    });
  }
  const inside = (day: string) => day >= r.startDate && day <= r.endDate;
  for (const row of rows) {
    const { payload: p } = row;
    if (p.kind === 'chore') {
      const care = careOf(row, today);
      if (!care.due) continue;
      // What has waited for a while belongs to today, and never to a day that has passed.
      const day = care.ready ? today : care.due;
      if (inside(day))
        events.push({
          ...about(row),
          id: `home:due:${row.id}`,
          date: day,
          kind: 'schedule',
          title: p.title,
          subtitle: [p.room, care.ready ? careWords(care, today) : rhythmWords(p)].join(' · '),
          ...(p.mins ? { minutes: p.mins } : {}),
          tone: 'neutral',
        });
      continue;
    }
    const until = dayOr(p.warrantyUntil);
    if (!until) continue;
    const early = add(until, -warrantyDays);
    if (inside(early))
      events.push({
        ...about(row),
        id: `home:warranty-soon:${row.id}`,
        date: early,
        kind: 'schedule',
        title: `Warranty of ${p.title} ends in ${warrantyDays} days`,
        subtitle: `Until ${format(until, undefined, { dateStyle: 'medium' })}`,
        tone: 'neutral',
      });
    if (inside(until))
      events.push({
        ...about(row),
        id: `home:warranty:${row.id}`,
        date: until,
        kind: 'milestone',
        title: `Warranty ends · ${p.title}`,
        subtitle: p.room,
        tone: 'warning',
      });
  }
  return events;
};

export const facts: Insights['facts'] = async (c, { about }) => {
  const rows = await records(c);
  const root = rootOf(c);
  const today = getTodayLocalDate(c.timezone);
  const uri = (id: string) => entityUri(root, 'home', 'items', id);
  const fact = (row: Row, formatted: string, id = row.id): Fact => ({
    id,
    pluginId: 'home',
    label: row.payload.title,
    formatted,
    uri: uri(row.id),
  });
  if ('day' in about) {
    const { day } = about;
    if (!isValidLocalDate(day)) return [];
    const done = (await past(c, rows, { startDate: day, endDate: day }))
      .filter(({ work }) => work.kind === 'done' || work.kind === 'repair')
      .map(({ key, of, work }) => ({
        ...fact(of, work.kind === 'repair' ? 'Repaired' : 'Done', key ?? of.id),
        day,
      }));
    return done.slice(0, 8);
  }
  const words = (row: Row) =>
    row.payload.kind === 'chore'
      ? careWords(careOf(row, today), today)
      : (warrantyWords(row.payload.warrantyUntil, today) ?? row.payload.room);
  return rows
    .filter(({ id, payload: p }) =>
      'tag' in about
        ? p.tags.includes(about.tag) || (p.kind === 'asset' && tagOf(p.title) === about.tag)
        : p.links.some((l) => l.uri === about.uri) ||
          (!!p.asset && uri(p.asset.targetId) === about.uri && uri(id) !== about.uri),
    )
    .slice(0, 5)
    .map((row) => fact(row, words(row)));
};

export const exportCsv: Insights['exportCsv'] = async (c) => {
  if (c.spaceType !== 'personal' || c.spaceId !== c.viewerUid) return [];
  const rows = await everyItem<Row>(c, 'home');
  const today = getTodayLocalDate(c.timezone);
  const all = pastOf(
    rows,
    await readLog<Work>(c, 'home', { startDate: '2000-01-01', endDate: today }),
  );
  const amount = (minor?: number, currency?: string) =>
    minor && currency
      ? [formatMinorToPlainDecimal(createMoney(minor, currency)), currency]
      : ['', ''];
  const by = (kind: string) => rows.filter((r) => r.payload.kind === kind);
  const file = (name: string, header: string[], lines: (string | number)[][]) =>
    lines.length
      ? [{ filename: `trifena-upkeep-${name}.csv`, csvContent: toCsv(header, lines) }]
      : [];
  const care = (row: Row): Care => careOf(row, today);
  return [
    ...file(
      'chores',
      ['Chore', 'Room', 'Rhythm', 'Last done', 'Next', 'Usual minutes', 'Belongs to', 'Notes'],
      by('chore').map((row) => {
        const { payload: p } = row;
        return [
          p.title,
          p.room,
          rhythmWords(p),
          care(row).item.payload.lastDone ?? '',
          care(row).due ?? '',
          p.mins ?? '',
          p.asset?.label ?? '',
          p.body,
        ];
      }),
    ),
    ...file(
      'assets',
      [
        'Asset',
        'Room',
        'Brand',
        'Model',
        'Serial',
        'Bought',
        'Price',
        'Currency',
        'Shop',
        'Warranty until',
        'Manual',
        'Parts',
        'Notes',
      ],
      by('asset').map(({ payload: p }) => [
        p.title,
        p.room,
        p.brand ?? '',
        p.model ?? '',
        p.serial ?? '',
        p.purchaseDate ?? '',
        ...amount(p.minor, p.currency),
        p.shop ?? '',
        p.warrantyUntil ?? '',
        p.manual ?? '',
        (p.parts ?? []).map((x) => [x.name, x.code].filter(Boolean).join(' ')).join('; '),
        p.body,
      ]),
    ),
    ...file(
      'history',
      ['Date', 'What', 'Room', 'Kind', 'Times', 'Minutes', 'Cost', 'Currency', 'Note'],
      all.map(({ day, of, work, times = 1 }) => [
        day,
        of.payload.title,
        of.payload.room,
        { done: 'Done', skip: 'Left out', repair: 'Repair', share: '' }[work.kind],
        times,
        work.mins ?? '',
        ...amount(work.minor, work.currency),
        work.line ?? '',
      ]),
    ),
  ];
};
