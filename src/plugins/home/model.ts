import { permits } from '@core/connections/model';
import { useSpace } from '@core/connections/Spaces';
import { makeItem, useItems } from '@core/data/items';
import { logKey, useLog } from '@core/data/logs';
import { binned, deskOf, keepItem, takeBack, Unsaved } from '@core/data/save';
import { entityUri, type Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { useEffect, useMemo, useState } from 'react';
import {
  byNeed,
  careOf,
  type HomeEntry,
  type Marks,
  mayShare,
  movePatch,
  onDay,
  type Paid,
  type Past,
  pastOf,
  type Row,
  removePatch,
  rhythmFields,
  roomsOf,
  unproven,
  type Work,
  whose,
} from './engine';
import { lastTime, namedAfter, type Rhythm } from './rhythm';
import { costFor, type Did, freshKey, markDone, markSkipped, reach, workOf } from './work';

/** What this person set for themselves. A circle has no settings of its own. */
interface Settings {
  /** The order of the rooms at home, with those that are still empty. */
  rooms?: string[];
  /** When someone last said whether added chores had really been done, by space. */
  asked?: Record<string, string>;
}
const partNames = ['chores', 'assets', 'turns', 'costs', 'labels'] as const;
export type PartName = (typeof partNames)[number];

/** A first date for work that belongs to a month or a date: this one if it is open, else the next. */
export function firstDay(rhythm: Rhythm, today: Day): Day | undefined {
  if (rhythm.months?.includes(Number(today.slice(5, 7)))) return today;
  return namedAfter(rhythm, add(today, -1));
}
export function useHome() {
  const model = useItems<HomeEntry>('home');
  const { profile, uid, space, people, mine, records, updateModuleSettings } = model;
  const today = getTodayLocalDate(profile.timezone);
  const ctx = model.context('home');
  const stored = (ctx.settings ?? {}) as Settings & Record<string, unknown>;
  const circle = !!space.circle;
  const on = (part: PartName) => featureEnabled(stored, part) && (part !== 'turns' || circle);
  const [chores, assets] = [on('chores'), on('assets')];
  const kept = useMemo(() => {
    const live = ((records.home ?? []) as Row[]).filter((r) => !r.deletedAt);
    return {
      chores: chores
        ? live
            .filter((r) => r.payload.kind === 'chore')
            .map((r) => careOf(r, today))
            .sort(byNeed)
        : [],
      assets: assets
        ? live
            .filter((r) => r.payload.kind === 'asset')
            .sort((a, b) => a.payload.title.localeCompare(b.payload.title))
        : [],
    };
  }, [records.home, today, chores, assets]);
  const active = circle ? people.map((p) => p.uid) : [uid];
  const { pushToast } = useShellStore.getState();
  /** Runs one change. When it cannot be kept, a notice says why and nothing changes. */
  function attempt(work: () => () => void, say: string) {
    try {
      const onUndo = work();
      pushToast({ message: say, tone: 'positive', undoLabel: 'Undo', onUndo });
      return true;
    } catch (error) {
      if (!(error instanceof Unsaved)) throw error;
      pushToast({ message: error.message, tone: 'warning' });
      return false;
    }
  }
  function add(
    entry: Pick<HomeEntry, 'kind' | 'title' | 'room'> & Partial<HomeEntry>,
    quiet = false,
  ) {
    const item = makeItem<HomeEntry>(
      uid,
      { body: '', tags: [], links: [], activity: {}, ...entry },
      !mine,
    );
    return model.save(item, quiet) ? item : undefined;
  }
  return {
    ...model,
    ...kept,
    ctx,
    today,
    on,
    stored,
    active,
    attempt,
    add,
    rooms: roomsOf([...kept.chores.map((c) => c.item), ...kept.assets], mine ? stored.rooms : []),
    set: (patch: Settings) => void updateModuleSettings?.('home', { ...stored, ...patch }),
    may: (item: Row) => reach(ctx, item),
    /** Whose turn it is, or undefined for anyone. */
    holder: (item: Row) => (on('turns') ? whose(item.payload, active) : undefined),
    nameOf: (who: string) =>
      who === uid ? 'You' : (people.find((p) => p.uid === who)?.label ?? 'A former member'),
    done: (
      item: Row,
      did: Did = { day: today },
      change?: Parameters<typeof markDone>[3]['change'],
    ) =>
      attempt(
        () => markDone(ctx, item, did, { active, change }),
        `Done: ${item.payload.title}${did.day === today ? '' : `, ${onDay(did.day, today)}`}`,
      ),
    /** Several new chores at once, with one way back. */
    addAll(ideas: readonly (Pick<HomeEntry, 'title' | 'room'> & Rhythm)[]) {
      const made = ideas.flatMap(
        ({ title, room, ...rhythm }) =>
          add(
            {
              kind: 'chore',
              title,
              room,
              ...rhythmFields(rhythm),
              notYet: true,
              snoozeUntil: firstDay(rhythm, today),
            },
            true,
          ) ?? [],
      );
      if (!made.length) return;
      pushToast({
        message:
          made.length === 1 ? `Added ${made[0]?.payload.title}` : `Added ${made.length} chores`,
        tone: 'positive',
        undoLabel: 'Undo',
        onUndo: () => {
          for (const item of made)
            void model.save(
              binned(model.repo.find<Row>(`${model.path}/${item.id}`) ?? item, uid),
              true,
            );
        },
      });
    },
    /** The same change on several records, with one way back for all of them. */
    changeAll(rows: readonly Row[], patch: (p: HomeEntry) => Partial<HomeEntry>, say: string) {
      const desk = { ...deskOf(ctx, 'home'), owner: space.role === 'owner' };
      attempt(() => {
        const changed = rows.map((before) => {
          const { item: after } = keepItem(
            desk,
            {
              ...before,
              revision: before.revision + 1,
              updatedAt: new Date().toISOString(),
              payload: { ...before.payload, ...patch(before.payload) },
            },
            before,
            { quiet: true },
          );
          return { before, after };
        });
        return () => {
          for (const { before, after } of changed) takeBack(desk, before, after);
        };
      }, say);
    },
  };
}
export type Model = ReturnType<typeof useHome>;

export const referTo = (
  { space }: Pick<Model, 'space'>,
  { id, payload }: Row,
  relation: Reference['relation'] = 'references',
): Reference => ({
  targetPlugin: 'home',
  targetId: id,
  label: payload.title,
  uri: entityUri(space.root, 'home', 'items', id),
  relation,
});

/** The history of this house. One listener, and one read for each year of it. */
export function useWork(model: Model) {
  const { ctx, today, uid, mine, scope, items, active, repo, space, people, attempt } = model;
  const log = useLog<Work>('home', 12);
  const marks = log.marks as Marks;
  const past = useMemo(() => pastOf(items, marks), [model.records.home, marks]);
  const owner = people.find((p) => p.role === 'owner')?.uid;
  const change = log.open ? log.change : undefined;
  const desk = () => ({ ...deskOf(ctx, 'home'), owner: space.role === 'owner' });
  const bare = ({ work: { by: _, gone: __, ...rest } }: Past): Work => rest;
  /** One item change with one mark. Answers with the way back for the item. */
  function together(
    item: Row,
    patch: Partial<HomeEntry>,
    extra: Parameters<typeof keepItem>[3] = {},
  ) {
    const before = repo.find<Row>(`${model.path}/${item.id}`) ?? item;
    const { item: after } = keepItem(
      desk(),
      {
        ...before,
        revision: before.revision + 1,
        updatedAt: new Date().toISOString(),
        payload: { ...before.payload, ...patch },
      },
      before,
      extra,
    );
    return () => takeBack(desk(), before, after);
  }
  const asked = model.stored.asked?.[space.root];
  return {
    past,
    ready: !log.open || log.ready,
    open: log.open,
    of: (...ids: string[]) => past.filter((x) => ids.includes(x.of.id)),
    /** Whether this person may put it right or take it out. */
    own: ({ key, of, work }: Past) =>
      log.open &&
      model.canAdd &&
      (of.payload.kind === 'asset' || model.may(of) !== 'look') &&
      (!key || mine || work.by === uid || permits(scope, 'full_edit')),
    done: (item: Row, did?: Did) => model.done(item, did, change),
    skip: (item: Row) =>
      attempt(
        () => markSkipped(ctx, item, today, { change }),
        `Left out this time: ${item.payload.title}`,
      ),
    putOff: (item: Row, day: Day) =>
      model.update(item, { snoozeUntil: day }, `Put off until ${onDay(day, today)}`),
    /** A service or a repair of a thing. It has no rhythm, so only the history changes. */
    note(item: Row, kind: 'done' | 'repair', did: Did) {
      const say = kind === 'repair' ? 'Repair noted' : 'Service noted';
      log.write(
        did.day,
        freshKey(item.id, did.day),
        workOf(ctx, kind, did),
        `${say}: ${item.payload.title}`,
      );
      return true;
    },
    /** Puts one time right: its day, who did it, how long it took, what it cost. */
    correct(x: Past, did: Did) {
      const { key, of, day, work } = x;
      const who = did.who ?? work.who ?? (work.by || undefined);
      const mark = workOf(ctx, work.kind, { ...did, who }, work.was);
      const moved = did.day !== day;
      const chore = of.payload.kind === 'chore';
      const p = of.payload;
      const last = lastTime(p) ?? '';
      const latest = did.day >= last || day === last;
      const patch: Partial<HomeEntry> = {
        ...(moved && chore && work.kind === 'done' ? movePatch(p, day, did.day, work.was) : {}),
        ...(chore && latest && (did.cost || p.cost?.day === day) && model.may(of) === 'edit'
          ? { cost: did.cost?.minor ? costFor(p, did.cost, did.day) : undefined }
          : {}),
      };
      const to = key && !moved ? key : freshKey(of.id, did.day);
      return attempt(() => {
        const extra = [log.change(did.day, to, mark)];
        const back = Object.keys(patch).length ? together(of, patch, { extra }) : undefined;
        if (!back) repo.post(extra);
        // In a circle a commit touches one mark, so the old place is cleared by itself.
        if (key && moved) repo.post([log.change(day, key, null)]);
        return () => {
          back?.();
          if (key && !moved) return repo.post([log.change(day, key, bare(x))]);
          repo.post([log.change(did.day, to, null)]);
          if (key) repo.post([log.change(day, key, bare(x))]);
        };
      }, 'The history is put right');
    },
    remove(x: Past) {
      const { key, of, day, work } = x;
      const chore = of.payload.kind === 'chore';
      const patch =
        chore && work.kind === 'done'
          ? removePatch(of.payload, day, work.was)
          : chore && work.kind === 'skip'
            ? { snoozeUntil: undefined }
            : undefined;
      return attempt(() => {
        const extra = key ? [log.change(day, key, null)] : [];
        const back = patch ? together(of, patch, { extra, quiet: true }) : undefined;
        if (!back) repo.post(extra);
        return () => {
          back?.();
          if (key) repo.post([log.change(day, key, bare(x))]);
        };
      }, 'Taken out of the history');
    },
    /** Chores from earlier versions that say they were done on the day they were added. */
    doubtful:
      log.open && log.settled
        ? unproven(
            model.chores.map((c) => c.item),
            marks,
            model.profile.timezone,
            asked,
          ).filter((r) => model.may(r) === 'edit')
        : [],
    answer(rows: readonly Row[], done: boolean) {
      if (!done)
        model.changeAll(
          rows,
          () => ({ notYet: true, lastDone: undefined, activity: {} }),
          rows.length === 1 ? 'Kept as not yet done' : `${rows.length} kept as not yet done`,
        );
      model.set({
        asked: { ...model.stored.asked, [space.root]: new Date().toISOString() },
      });
    },
    shared: mayShare(marks, owner),
    share: (on: boolean) =>
      repo.post([log.change(today, logKey('share', uid), { kind: 'share', on })]),
    active,
  };
}
export type WorkLog = ReturnType<typeof useWork>;

/**
 * What Money knows about these records, by record. Asked again when the capture sheet closes, since
 * a cost may have been handed over there.
 */
export function useLedger(uris: readonly string[]) {
  const { registry, configs, context } = useSpace();
  const capturing = useShellStore((s) => s.quickCaptureOpen);
  const [known, tell] = useState<Record<string, Paid[]>>({});
  const on = configs.some((c) => c.pluginId === 'money' && c.enabled);
  const asked = uris.join(' ');
  useEffect(() => {
    const source = on ? registry.getById('money')?.factsProvider : undefined;
    if (!source || capturing || !asked) return;
    let live = true;
    const ask = async (uri: string): Promise<[string, Paid[]]> => {
      const facts = await source.facts(context('money'), { about: { uri } }).catch(() => []);
      return [
        uri,
        facts.flatMap(({ id, label: title, minorUnits: minor, currency, day }) =>
          minor && currency && day ? [{ id, title, minor: Math.abs(minor), currency, day }] : [],
        ),
      ];
    };
    void Promise.all(asked.split(' ').map(ask)).then((all) => {
      if (live) tell(Object.fromEntries(all));
    });
    return () => {
      live = false;
    };
  }, [asked, on, capturing, registry]);
  return known;
}
