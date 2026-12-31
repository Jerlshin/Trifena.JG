import { effective, permits } from '@core/connections/model';
import { entryId, put, revise } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { useItems } from '@core/data/items';
import { logChange, logKey, useLog } from '@core/data/logs';
import { binned, type Desk, deskOf, keep, keepItem, pathOf, takeBack } from '@core/data/save';
import { everyItem, featureEnabled } from '@core/plugins/live';
import type { CommitResult, SpaceContext } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { useMemo } from 'react';
import {
  agoWords,
  byPerson,
  counted,
  type Gift,
  giftsOf,
  madeOn,
  type Note,
  newPerson,
  type Person,
  plainName,
  type Row,
  type Standing,
  silentOn,
  spokeOn,
  standing,
  type Talk,
  talkKey,
  talksOf,
  withGifts,
} from './engine';

const plugin = 'people';
/** The newest copy known here, so a tick never goes back to an older one. */
function newest(ctx: SpaceContext, item: Row): Row {
  const store = ctx.repo as { find?: (path: string) => Row | undefined } | undefined;
  const here = store?.find?.(`${pathOf(deskOf(ctx, plugin))}/${item.id}`);
  return here && here.revision > item.revision ? here : item;
}
/** Someone's own space. Everywhere else other people can read what is noted. */
export const isOwn = (ctx: SpaceContext) =>
  ctx.spaceType === 'personal' && ctx.spaceId === ctx.viewerUid;
/** A log is open to the person themselves and to circles, never through a grant. */
const hasLog = (ctx: SpaceContext) => ctx.spaceType === 'circle' || isOwn(ctx);
function mark(ctx: SpaceContext, day: Day, key: string, note: Note | null) {
  const { root, uid } = deskOf(ctx, plugin);
  return logChange<Note>({ root, plugin, uid }, day, key, note);
}
function send(ctx: SpaceContext, day: Day, key: string, note: Note | null) {
  if (ctx.repo) void put(ctx.repo, [mark(ctx, day, key, note)]);
}
const tidyNote = ({ how, line }: Note): Note => ({
  ...(how ? { how } : {}),
  ...(line?.trim() ? { line: line.trim() } : {}),
});
/** Whether this person may change the page itself, and not only add to its history. */
const mayEdit = (ctx: SpaceContext, item: Row) =>
  permits(
    effective('editor', ctx.effectiveScope, item.cap),
    item.author === ctx.viewerUid ? 'contribute' : 'full_edit',
  );

export interface Saying extends Note {
  day: Day;
  /** Questions that came up, by identifier. */
  asked?: readonly string[];
}
/**
 * Notes a contact: one mark in the log, together with the page when this person may change it. In a
 * circle someone who may only contribute adds the mark alone.
 */
export function noteContact(
  ctx: SpaceContext,
  given: Row,
  { day, asked, ...note }: Saying,
): CommitResult {
  const item = newest(ctx, given);
  const { title } = item.payload;
  const label = `${title} · ${agoWords(Math.max(0, diff(day, getTodayLocalDate(ctx.timezone))))}`;
  const key = talkKey(item.id, day, entryId());
  const log = hasLog(ctx) ? [mark(ctx, day, key, tidyNote(note))] : [];
  const forget = () => {
    if (log.length) send(ctx, day, key, null);
  };
  const desk = deskOf(ctx, plugin);
  const uri = `trifena://${desk.root}/${plugin}/items/${item.id}`;
  if (!mayEdit(ctx, item)) {
    if (!log.length || ctx.readOnly || !permits(ctx.effectiveScope, 'contribute'))
      return { ok: false, why: 'You can look here, but not add anything.' };
    void put(desk.repo, log);
    return { ok: true, uri, label, undo: forget };
  }
  const next = revise(item, {
    payload: spokeOn(item.payload, day, madeOn(item, ctx.timezone), asked),
  });
  // With questions switched off nothing may ask about them, and the event could not say so.
  if (!featureEnabled(ctx.settings, 'asks') && next.payload.asks?.some((a) => !a.done)) {
    if (ctx.readOnly) return { ok: false, why: 'You can look here, but not add anything.' };
    const { item: stored } = keepItem(desk, next, item, { extra: log, quiet: true });
    return {
      ok: true,
      uri,
      label,
      undo: () => {
        takeBack(desk, item, stored);
        forget();
      },
    };
  }
  const result = keep(ctx, plugin, next, { before: item, label, extra: log });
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

/** Someone new together with the contact that made them worth a page, in one commit. */
export function meet(ctx: SpaceContext, name: string, { day, ...note }: Note & { day: Day }) {
  const today = getTodayLocalDate(ctx.timezone);
  const payload = spokeOn(newPerson(name, today), day, today);
  const item = makeItem(ctx.viewerUid, payload, ctx.spaceType === 'circle');
  const key = talkKey(item.id, day, entryId());
  const extra = hasLog(ctx) ? [mark(ctx, day, key, tidyNote(note))] : [];
  const result = keep(ctx, plugin, item, { extra });
  if (!result.ok) return result;
  const { undo } = result;
  return {
    ...result,
    undo: () => {
      undo?.();
      if (extra.length) send(ctx, day, key, null);
    },
  };
}

export interface Friend {
  item: Row;
  /** Every contact known here, newest first. */
  talks: Talk[];
  /** Those that count for the rhythm of whoever is looking. */
  counts: readonly Talk[];
  now: Standing;
}
const nobody: ReadonlyMap<string, Talk[]> = new Map();

/** People with where they stand. A dashboard passes no log in Mine, where the page itself knows. */
export function useFriends(logged: ReadonlyMap<string, Talk[]> = nobody) {
  const model = useItems<Person>(plugin);
  const { uid, space, profile } = model;
  const today = getTodayLocalDate(profile.timezone);
  const { settings } = model.context(plugin);
  const on = (key: string) => featureEnabled(settings, key);
  const friends: Friend[] = model.items.map((item) => {
    const made = madeOn(item, profile.timezone);
    const talks = talksOf(item, logged.get(logKey(item.id)), made);
    const counts = counted(talks, item.payload, uid, !!space.circle);
    return { item, talks, counts, now: standing(item.payload, counts, today, made) };
  });
  const canNote = ({ item }: Pick<Friend, 'item'>) =>
    model.canEdit(item) || (!!space.circle && model.canAdd);
  const due = on('warmth')
    ? friends
        .filter((f) => f.now.left !== undefined && f.now.left <= 0)
        .sort((a, b) => (a.now.left ?? 0) - (b.now.left ?? 0) || byName(a, b))
    : [];
  function note(friend: Pick<Friend, 'item'>, saying: Saying) {
    const result = noteContact(model.context(plugin), friend.item, saying);
    const { pushToast } = useShellStore.getState();
    if (result.ok)
      pushToast({ message: result.label, undoLabel: 'Undo', onUndo: () => result.undo?.() });
    else pushToast({ message: result.why, tone: 'warning' });
    return result.ok;
  }
  const nameOf = (by?: string) =>
    by === uid ? 'You' : (model.people.find((p) => p.uid === by)?.label ?? 'Someone');
  return { ...model, today, friends, due, on, canNote, note, nameOf };
}
export const byName = (a: Friend, b: Friend) =>
  a.item.payload.title.localeCompare(b.item.payload.title);

/** People together with their log, for the page and for circles. */
export function usePeople(years = 2) {
  const log = useLog<Note>(plugin, years);
  const logged = useMemo(() => byPerson(log.marks), [log.marks]);
  const model = useFriends(logged);
  const { uid, profile } = model;
  const { pushToast } = useShellStore.getState();
  /** Others may correct what somebody wrote only where they may change everything. */
  const mine = (talk: Talk) => talk.by === uid;
  const canCorrect = ({ item }: Friend, talk: Talk) =>
    talk.key ? mine(talk) || permits(model.scope, 'full_edit') : model.canEdit(item);
  const payload = (item: Row) => (model.items.find((i) => i.id === item.id) ?? item).payload;
  /** Rewrites the numbers older apps read, where this person may. */
  function settle({ item, talks }: Friend, gone: Talk, next?: Day) {
    if (!model.canEdit(item)) return;
    const made = madeOn(item, profile.timezone);
    const left = talks.filter((t) => t !== gone).map((t) => t.day);
    const quiet = silentOn(payload(item), gone.day, made, left);
    const after = next ? spokeOn(quiet, next, made) : quiet;
    model.update(item, {
      activity: after.activity,
      lastConnected: after.lastConnected,
      notYet: after.notYet,
    });
  }
  function forget(friend: Friend, talk: Talk) {
    const before = payload(friend.item);
    if (talk.key) log.remove(talk.day, talk.key);
    settle(friend, talk);
    const { by: _, day, key, ...note } = talk;
    pushToast({
      message: `Contact with ${before.title} removed`,
      undoLabel: 'Undo',
      onUndo: () => {
        if (key) log.write(day, key, note);
        const { activity, lastConnected, notYet } = before;
        if (model.canEdit(friend.item))
          model.update(friend.item, { activity, lastConnected, notYet });
      },
    });
  }
  /** Changes what was noted. Only the writer may move an entry to another day. */
  function correct(friend: Friend, talk: Talk, { day, ...said }: Saying) {
    const next = tidyNote(said);
    if (talk.key && day === talk.day) return log.write(day, talk.key, next, 'Changed');
    if (talk.key) log.remove(talk.day, talk.key);
    if (log.open) log.write(day, talkKey(friend.item.id, day, entryId()), next);
    if (day !== talk.day) settle(friend, talk, day);
    pushToast({ message: 'Changed' });
  }
  return { ...model, log, canCorrect, mine, forget, correct };
}
export type People = ReturnType<typeof usePeople>;
export type Friends = ReturnType<typeof useFriends>;

/**
 * Puts a gift idea on the page of the same person in someone's own space, where nobody else reads it.
 * Creates that page when there is none.
 */
export async function keepInMine(
  { repo, uid, timezone, manifest }: Pick<Desk, 'repo' | 'uid' | 'timezone' | 'manifest'>,
  name: string,
  gift: Gift,
): Promise<CommitResult> {
  const root = `users/${uid}`;
  const desk: Desk = { repo, root, plugin, uid, timezone, manifest, owner: true, personal: true };
  let own: Row[];
  try {
    own = await everyItem<Row>(
      {
        repo,
        spaceType: 'personal',
        spaceId: uid,
        viewerUid: uid,
        effectiveScope: 'full_edit',
        readOnly: false,
      },
      plugin,
    );
  } catch {
    // Half a list could hide the page this belongs to, and a second one would be made.
    const why = 'Your own list of people is not on this device yet. Please try again when online.';
    return { ok: false, why };
  }
  const before = own.find((i) => plainName(i.payload.title) === plainName(name));
  const today = getTodayLocalDate(timezone);
  const person = { ...newPerson(name, today), noRhythm: true as const, cadenceDays: 365 };
  const { payload } = before ?? { payload: person };
  const next = { ...payload, ...withGifts([...giftsOf(payload), gift]) };
  const { item } = keepItem(
    desk,
    before ? revise(before, { payload: next }) : makeItem(uid, next),
    before,
  );
  return {
    ok: true,
    uri: `trifena://${root}/${plugin}/items/${item.id}`,
    label: `${gift.text} for ${name} · kept in Mine`,
    undo: () => {
      if (before) takeBack(desk, before, item);
      else keepItem(desk, binned(item, uid), item, { quiet: true });
    },
  };
}
