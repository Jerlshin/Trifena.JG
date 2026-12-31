import { effective, permits } from '@core/connections/model';
import { type Change, put, revise } from '@core/data/documents';
import { makeItem, useItems } from '@core/data/items';
import { entriesOfLog, type Log, logChange, logKey, useLog } from '@core/data/logs';
import { binned, deskOf, keepItem, pathOf, takeBack, Unsaved } from '@core/data/save';
import { useRows } from '@core/data/useRows';
import { entityUri } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import type { CommitResult, SpaceContext } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import {
  type LocalDateString as Day,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { useMemo } from 'react';
import {
  atEnd,
  byWork,
  clampTo,
  type Ending,
  type Entry,
  endOf,
  episodesSeen,
  formatOf,
  nothing,
  type Pace,
  type Past,
  paceOf,
  pastOf,
  placeWords,
  type Read,
  type Row,
  readKey,
  type Shelved,
  type Sitting,
  type Standing,
  type Status,
  shelfNames,
  standingFor,
  standingIn,
  standingOf,
  type Time,
  timeKey,
  timesOf,
  type Work,
  yearFor,
} from './engine';

const plugin = 'library';
export const isOwn = (ctx: SpaceContext) =>
  ctx.spaceType === 'personal' && ctx.spaceId === ctx.viewerUid;
/** A log is open to the person themselves and to circles, never through a grant. */
const hasLog = (ctx: SpaceContext) => ctx.spaceType === 'circle' || isOwn(ctx);
/** Writes one entry. A page that has the log open hands in its own, which knows where each one lives. */
export type Write = (day: string, key: string, mark: Entry | null) => Change;
export interface Told {
  write?: Write;
  /** What the log says about this work. Without it the record alone has to do. */
  past?: Past;
}
interface Marked {
  /** Any day of the year whose document holds it. */
  day: string;
  key: string;
  mark: Entry | null;
  was?: Entry | null;
}
interface Plan {
  patch?: Partial<Work>;
  marks?: Marked[];
  label: string;
}
const closed = { ok: false, why: 'You can look here, but not add anything.' } as const;

function newest(ctx: SpaceContext, item: Row): Row {
  const store = ctx.repo as { find?: (path: string) => Row | undefined } | undefined;
  const here = store?.find?.(`${pathOf(deskOf(ctx, plugin))}/${item.id}`);
  return here && here.revision > item.revision ? here : item;
}
/** Whether this person may change the record itself, and not only add to its history. */
export const mayEdit = (ctx: SpaceContext, item: Row) =>
  !ctx.readOnly &&
  // What someone allows others to do with a record says nothing about themselves.
  (isOwn(ctx) ||
    permits(
      effective('editor', ctx.effectiveScope, item.cap),
      item.author === ctx.viewerUid ? 'contribute' : 'full_edit',
    ));
/** Whether this person may at least note their own reading. */
export const mayRead = (ctx: SpaceContext, item: Row) =>
  mayEdit(ctx, item) || (ctx.spaceType === 'circle' && !ctx.readOnly);

/**
 * Changes a work together with its history. In a circle the rules take one entry of the log in each
 * commit, so more than one travel one after the other. One call takes everything back.
 */
function commit(
  ctx: SpaceContext,
  given: Row,
  plan: (item: Row) => Plan,
  write?: Write,
): CommitResult {
  const item = newest(ctx, given);
  const { patch, marks = [], label } = plan(item);
  const desk = deskOf(ctx, plugin);
  const { root, uid } = desk;
  const at: Write =
    write ?? ((day, key, mark) => logChange<Entry>({ root, plugin, uid }, day, key, mark));
  const changes = hasLog(ctx) ? marks.map((m) => at(m.day, m.key, m.mark)) : [];
  const back = () => {
    if (hasLog(ctx))
      for (const m of [...marks].reverse()) void put(desk.repo, [at(m.day, m.key, m.was ?? null)]);
  };
  const uri = entityUri(root, plugin, 'items', item.id);
  const alone = !mayEdit(ctx, item);
  if (alone && (!changes.length || !mayRead(ctx, item))) return closed;
  if (alone || !patch) {
    for (const c of changes) void put(desk.repo, [c]);
    return { ok: true, uri, label, undo: back };
  }
  const [first, ...rest] = changes;
  const next = revise(item, { payload: { ...item.payload, ...patch } });
  try {
    const { item: stored } = keepItem(desk, next, item, { extra: first ? [first] : [] });
    for (const c of rest) void put(desk.repo, [c]);
    return {
      ok: true,
      uri,
      label,
      undo: () => {
        takeBack(desk, item, stored);
        back();
      },
    };
  } catch (error) {
    if (error instanceof Unsaved) return { ok: false, why: error.message };
    throw error;
  }
}

const sittings = (ctx: SpaceContext) => featureEnabled(ctx.settings, 'sessions');
/** Counts a day of reading once, whatever is noted on it. */
const counted = (p: Work, day: string, today: string): Pick<Work, 'activity' | 'since'> => ({
  activity: { ...p.activity, [day]: Math.max(1, p.activity[day] ?? 0) },
  since: p.since ?? (Object.keys(p.activity).length ? today : ''),
});
/** Takes the day back out when nothing is left of it. Days from before this counted differently. */
function uncounted(p: Work, day: string, others: boolean): Partial<Work> {
  if (others || p.since === undefined || day < p.since) return {};
  const { [day]: _, ...activity } = p.activity;
  return { activity };
}
const bare = <T extends { key?: string; by?: string }>({ key: _, by: __, ...rest }: T) => rest;
const markOf = ({ from, to, mins, unit, season, episode }: Read): Sitting => ({
  from,
  to,
  ...(mins ? { mins } : {}),
  ...(unit === 'pages' ? {} : { unit }),
  ...(season && episode ? { season, episode } : {}),
});
/** A corrected count says nothing about the season any more, unless its entry does. */
const episodeOf = (r?: Read): Pick<Work, 'season' | 'episode'> => ({
  season: r?.season,
  episode: r?.episode,
});
const stands = (ctx: SpaceContext, item: Row, past: Past = nothing) =>
  standingFor(item, past, ctx.viewerUid, ctx.spaceType === 'circle');

export interface Reach {
  to: number;
  mins?: number;
  day?: Day;
  season?: number;
  episode?: number;
}
/** How far someone is now. On a day with an entry already, that one grows. */
export function noteProgress(
  ctx: SpaceContext,
  given: Row,
  { to: wanted, mins, day: on, season, episode }: Reach,
  { write, past }: Told = {},
) {
  const today = getTodayLocalDate(ctx.timezone);
  const day = on ?? today;
  const { viewerUid: uid } = ctx;
  return commit(
    ctx,
    given,
    (item) => {
      const p = item.payload;
      const now = stands(ctx, item, past);
      const from = now.status === 'Finished' ? 0 : now.progress;
      const series = season && episode ? { season, episode } : {};
      const to = clampTo(
        p,
        season && episode ? episodesSeen({ ...p, ...now }, season, episode) : wanted,
      );
      const last = past?.reads.findLast((r) => r.by === uid);
      const grows = last && last.day === day && last.to === from && last.unit === p.unit;
      const mark: Sitting = {
        from: grows ? last.from : from,
        to,
        ...(mins || (grows && last.mins)
          ? { mins: (mins ?? 0) + ((grows && last.mins) || 0) }
          : {}),
        ...(p.unit === 'pages' ? {} : { unit: p.unit }),
        ...series,
      };
      const log = (sittings(ctx) || ctx.spaceType === 'circle') && (to !== from || !!mins);
      return {
        label: `${p.title} · ${placeWords({ ...p, ...series }, to)}`,
        marks: log
          ? [
              grows
                ? { day, key: last.key, mark, was: markOf(last) }
                : { day, key: readKey(item.id, uid, day), mark },
            ]
          : [],
        patch: {
          progress: to,
          ...series,
          ...(p.status === 'In Progress' ? {} : { status: 'In Progress', rank: undefined }),
          ...(p.startedOn || p.progress || p.status === 'Finished' ? {} : { startedOn: day }),
          ...(to === from && !mins ? {} : counted(p, day, today)),
        },
      };
    },
    write,
  );
}

const cleaned = ({ start, end, rating, line, rest }: Ending): Ending => ({
  ...(start ? { start } : {}),
  ...(end === undefined ? {} : { end }),
  ...(rating ? { rating } : {}),
  ...(line?.trim() ? { line: line.trim() } : {}),
  ...(rest ? { rest } : {}),
});
const isDay = (end?: string): end is Day => end?.length === 10 && isValidLocalDate(end);
/** The fields of a record that say how its latest reading ended. */
const endFields = (end = ''): Pick<Work, 'finishedOn' | 'finishedYear'> => ({
  finishedOn: isDay(end) ? end : undefined,
  finishedYear: !isDay(end) && end ? Number(end) : undefined,
});

/** The end is reached. Without a day it was today. */
export function finishWork(
  ctx: SpaceContext,
  given: Row,
  said: Ending = {},
  { write, past = nothing }: Told = {},
) {
  const today = getTodayLocalDate(ctx.timezone);
  const { viewerUid: uid } = ctx;
  const end = said.end ?? today;
  return commit(
    ctx,
    given,
    (item) => {
      const p = item.payload;
      const now = stands(ctx, item, past);
      const start = said.start ?? now.startedOn;
      const rest = now.status === 'Finished' ? 0 : p.total - now.progress;
      const mark = cleaned({ ...said, start, end, rest: Math.max(0, rest) });
      // A reading that was started again is one entry. It ends here, perhaps in another year.
      const open = past.times.filter((t) => t.by === uid && t.end === undefined && t.key);
      return {
        label: `${p.title} · finished`,
        marks: [
          { day: yearFor({ end }, today), key: timeKey(item.id, uid), mark },
          ...open.map((t) => ({
            day: yearFor(t, today),
            key: t.key ?? '',
            mark: null,
            was: bare(t),
          })),
        ],
        patch: {
          status: 'Finished',
          progress: p.total || p.progress,
          rank: undefined,
          rating: said.rating ?? 0,
          times: (p.times ?? 0) + 1,
          startedOn: start,
          ...endFields(end),
          ...(isDay(end) ? counted(p, end, today) : {}),
        },
      };
    },
    write,
  );
}
/** The reading on the record as an entry of the log, for one that was finished before there was a log. */
function unwritten(ctx: SpaceContext, item: Row, past: Past): Marked[] {
  const p = item.payload;
  if (p.status !== 'Finished' || (p.times ?? 0) > 0) return [];
  const own = timesOf(item, past).find((t) => !t.key);
  if (!own) return [];
  const today = getTodayLocalDate(ctx.timezone);
  // How far it was read on which day is not known, so its whole length counts at its end.
  const mark = cleaned({ ...bare(own), rest: p.total });
  return [{ day: yearFor(own, today), key: timeKey(item.id, item.author), mark }];
}
/** Reads it again from the beginning, now or some day. The earlier times stay in its history. */
export function readAgain(
  ctx: SpaceContext,
  given: Row,
  status: 'In Progress' | 'Want',
  { write, past = nothing }: Told = {},
) {
  const today = getTodayLocalDate(ctx.timezone);
  const { viewerUid: uid } = ctx;
  return commit(
    ctx,
    given,
    (item) => {
      const p = item.payload;
      const earlier = item.author === uid ? unwritten(ctx, item, past) : [];
      const again =
        ctx.spaceType === 'circle' && status === 'In Progress'
          ? [{ day: today, key: timeKey(item.id, uid), mark: { start: today } }]
          : [];
      return {
        label: `${p.title} · ${status === 'Want' ? 'on the list again' : 'from the beginning'}`,
        marks: [...earlier, ...again],
        patch: {
          status,
          progress: 0,
          rating: 0,
          season: undefined,
          episode: undefined,
          finishedOn: undefined,
          finishedYear: undefined,
          startedOn: status === 'In Progress' ? today : undefined,
          ...(earlier.length ? { times: 1 } : {}),
        },
      };
    },
    write,
  );
}
/** It was not finished after all: that time goes, and the place before it comes back. */
export function notFinished(ctx: SpaceContext, given: Row, { write, past = nothing }: Told = {}) {
  const today = getTodayLocalDate(ctx.timezone);
  const { viewerUid: uid } = ctx;
  return commit(
    ctx,
    given,
    (item) => {
      const p = item.payload;
      const mine = past.times.filter((t) => t.by === uid && t.end !== undefined);
      const last = mine.findLast((t) => t.end === endOf(p)) ?? mine.at(-1);
      const reads = past.reads.filter((r) => r.by === uid);
      const progress = last?.rest
        ? Math.max(0, p.total - last.rest)
        : (reads.at(-1)?.to ?? (last || !p.total ? p.progress : 0));
      const day = p.finishedOn;
      return {
        label: `${p.title} · reading again from ${placeWords(p, progress).toLocaleLowerCase()}`,
        marks: last?.key
          ? [{ day: yearFor(last, today), key: last.key, mark: null, was: bare(last) }]
          : [],
        patch: {
          status: 'In Progress',
          progress,
          rating: 0,
          finishedOn: undefined,
          finishedYear: undefined,
          ...(p.times ? { times: p.times - 1 } : {}),
          ...(day
            ? uncounted(
                p,
                day,
                reads.some((r) => r.day === day),
              )
            : {}),
        },
      };
    },
    write,
  );
}
/** Moves a work that nobody has finished to another shelf. */
export function shelve(ctx: SpaceContext, given: Row, status: Exclude<Status, 'Finished'>) {
  const today = getTodayLocalDate(ctx.timezone);
  return commit(ctx, given, ({ payload: p }) => ({
    label: `${p.title} · ${shelfNames[status].toLocaleLowerCase()}`,
    patch: {
      status,
      ...(status === 'In Progress'
        ? { rank: undefined, ...(p.startedOn || p.progress ? {} : { startedOn: today }) }
        : {}),
    },
  }));
}

/** Another day in the history, or a correction of one. The place itself moves only with the last. */
export function saveRead(
  ctx: SpaceContext,
  given: Row,
  said: Sitting & { day: Day },
  { write, past = nothing }: Told = {},
  old?: Read,
) {
  const { viewerUid: uid } = ctx;
  return commit(
    ctx,
    given,
    (item) => {
      const p = item.payload;
      const { day, ...rest } = said;
      const unit = old?.unit ?? p.unit;
      const mark: Sitting = {
        from: rest.from,
        to: rest.to,
        ...(rest.mins ? { mins: rest.mins } : {}),
        ...(unit === 'pages' ? {} : { unit }),
      };
      const same = old?.day === day;
      const others = past.reads.filter((r) => r.key !== old?.key);
      const mine = others.filter((r) => r.by === (old?.by ?? uid));
      const own = !old || old.by === uid;
      const last =
        !mine.some((r) => r.day > day) &&
        (!old || past.reads.findLast((r) => r.by === old.by)?.key === old.key);
      const moves = own && last && unit === p.unit && p.status === 'In Progress';
      return {
        label: old ? 'Changed' : `${p.title} · ${placeWords({ ...p, season: undefined }, rest.to)}`,
        marks: [
          same && old
            ? { day, key: old.key, mark, was: markOf(old) }
            : { day, key: readKey(item.id, uid, day), mark },
          ...(old && !same ? [{ day: old.day, key: old.key, mark: null, was: markOf(old) }] : []),
        ],
        patch: {
          ...(moves ? { progress: clampTo(p, rest.to), ...episodeOf() } : {}),
          ...counted(
            old && !same
              ? {
                  ...p,
                  ...uncounted(
                    p,
                    old.day,
                    others.some((r) => r.day === old.day),
                  ),
                }
              : p,
            day,
            getTodayLocalDate(ctx.timezone),
          ),
        },
      };
    },
    write,
  );
}
export function dropRead(
  ctx: SpaceContext,
  given: Row,
  old: Read,
  { write, past = nothing }: Told = {},
) {
  return commit(
    ctx,
    given,
    (item) => {
      const p = item.payload;
      const others = past.reads.filter((r) => r.key !== old.key);
      const last = past.reads.findLast((r) => r.by === old.by)?.key === old.key;
      const back = last && old.to === p.progress && old.unit === p.unit;
      return {
        label: 'Reading day removed',
        marks: [{ day: old.day, key: old.key, mark: null, was: markOf(old) }],
        patch: {
          ...(back && p.status === 'In Progress'
            ? { progress: old.from, ...episodeOf(others.findLast((r) => r.by === old.by)) }
            : {}),
          ...uncounted(
            p,
            old.day,
            p.finishedOn === old.day || others.some((r) => r.day === old.day),
          ),
        },
      };
    },
    write,
  );
}
/** Adds a time from before, or changes one. The record follows when it is the latest. */
export function saveTime(
  ctx: SpaceContext,
  given: Row,
  said: Ending,
  { write, past = nothing }: Told = {},
  old?: Time,
) {
  const today = getTodayLocalDate(ctx.timezone);
  const { viewerUid: uid } = ctx;
  return commit(
    ctx,
    given,
    (item) => {
      const p = item.payload;
      const all = timesOf(item, past);
      const mark = cleaned({
        ...said,
        end: said.end ?? '',
        rest: old?.key ? old.rest : p.total,
      });
      const year = yearFor({ end: mark.end }, today);
      const stays = old?.key && yearFor(old, today) === year;
      const { key = '' } = old ?? {};
      const marks: Marked[] = [
        {
          day: year,
          key: stays ? key : timeKey(item.id, old?.by ?? uid),
          mark,
          ...(stays && old ? { was: bare(old) } : {}),
        },
      ];
      if (key && old && !stays)
        marks.push({ day: yearFor(old, today), key, mark: null, was: bare(old) });
      // The one on the record is written down too before a new one could take its place.
      if (!old && item.author === uid) marks.push(...unwritten(ctx, item, past));
      const end = mark.end ?? '';
      const latest =
        p.status === 'Finished' &&
        (old ? (old.end ?? '') === endOf(p) : end.length === 10 && end > endOf(p));
      const day = isDay(end) ? end : undefined;
      return {
        label: old ? 'Changed' : `${p.title} · one more time`,
        marks,
        patch: {
          times: Math.max(all.length + (old ? 0 : 1), p.times ?? 0),
          ...(latest ? { ...endFields(end), rating: mark.rating ?? 0, startedOn: mark.start } : {}),
          ...(day ? counted(p, day, today) : {}),
        },
      };
    },
    write,
  );
}
export function dropTime(
  ctx: SpaceContext,
  given: Row,
  old: Time,
  { write, past = nothing }: Told = {},
) {
  const today = getTodayLocalDate(ctx.timezone);
  // Without its only end a work is not finished. Its record would go on saying so otherwise.
  if (given.payload.status === 'Finished' && timesOf(given, past).length < 2)
    return notFinished(ctx, given, { write, past });
  return commit(
    ctx,
    given,
    (item) => {
      const p = item.payload;
      const others = timesOf(item, past).filter((t) => t.key !== old.key);
      const before = others.at(-1);
      const latest = p.status === 'Finished' && (old.end ?? '') === endOf(p);
      return {
        label: 'Removed from its history',
        marks: old.key
          ? [{ day: yearFor(old, today), key: old.key, mark: null, was: bare(old) }]
          : [],
        patch: {
          times: Math.max(0, (p.times ?? 1) - 1),
          ...(latest && before
            ? {
                ...endFields(before.end),
                rating: before.rating ?? 0,
                startedOn: before.start,
              }
            : {}),
        },
      };
    },
    write,
  );
}

/** The fields and the entry of a work that was read before it came in here. */
function readBefore(ctx: SpaceContext, work: Work, said: Ending): { work: Work; mark: Ending } {
  const { end = '', rating, start } = said;
  const today = getTodayLocalDate(ctx.timezone);
  return {
    work: {
      ...work,
      status: 'Finished',
      progress: work.total,
      rating: rating ?? 0,
      times: 1,
      startedOn: start || undefined,
      ...endFields(end),
      ...(isDay(end) ? counted(work, end, today) : {}),
    },
    mark: cleaned({ ...said, end, rest: work.total }),
  };
}
/**
 * Puts a new work on its shelf. With `said` it was read already, and its history begins with that.
 * `earlier` holds the times before the latest one.
 */
export function addWork(
  ctx: SpaceContext,
  given: Work,
  said?: Ending,
  { write, quiet = false, earlier = [] }: Told & { quiet?: boolean; earlier?: Ending[] } = {},
): { result: CommitResult; item: Row } {
  const { work, mark } = said ? readBefore(ctx, given, said) : { work: given, mark: undefined };
  const all = mark ? { ...work, times: 1 + earlier.length } : work;
  const item = makeItem(ctx.viewerUid, all, ctx.spaceType === 'circle');
  if (ctx.readOnly) return { result: closed, item };
  const desk = deskOf(ctx, plugin);
  const { root, uid } = desk;
  const at: Write =
    write ?? ((day, key, m) => logChange<Entry>({ root, plugin, uid }, day, key, m));
  const noted = (m: Ending) =>
    at(yearFor(m, getTodayLocalDate(ctx.timezone)), timeKey(item.id, uid), m);
  try {
    const { item: stored } = keepItem(desk, item, undefined, {
      quiet,
      extra: mark && hasLog(ctx) ? [noted(mark)] : [],
    });
    if (hasLog(ctx))
      for (const t of earlier) void put(desk.repo, [noted(cleaned({ ...t, rest: work.total }))]);
    return {
      item: stored,
      result: {
        ok: true,
        uri: entityUri(root, plugin, 'items', item.id),
        label: `${work.title} · ${shelfNames[work.status].toLocaleLowerCase()}`,
        undo: () => void keepItem(desk, binned(stored, uid), stored, { quiet: true }),
      },
    };
  } catch (error) {
    if (error instanceof Unsaved) return { result: { ok: false, why: error.message }, item };
    throw error;
  }
}

/** Says what was stored, with a way back. */
export function tell(result: CommitResult) {
  const { pushToast } = useShellStore.getState();
  if (result.ok)
    pushToast({
      message: result.label,
      ...(result.undo ? { undoLabel: 'Undo', onUndo: result.undo } : {}),
    });
  else pushToast({ message: result.why, tone: 'warning' });
  return result.ok;
}

// ---- What a page shows ----

/** Works with how far whoever looks has come. A dashboard hands in no log in Mine. */
export function useShelves(log?: ReadonlyMap<string, Past>) {
  const model = useItems<Work>(plugin);
  const { uid, space, profile } = model;
  const ctx = model.context(plugin);
  const circle = !!space.circle;
  const today = getTodayLocalDate(profile.timezone);
  const works: Shelved[] = useMemo(
    () =>
      model.items.map((item) => ({ item, now: standingFor(item, pastOf(item, log), uid, circle) })),
    // The list is a new one on every drawing, so its source decides.
    [model.records[plugin], log, uid, circle],
  );
  return {
    ...model,
    ctx,
    today,
    works,
    on: (key: string) => featureEnabled(ctx.settings, key),
    mayRead: (item: Row) => mayRead(ctx, item),
    pastOf: (item: Row) => pastOf(item, log),
    nameOf: (by?: string) =>
      by === uid ? 'You' : (model.people.find((p) => p.uid === by)?.label ?? 'Someone'),
  };
}
export type Shelves = ReturnType<typeof useShelves>;

/** The page: works together with this year of reading. In the first months last year counts too. */
export function useLibrary() {
  const shell = useItems<Work>(plugin);
  const today = getTodayLocalDate(shell.profile.timezone);
  // A circle keeps everyone's place in the log, also of works nobody has touched for years.
  const years = shell.space.circle ? 10 : today.slice(5) < '04-01' ? 2 : 1;
  const log = useLog<Entry>(plugin, years);
  const past = useMemo(() => byWork(log.marks), [log.marks]);
  const model = useShelves(past);
  const { uid } = model;
  const paces = useMemo(() => {
    const known = new Map<string, Pace | undefined>();
    /**
     * The usual pace of this person for works of one format. A percent of one film is no percent of
     * another, so there only the work itself counts.
     */
    return ({ id, payload: p }: Row) => {
      const share = p.unit === 'percent';
      const key = share ? id : `${formatOf(p)} ${p.unit}`;
      if (!known.has(key)) {
        const like = model.items.filter((i) =>
          share ? i.id === id : formatOf(i.payload) === formatOf(p),
        );
        const reads = like.flatMap((i) => pastOf(i, past).reads.filter((x) => x.by === uid));
        known.set(key, paceOf(reads, p.unit, today));
      }
      return known.get(key);
    };
  }, [model.works, past, uid, today]);
  const write = log.change as Write;
  return {
    ...model,
    log,
    past,
    years,
    write,
    paceFor: (item: Row) => (model.on('sessions') ? paces(item) : undefined),
    told: (item: Row): Told => ({ write, past: pastOf(item, past) }),
  };
}
export type Library = ReturnType<typeof useLibrary>;

/**
 * Everything the log knows about one work. What was finished in earlier years is asked for only now,
 * and only the years that can hold something.
 */
export function useHistory(model: Library, item: Row): Past & { write: Write; ready: boolean } {
  const { repo, space, years, today, uid } = model;
  const p = item.payload;
  const first = Number(today.slice(0, 4)) - years + 1;
  const year = Number(yearFor({ end: endOf(p), start: p.startedOn }, today));
  const begun = Number(p.startedOn?.slice(0, 4) ?? year);
  const mine = !space.circle && model.mine;
  const more = p.status === 'Finished' ? 1 : 0;
  const all =
    mine && ((p.times ?? 0) > more || (p.since !== undefined && begun < Math.min(first, year)));
  const one = mine && !all && (p.times ?? 0) > 0 && year < first;
  const log = useLog<Entry>(plugin, all ? 80 : years);
  const { rows } = useRows<Log<Entry>>(
    repo,
    one ? `${space.root}/modules/${plugin}/logs` : '',
    { id: String(year) },
    1,
  );
  return useMemo(() => {
    const past = byWork({ ...log.marks, ...entriesOfLog(rows ?? []) }).get(logKey(item.id));
    return {
      ...(past ?? nothing),
      write: ((day, key, mark) =>
        one && day.startsWith(String(year))
          ? logChange<Entry>({ root: space.root, plugin, uid }, day, key, mark, { logs: rows })
          : log.change(day, key, mark)) as Write,
      ready: log.ready && (!one || !!rows),
    };
  }, [log.marks, log.ready, rows, item.id, one, year, space.root, uid]);
}

export { atEnd, type Standing, standingIn, standingOf };
