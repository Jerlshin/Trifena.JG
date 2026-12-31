import { effective, permits } from '@core/connections/model';
import { type Change, entryId, put, revise } from '@core/data/documents';
import type { Item } from '@core/data/item';
import { logChange, logKey } from '@core/data/logs';
import { deskOf, keep, pathOf } from '@core/data/save';
import { featureEnabled } from '@core/plugins/live';
import type { CommitResult, SpaceContext } from '@core/plugins/types';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { label, type Passage, type Plan, portionLabel } from './engine';
import {
  doneAfter,
  type Kept,
  type Note,
  type Place,
  type Reading,
  readingAt,
  readingOf,
  wholePortions,
} from './readings';

/** What the page, a widget and the capture line do in the same way. */

export const plugin = 'scripture';
const refused = { ok: false, why: 'You can look here, but not add anything.' } as const;
const inCircle = (ctx: SpaceContext) => ctx.spaceType === 'circle';
/** In someone else's own space nothing is logged. */
const hasLog = (ctx: SpaceContext) => inCircle(ctx) || ctx.spaceId === ctx.viewerUid;
export const mayEdit = (ctx: SpaceContext, item: Item<unknown>) =>
  !ctx.readOnly &&
  permits(
    effective('editor', ctx.effectiveScope, item.cap),
    item.author === ctx.viewerUid ? 'contribute' : 'full_edit',
  );
const mark = (ctx: SpaceContext, day: string, key: string, note: Note | null): Change => {
  const { root, uid } = deskOf(ctx, plugin);
  return logChange<Note>({ root, plugin, uid }, day, key, note);
};
const send = (ctx: SpaceContext, day: string, key: string, note: Note | null) =>
  void put(deskOf(ctx, plugin).repo, [mark(ctx, day, key, note)]);
const newest = <T>(ctx: SpaceContext, item: Item<T>): Item<T> => {
  const desk = deskOf(ctx, plugin);
  const find = Reflect.get(desk.repo, 'find') as
    | ((path: string) => Item<T> | undefined)
    | undefined;
  const known = find?.call(desk.repo, `${pathOf(desk)}/${item.id}`);
  return known && known.revision > item.revision ? known : item;
};
const uriOf = (ctx: SpaceContext, id?: string) => {
  const root = `trifena://${deskOf(ctx, plugin).root}/${plugin}`;
  return id ? `${root}/items/${id}` : root;
};
/** What a plan tells an older app about one person in a circle. */
function shared(payload: Plan, uid: string, done: number): Partial<Plan> {
  const membersDone = { ...payload.membersDone, [uid]: done };
  return { membersDone, done: Math.max(...Object.values(membersDone)) };
}
const counted = (activity: Plan['activity'], day: string, by: number) => {
  const next = { ...activity, [day]: Math.max(0, (activity[day] ?? 0) + by) };
  if (!next[day]) delete next[day];
  return next;
};

/** Where someone stands in a plan of a circle. One entry a person, always the newest. */
const stand = (ctx: SpaceContext, item: Item<Plan>, { done, read }: Pick<Place, 'done' | 'read'>) =>
  [
    logKey('p', item.id, ctx.viewerUid),
    { done, read, plan: item.id, at: new Date().toISOString() },
  ] as const;

/** Marks the next portion as read: the place on the plan and the reading in the log, in one commit. */
export function finish(ctx: SpaceContext, given: Item<Plan>, place: Place): CommitResult {
  const item = newest(ctx, given);
  const { payload } = item;
  if (place.over || !place.next.length) return { ok: false, why: 'This plan is finished.' };
  const circle = inCircle(ctx);
  const mine = mayEdit(ctx, item);
  if (ctx.readOnly || !hasLog(ctx) || (!circle && !mine)) return refused;
  const uid = ctx.viewerUid;
  const today = getTodayLocalDate(ctx.timezone);
  const read = place.read + place.next.length;
  const done = wholePortions(place.parts, read);
  const recorded = featureEnabled(ctx.settings, 'record');
  const reading = recorded ? readingOf(today, place.next, item.id) : null;
  // With the record switched off a circle still has to know the place, and nothing else.
  const spot = stand(ctx, item, { done, read });
  const entry: readonly [string, Note] | undefined = reading
    ? [logKey('r', uid, today, entryId()), { ...reading, ...(circle ? spot[1] : {}) }]
    : circle
      ? spot
      : undefined;
  const words = `${portionLabel(place.next)} · ${payload.title}`;
  const log = entry ? [mark(ctx, today, ...entry)] : [];
  const forget = () => {
    if (reading && entry) send(ctx, today, entry[0], null);
    else if (circle) send(ctx, today, ...stand(ctx, item, place));
  };
  if (!mine) {
    void put(deskOf(ctx, plugin).repo, log);
    return { ok: true, uri: uriOf(ctx, item.id), label: words, undo: forget };
  }
  const next = revise(item, {
    payload: {
      ...payload,
      ...(circle ? shared(payload, uid, done) : { done, read }),
      activity: counted(payload.activity, today, 1),
    },
  });
  const result = keep(ctx, plugin, next, { before: item, label: words, extra: log });
  if (!result.ok) return result;
  const { undo } = result;
  return {
    ...result,
    undo: () => {
      undo?.();
      forget();
    },
  };
}

/** The chapters finished before the last portion was, and the reading that finished it. */
export function before(place: Place, readings: readonly Kept[], planId: string) {
  const last = readings.filter((r) => r.plan === planId).at(-1);
  const end = place.chapters[place.read - 1];
  const to = last && [last, ...(last.more ?? [])].at(-1)?.to;
  // A reading that does not end where the place is belongs to another part of the plan.
  if (last && end && to === `${end.book.toLowerCase()}.${end.chapter}`) {
    const [book, chapter] = last.from.split('.');
    const at = place.chapters.findIndex(
      (c) => c.book.toLowerCase() === book && c.chapter === Number(chapter),
    );
    if (at >= 0 && at < place.read) return { read: at, reading: last };
  }
  let read = 0;
  let sum = 0;
  for (const part of place.parts) {
    sum += part.length;
    if (sum < place.read) read = sum;
  }
  return { read };
}
/** Takes the last portion back, with the reading and the day that came with it. */
export function stepBack(
  ctx: SpaceContext,
  given: Item<Plan>,
  place: Place,
  readings: readonly Kept[],
): CommitResult {
  const item = newest(ctx, given);
  const { payload } = item;
  const circle = inCircle(ctx);
  const mine = mayEdit(ctx, item);
  if (ctx.readOnly || !hasLog(ctx) || (!circle && !mine)) return refused;
  const uid = ctx.viewerUid;
  const { read, reading } = before(place, readings, item.id);
  const done = wholePortions(place.parts, read);
  const today = getTodayLocalDate(ctx.timezone);
  const day =
    reading?.day ??
    Object.keys(payload.activity)
      .filter((d) => payload.activity[d])
      .sort()
      .at(-1);
  if (circle) send(ctx, today, ...stand(ctx, item, { done, read }));
  if (reading) send(ctx, reading.day, reading.key, null);
  const next = revise(item, {
    payload: {
      ...payload,
      ...(circle ? shared(payload, uid, done) : { done, read }),
      activity: day ? counted(payload.activity, day, -1) : payload.activity,
    },
  });
  const label = `Back to ${portionLabel(place.chapters.slice(read, place.read))}`;
  const result = mine ? keep(ctx, plugin, next, { before: item, label }) : undefined;
  if (result && !result.ok) return result;
  return {
    ok: true,
    uri: uriOf(ctx, item.id),
    label,
    undo: () => {
      result?.undo?.();
      if (circle) send(ctx, today, ...stand(ctx, item, place));
      if (reading) {
        const { key, by: _, ...note } = reading;
        send(ctx, reading.day, key, note);
      }
    },
  };
}
/** Moves someone to a chapter of the plan, forward or back. No reading is noted for what is skipped. */
export function goTo(ctx: SpaceContext, given: Item<Plan>, plan: Plan, read: number): CommitResult {
  const item = newest(ctx, given);
  const uid = ctx.viewerUid;
  const done = doneAfter(plan, read);
  const today = getTodayLocalDate(ctx.timezone);
  if (ctx.readOnly || !hasLog(ctx)) return refused;
  if (inCircle(ctx)) send(ctx, today, ...stand(ctx, item, { done, read }));
  if (!mayEdit(ctx, item)) return { ok: true, uri: uriOf(ctx, item.id), label: plan.title };
  const place = inCircle(ctx) ? shared(plan, uid, done) : { done, read };
  return keep(ctx, plugin, revise(item, { payload: { ...plan, ...place } }), { before: item });
}

/** Free reading, without a plan. One mark in the log and nothing else. */
export function noteReading(
  ctx: SpaceContext,
  passage: Passage,
  day: Reading['day'],
): CommitResult {
  if (ctx.readOnly || !hasLog(ctx)) return refused;
  if (!featureEnabled(ctx.settings, 'record'))
    return { ok: false, why: 'The reading record is switched off in Scripture.' };
  const key = logKey('r', ctx.viewerUid, day, entryId());
  send(ctx, day, key, readingAt(day, passage));
  return {
    ok: true,
    uri: uriOf(ctx),
    label: `Read ${label(passage)}`,
    undo: () => send(ctx, day, key, null),
  };
}
