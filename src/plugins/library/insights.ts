import { type Mark, readLog } from '@core/data/logs';
import { entityUri } from '@core/links/types';
import {
  activityPoints,
  everyItem,
  featureEnabled,
  type Insights,
  rootOf,
  within,
} from '@core/plugins/live';
import type { DateRange, Fact, SpaceContext, TimelineEvent } from '@core/plugins/types';
import { toCsv } from '@shared/csv';
import {
  type LocalDateString as Day,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import {
  byWork,
  count,
  dailyOf,
  dayWords,
  type Ending,
  type Entry,
  endOf,
  formatOf,
  list,
  type Past,
  pastOf,
  placeWords,
  quotesOf,
  type Row,
  type Time,
  timesOf,
  unitWords,
} from './engine';
import { isOwn } from './store';

const plugin = 'library';
const on = (c: SpaceContext, part: string) => featureEnabled(c.settings, part);
const rowsOf = (c: SpaceContext) => everyItem<Row>(c, plugin);
const logOf = async (c: SpaceContext, r: DateRange) =>
  byWork((await readLog<Entry>(c, plugin, r)) as Record<string, Mark<Entry>>);
const inside = (day: string | undefined, r: DateRange) =>
  !!day && day >= r.startDate && day <= r.endDate;

/** Times a work was finished in these days. One with only a year counts once the whole year does. */
function endsIn(end: string | undefined, r: DateRange, today: Day) {
  if (!end) return false;
  if (end.length === 10) return inside(end, r);
  const last = `${end}-12-31`;
  return r.startDate <= `${end}-01-01` && r.endDate >= (last < today ? last : today);
}
/** Earlier times stand only in the log, and most works have none. Then no log has to be read. */
const hasEarlier = ({ payload: p }: Row) => (p.times ?? 0) > (p.status === 'Finished' ? 1 : 0);
async function endings(c: SpaceContext, r: DateRange) {
  const rows = await rowsOf(c);
  const today = getTodayLocalDate(c.timezone);
  const circle = c.spaceType === 'circle';
  const log = circle || (isOwn(c) && rows.some(hasEarlier)) ? await logOf(c, r) : undefined;
  return rows.flatMap((item) => {
    const all = timesOf(item, pastOf(item, log)).filter((t) => endsIn(t.end, r, today));
    // The day on the record is the newer one when both are about the same reading.
    return all.length ? [{ item, times: all }] : [];
  });
}

export const series: Insights['series'] = async (c, r) => {
  if (!on(c, 'sessions')) return [];
  const totals = new Map((await activityPoints(c, plugin, r)).map((p) => [p.date, p.value]));
  // In a circle someone who may not change a work still has reading days of their own.
  if (c.spaceType === 'circle') {
    const rows = await rowsOf(c);
    const log = await logOf(c, r);
    for (const item of rows) {
      const days = new Set(pastOf(item, log).reads.map((x) => x.day));
      for (const day of days)
        if (!item.payload.activity[day]) totals.set(day, (totals.get(day) ?? 0) + 1);
    }
  }
  return [
    {
      seriesId: 'library.sessions',
      pluginId: plugin,
      label: 'Reading days',
      unit: 'sessions',
      aggregation: 'sum',
      points: within(totals, r),
      correlatable: true,
    },
  ];
};
/** Days whose number still holds edits, from before reading days were kept apart. */
const editsIn = ({ payload: p }: Row, r: DateRange) =>
  Object.keys(p.activity).some((day) => inside(day, r) && (p.since === undefined || day < p.since));

export const digest: Insights['digest'] = async (c, r, all) => {
  const points = all.find((s) => s.seriesId === 'library.sessions')?.points ?? [];
  const days = points.filter((p) => p.value > 0).length;
  const done = await endings(c, r);
  const names = done.map((d) => d.item.payload.title);
  const mixed = on(c, 'sessions') && days > 0 && (await rowsOf(c)).some((i) => editsIn(i, r));
  return {
    headline: days
      ? `Reading on ${count(days, 'day')}`
      : names.length
        ? `${count(names.length, 'work')} finished`
        : '',
    highlights: [
      names.length
        ? `Finished ${list(names.length > 3 ? [...names.slice(0, 3), 'others'] : names)}`
        : '',
      mixed ? 'Before this update, edits were counted too' : '',
    ].filter(Boolean),
  };
};

export const metrics: Insights['metrics'] = async (c) => [
  { id: 'library.finished', label: 'Library works finished', unit: 'works', better: 'more' },
  { id: 'library.books_finished', label: 'Books finished', unit: 'books', better: 'more' },
  ...(on(c, 'sessions')
    ? [
        { id: 'library.pages', label: 'Pages read', unit: 'pages', better: 'more' as const },
        {
          id: 'library.hours',
          label: 'Hours with books, films and courses',
          unit: 'hours',
          better: 'more' as const,
          scale: 1 as const,
        },
      ]
    : []),
];
const sum = (values: Iterable<number>) => [...values].reduce((n, v) => n + v, 0);
/** What was read on days that were noted, and what was still left when a work was finished. */
async function pages(c: SpaceContext, r: DateRange) {
  const rows = await rowsOf(c);
  const log = await logOf(c, r);
  const today = getTodayLocalDate(c.timezone);
  let total = 0;
  for (const item of rows) {
    if (item.payload.unit !== 'pages') continue;
    const past = pastOf(item, log);
    const reads = past.reads.filter((x) => x.unit === 'pages' && inside(x.day, r));
    for (const by of new Set(reads.map((x) => x.by)))
      total += sum(dailyOf(reads.filter((x) => x.by === by)).values());
    for (const t of timesOf(item, past))
      if (endsIn(t.end, r, today)) total += t.key ? (t.rest ?? 0) : item.payload.total;
  }
  return total;
}
/** Tenths of an hour: minutes that were noted, and works that are counted in minutes or hours. */
async function hours(c: SpaceContext, r: DateRange) {
  const log = await logOf(c, r);
  let mins = 0;
  for (const item of await rowsOf(c)) {
    for (const x of pastOf(item, log).reads) {
      if (!inside(x.day, r)) continue;
      const long = Math.max(0, x.to - x.from);
      mins += x.mins ?? (x.unit === 'minutes' ? long : x.unit === 'hours' ? long * 60 : 0);
    }
  }
  return Math.round(mins / 6);
}
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const asOf = r.endDate;
  if (id === 'library.finished' || id === 'library.books_finished') {
    const done = (await endings(c, r)).filter(
      ({ item }) => id === 'library.finished' || formatOf(item.payload) === 'Book',
    );
    // In a circle a work that two people finished is still one work.
    const each = c.spaceType === 'circle' ? done.length : sum(done.map((d) => d.times.length));
    return { value: each, asOf };
  }
  if (!on(c, 'sessions') || (c.spaceType === 'personal' && !isOwn(c))) return null;
  if (id === 'library.pages') return { value: await pages(c, r), asOf };
  if (id === 'library.hours') return { value: await hours(c, r), asOf };
  return null;
};

export const timeline: Insights['timeline'] = async (c, r) => {
  const rows = await rowsOf(c);
  const root = rootOf(c);
  const done = new Map((await endings(c, r)).map((d) => [d.item.id, d.times]));
  const events: TimelineEvent[] = [];
  for (const { id, payload: p } of rows) {
    const about = [formatOf(p), p.creator].filter(Boolean).join(' · ');
    const event = (
      kind: string,
      date: string,
      title: string,
      more: Partial<TimelineEvent> = {},
    ): TimelineEvent => ({
      id: `library:${kind}:${id}:${date}`,
      uri: entityUri(root, plugin, 'items', id),
      pluginId: plugin,
      date,
      kind: 'log',
      title,
      subtitle: about,
      areaId: p.areaId ?? 'growth',
      tags: p.tags,
      tone: 'neutral',
      routePath: `/p/library/item/${id}`,
      ...more,
    });
    const ends = new Set(
      (done.get(id) ?? []).flatMap((t) => (t.end?.length === 10 ? [t.end] : [])),
    );
    for (const day of ends)
      events.push(
        event('finished', day, `Finished · ${p.title}`, { kind: 'milestone', tone: 'positive' }),
      );
    // Read in one day, it is told once.
    const { startedOn } = p;
    if (startedOn && isValidLocalDate(startedOn) && inside(startedOn, r) && !ends.has(startedOn))
      events.push(event('started', startedOn, `Started · ${p.title}`));
    const until = p.borrowed?.until;
    if (on(c, 'borrowed') && until && isValidLocalDate(until) && inside(until, r))
      events.push(
        event('due', until, `Goes back · ${p.title}`, {
          kind: 'schedule',
          subtitle: `To ${p.borrowed?.from}`,
          tone: 'accent',
        }),
      );
  }
  return events;
};

const endWords = ({ end = '' }: Time, today: Day) =>
  end.length === 10
    ? `Finished ${dayWords(end as Day, today)}`
    : end
      ? `Finished in ${end}`
      : 'Finished';
export const facts: Insights['facts'] = async (c, { about }) => {
  const rows = await rowsOf(c);
  const today = getTodayLocalDate(c.timezone);
  const root = rootOf(c);
  const fact = (item: Row, formatted: string): Fact => ({
    id: item.id,
    pluginId: plugin,
    label: item.payload.title,
    formatted,
    uri: entityUri(root, plugin, 'items', item.id),
  });
  if ('day' in about) {
    const { day } = about;
    const ended = rows.filter((i) => i.payload.finishedOn === day);
    // The log is asked only when something was read that day.
    const some =
      on(c, 'sessions') && isOwn(c)
        ? rows.filter(
            ({ payload: p }) => p.activity[day] && p.since !== undefined && day >= p.since,
          )
        : [];
    const log = some.length ? await logOf(c, { startDate: day, endDate: day }) : undefined;
    const read = some.flatMap((item) => {
      if (ended.includes(item)) return [];
      const reads = pastOf(item, log).reads.filter((x) => x.day === day && x.unit !== 'percent');
      const total = sum(dailyOf(reads).values());
      return total ? [{ ...fact(item, unitWords(total, reads[0]?.unit ?? 'pages')), day }] : [];
    });
    return [...ended.map((i) => ({ ...fact(i, 'Finished'), day })), ...read].slice(0, 8);
  }
  const stands = (item: Row) =>
    item.payload.status === 'Finished'
      ? endWords({ end: endOf(item.payload) }, today)
      : item.payload.status === 'In Progress'
        ? placeWords(item.payload, item.payload.progress)
        : item.payload.status === 'Want'
          ? 'On the Want list'
          : 'Put aside';
  return rows
    .filter(({ id, payload: p }) =>
      'tag' in about
        ? p.tags.includes(about.tag)
        : entityUri(root, plugin, 'items', id) !== about.uri &&
          (p.by?.uri === about.uri || p.links.some((l) => l.uri === about.uri)),
    )
    .slice(0, 5)
    .map((item) => fact(item, stands(item)));
};

export const exportCsv: Insights['exportCsv'] = async (c) => {
  if (!isOwn(c)) return [];
  const rows = await rowsOf(c);
  if (!rows.length) return [];
  const today = getTodayLocalDate(c.timezone);
  const log = await logOf(c, { startDate: '1900-01-01', endDate: today });
  const file = (name: string, head: string[], lines: (string | number)[][]) =>
    lines.length
      ? [{ filename: `trifena-library-${name}.csv`, csvContent: toCsv(head, lines) }]
      : [];
  const past = (item: Row): Past => pastOf(item, log);
  const time = (t: Ending) => [t.start ?? '', t.end ?? '', t.rating ?? '', t.line ?? ''];
  return [
    ...file(
      'works',
      [
        'Title',
        'Author',
        'Format',
        'Shelf',
        'Progress',
        'Length',
        'Counted in',
        'My Rating',
        'Started',
        'Date Read',
        'Times finished',
        'Recommended by',
        'Why',
        'Borrowed from',
        'Back by',
        'Link',
        'Bookshelves',
        'Notes',
      ],
      rows.map(({ payload: p }) => [
        p.title,
        p.creator,
        formatOf(p),
        p.status,
        p.progress,
        p.total || '',
        p.unit,
        p.rating || '',
        p.startedOn ?? '',
        p.status === 'Finished' ? endOf(p) : '',
        p.times ?? (p.status === 'Finished' ? 1 : 0),
        p.by?.label ?? '',
        p.why ?? '',
        p.borrowed?.from ?? '',
        p.borrowed?.until ?? '',
        p.link ?? '',
        p.tags.join(', '),
        p.body,
      ]),
    ),
    ...file(
      'times',
      ['Title', 'Started', 'Finished', 'Rating', 'In one line'],
      rows.flatMap((i) => timesOf(i, past(i)).map((t) => [i.payload.title, ...time(t)])),
    ),
    ...file(
      'reading-days',
      ['Date', 'Title', 'From', 'To', 'Counted in', 'Minutes'],
      rows
        .flatMap((i) => past(i).reads.map((x) => ({ x, title: i.payload.title })))
        .sort((a, b) => (a.x.day < b.x.day ? -1 : a.x.day > b.x.day ? 1 : 0))
        .map(({ x, title }) => [x.day, title, x.from, x.to, x.unit, x.mins ?? '']),
    ),
    ...file(
      'quotes',
      ['Title', 'Author', 'Page', 'Quote', 'My remark', 'Kept on'],
      rows.flatMap(({ payload: p }) =>
        quotesOf(p).map((q) => [
          p.title,
          p.creator,
          q.page ?? '',
          q.text,
          q.remark ?? '',
          q.day ?? '',
        ]),
      ),
    ),
  ];
};
