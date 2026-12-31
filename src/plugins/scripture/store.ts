import { useSpace } from '@core/connections/Spaces';
import type { Item } from '@core/data/item';
import { makeItem, useItems } from '@core/data/items';
import { entriesOfLog, type Log, logKey, readLog, useLog } from '@core/data/logs';
import { featureEnabled } from '@core/plugins/live';
import type { CommitResult } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { useEffect, useMemo, useState } from 'react';
import { finish, goTo, noteReading, plugin, stepBack } from './deeds';
import {
  appAddress,
  type Entry,
  isPlan,
  isPrayer,
  isVerse,
  label,
  type Passage,
  type Plan,
  type Recall,
  type Verse,
} from './engine';
import {
  type Coverage,
  coverage,
  type Kept,
  type Marks,
  type Note,
  type Place,
  placeIn,
  readingsIn,
  spotOf,
} from './readings';
import { fresh, isDue, recallOf, remembered, reviewed } from './recall';
import { type Ways, waysOf } from './ways';

const nothing: Marks = {};
/** Everything a widget or a form needs, without a listener on the log. */
export function useDesk(marks: Marks = nothing) {
  const model = useItems<Entry>(plugin);
  const { uid, mine, space, profile } = model;
  const today = getTodayLocalDate(profile.timezone);
  const ctx = model.context(plugin);
  const settings = ctx.settings ?? {};
  const on = (key: string) => featureEnabled(settings, key, key !== 'seasons');
  const ways = waysOf(settings);
  const circle = !!space.circle;
  /** Whether what happens here is this person's own history. */
  const own = mine || circle;
  const { pushToast } = useShellStore.getState();

  function choose(patch: Partial<Ways>) {
    const changed = Object.entries(patch).some(([k, v]) => ways[k as keyof Ways] !== v);
    if (changed) void model.updateModuleSettings?.(plugin, { ...settings, ...patch });
  }
  /** Says what was done and how to take it back. True when it was done. */
  function tell(result: CommitResult) {
    if (result.ok)
      pushToast({ message: result.label, undoLabel: 'Undo', onUndo: () => result.undo?.() });
    else pushToast({ message: result.why, tone: 'warning' });
    return result.ok;
  }
  function newVerse(passage: Passage, more: Partial<Verse> = {}) {
    const verse: Verse = {
      ...passage,
      kind: 'verse',
      title: label(passage),
      translation: '',
      text: '',
      body: '',
      codes: [],
      tags: [],
      links: [],
      activity: { [today]: 1 },
      ...more,
    };
    return makeItem<Entry>(uid, verse, !mine) as Item<Verse>;
  }
  /** Undefined when it could not be kept, so a form stays open. */
  function keep(passage: Passage, more?: Partial<Verse>) {
    const item = newVerse(passage, more);
    return model.save(item as Item<Entry>) && item;
  }
  const plans = model.items.filter(isPlan);
  const placeOf = (item: Item<Plan>, who = uid): Place =>
    placeIn(item.payload, spotOf(item, marks, who, circle));
  /** The plan someone reads now: the one read last, then the one begun last. */
  const current = plans
    .filter((p) => !p.payload.paused && !placeOf(p).over)
    .sort((a, b) => lastRead(b).localeCompare(lastRead(a)) || newer(a, b))[0];
  const nameOf = (who?: string) =>
    who === uid ? 'You' : (model.people.find((p) => p.uid === who)?.label ?? 'Former member');
  return {
    ...model,
    /** Where a passage opens in the Bible app of this person, if they gave an address. */
    bible: (passage: Passage) => appAddress(ways.app, passage),
    nameOf,
    today,
    ctx,
    settings,
    on,
    ways,
    choose,
    own,
    circle,
    marks,
    tell,
    keep,
    plans,
    prayers: model.items.filter(isPrayer),
    verses: model.items.filter(isVerse),
    placeOf,
    current,
    finish: (item: Item<Plan>) => tell(finish(ctx, item, placeOf(item))),
    note: (passage: Passage, day = today) => tell(noteReading(ctx, passage, day)),
  };
}
const lastRead = (p: Item<Plan>) => Object.keys(p.payload.activity).sort().at(-1) ?? '';
const newer = (a: Item<Plan>, b: Item<Plan>) =>
  b.payload.start.localeCompare(a.payload.start) || a.id.localeCompare(b.id);
export type Desk = ReturnType<typeof useDesk>;

/** In a circle everyone's own place stands in the log. A widget asks for it and does not listen. */
export function useWidgetDesk() {
  const [marks, set] = useState<Marks>();
  const [turn, again] = useState(0);
  const model = useDesk(marks);
  const { circle, today, ctx, items } = model;
  // A plan someone else began holds no place of mine, so the log is asked in every circle.
  const wanted = circle && model.on('plans');
  // The list is a new array on every render. Only a changed plan is a reason to ask again.
  const seen = items
    .filter(isPlan)
    .map((p) => `${p.id} ${p.revision}`)
    .join();
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void readLog<Note>(ctx, plugin, { startDate: yearsBack(today), endDate: today }).then(
      (found) => live && set(found),
      () => live && set({}),
    );
    return () => {
      live = false;
    };
  }, [wanted, today, seen, turn]);
  return {
    ...model,
    ready: model.ready && (!wanted || !!marks),
    finish(item: Item<Plan>) {
      const done = model.finish(item);
      again(turn + 1);
      return done;
    },
  };
}
/**
 * In a circle a place in a plan and the practice of a verse stand in the log, also from last year.
 * What rested for longer than this quietly leaves the practice.
 */
const yearsKept = 3;
const yearsBack = (today: string) => `${Number(today.slice(0, 4)) - yearsKept + 1}-01-01`;

const day = 86_400_000;
/** What was read in earlier years. Those documents hardly change, so one answer serves a whole day. */
function useEarlier(model: Desk, wanted: boolean, first: string): Marks {
  const { repo, space } = model;
  const [found, set] = useState<Marks>(nothing);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void repo
      .page<Log<Note>>(`${space.root}/modules/${plugin}/logs`, {}, undefined, 24, day)
      .then((years) => live && set(entriesOfLog(years.filter((y) => y.id < first))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [repo, space.root, wanted, first]);
  return found;
}

/** The whole room. `shelf` also asks for what was read in earlier years. */
export function useScripture(shelf = false) {
  const { space } = useSpace();
  const log = useLog<Note>(plugin, space.circle ? yearsKept : 1);
  const model = useDesk(log.marks);
  const { uid, today, circle, own, ctx, verses, plans, placeOf, tell } = model;
  const recorded = model.on('record');
  const first = space.circle ? yearsBack(today) : today;
  const earlier = useEarlier(model, shelf && own && recorded, first.slice(0, 4));
  const readings = useMemo(() => readingsIn(log.marks, uid), [log.marks, uid]);
  const everything = useMemo(
    () => (earlier === nothing ? readings : [...readingsIn(earlier, uid), ...readings]),
    [earlier, readings, uid],
  );
  const covered: Coverage = coverage(
    everything,
    plans.map((item) => ({ plan: item.payload, read: placeOf(item).read })),
  );

  const recall = (item: Item<Verse>) => (own ? recallOf(item, uid, circle, log.marks) : undefined);
  const write = (item: Item<Verse>, next: Recall, say?: string) => {
    if (circle) return log.write(today, logKey('m', item.id, uid), { ...next }, say);
    model.update(
      item as Item<Entry>,
      { learn: true, ...remembered(item.payload, uid, next) } as Partial<Entry>,
      say,
    );
  };
  /** The fields that take a verse into someone's own practice, or out of it. */
  const practised = (v: Verse, want: boolean): Partial<Verse> =>
    want
      ? {
          learn: true,
          memoryBy: { ...v.memoryBy, [uid]: v.memoryBy?.[uid] ?? fresh(today) },
        }
      : { learn: false };
  function learn(item: Item<Verse>, want: boolean) {
    const say = `${item.payload.title} is ${want ? 'in your practice' : 'out of practice'}`;
    if (!circle)
      return void model.update(
        item as Item<Entry>,
        practised(item.payload, want) as Partial<Entry>,
        say,
      );
    const before = log.marks[logKey('m', item.id, uid)];
    const state = before?.next ? (before as Recall) : fresh(today);
    const { level, next, last, reviews } = state;
    log.write(
      today,
      logKey('m', item.id, uid),
      { level, next, last, reviews, ...(want ? {} : { off: true }) },
      say,
    );
  }
  /** Keeps a review. False when the verse was not due, and nothing changed. */
  function review(item: Item<Verse>, knew: boolean) {
    const before = recall(item);
    const next = before && reviewed(before, knew, today);
    if (!next) return false;
    write(item, next, `${item.payload.title} comes back ${dayWords(next.next, today)}`);
    return true;
  }
  const practice = verses.flatMap((item) => {
    const state = recall(item);
    return state ? [{ item, state }] : [];
  });
  return {
    ...model,
    log,
    readings,
    everything,
    covered,
    recall,
    learn,
    practised,
    review,
    practice,
    due: practice.filter((p) => isDue(p.state, today)),
    stepBack: (item: Item<Plan>) => tell(stepBack(ctx, item, placeOf(item), readings)),
    goTo: (item: Item<Plan>, plan: Plan, read: number) => goTo(ctx, item, plan, read),
    /** Takes one reading out of the record. A plan keeps its place. */
    forget: ({ key, day: on }: Kept, say: string) => log.remove(on, key, say),
  };
}
export type Model = ReturnType<typeof useScripture>;
export function dayWords(next: Day, today: Day) {
  const left = diff(today, next);
  return left === 1 ? 'tomorrow' : left <= 0 ? 'today' : `on ${format(next)}`;
}
