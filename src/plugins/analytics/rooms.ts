import { type Session, useSpace } from '@core/connections/Spaces';
import type { LocalDocuments } from '@core/data/local';
import { useNoted } from '@core/data/useRows';
import type { DigestLine } from '@core/insights/digest';
import { measureOf } from '@core/plugins/live';
import type { DateRange, SpaceContext, TrifenaPluginManifest } from '@core/plugins/types';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  getTodayLocalDate,
  localMidnightMillis,
} from '@shared/dates/localDate';
import { useEffect, useMemo, useRef, useState } from 'react';
import { atHand, hear } from './atHand';

type Room = TrifenaPluginManifest;
type Source = Pick<
  Session,
  'configs' | 'registry' | 'context' | 'repo' | 'profile' | 'records' | 'space'
>;
/** Every enabled room that can be asked, in the order the person gave them. */
export function providers({ configs, registry }: Pick<Session, 'configs' | 'registry'>): Room[] {
  return configs
    .filter((c) => c.enabled && c.pluginId !== 'analytics')
    .map((c) => registry.getById(c.pluginId))
    .filter((p) => p !== undefined)
    .filter((p) => p.analyticsProvider);
}
/** Reads a page may make for months this device never saw. They are kept, so this happens once. */
const firstReads = 60;
/** Reads a visit may make to hear what is new about the days before today. */
const freshReads = 2;

export interface Told<T> {
  /** One answer for each room that could give one. */
  rooms: { id: string; value: T }[];
  /** Ids of the rooms that could not. */
  missing: string[];
  /** The oldest moment any of the answers rests on. Zero when nobody knows. */
  asOf: number;
}
export interface Hand extends ReturnType<typeof atHand> {
  ask<T>(
    from: (room: Room, c: SpaceContext) => Promise<T> | undefined,
    only?: (room: Room) => boolean,
  ): Promise<Told<T>>;
}
/**
 * Asks rooms through what this device holds. `full` names rooms whose whole lists may be fetched,
 * because the person asked for that.
 */
export function handOf(
  session: Source,
  reads: number,
  full: ReadonlySet<string> = new Set(),
): Hand {
  const { registry, configs, repo, context } = session;
  const keepFrom = addDays(getTodayLocalDate(session.profile.timezone), -120).slice(0, 7);
  const hand = atHand(repo, { reads, keepFrom });
  const readers = new Map<string, LocalDocuments>();
  const reader = (id: string) => {
    const known = readers.get(id) ?? hand.room(id);
    readers.set(id, known);
    return known;
  };
  /** `asker` is the room on whose behalf something is read, also when it asks another one. */
  function through(id: string, asker = id): SpaceContext {
    const c = context(id);
    return {
      ...c,
      thrifty: !full.has(asker),
      ...(full.has(asker) ? {} : { repo: reader(asker) }),
      measure: async (other, metric) =>
        configs.some((m) => m.enabled && m.pluginId === other)
          ? measureOf(registry.getById(other), through(other, asker), metric)
          : null,
    };
  }
  return {
    ...hand,
    async ask(from, only = () => true) {
      const rooms = providers(session).filter(only);
      const said = await Promise.all(
        rooms.map(async (room) => {
          try {
            return { id: room.id, value: await from(room, through(room.id)) };
          } catch {
            return { id: room.id, value: undefined, failed: true };
          }
        }),
      );
      const heard = rooms.flatMap((r) => [...(hand.asked.get(r.id)?.values() ?? [])]);
      return {
        rooms: said.flatMap(({ id, value }) => (value === undefined ? [] : [{ id, value }])),
        missing: said.flatMap((r) => ('failed' in r ? [r.id] : [])),
        asOf: heard.length ? Math.min(...heard.map((a) => a.heard)) : 0,
      };
    },
  };
}
export const seriesIn = (hand: Hand, range: DateRange, only?: (room: Room) => boolean) =>
  hand.ask((room, c) => room.analyticsProvider?.getTimeSeries(c, range), only);
export const numbersIn = (hand: Hand, range: DateRange) =>
  hand.ask((room, c) => room.analyticsProvider?.getKPIs(c, range));
export const eventsIn = (hand: Hand, range: DateRange, only?: (room: Room) => boolean) =>
  hand.ask((room, c) => room.timelineProvider?.projectTimeline(c, range), only);
export async function linesIn(hand: Hand, session: Source, week: string) {
  const told = await hand.ask((room, c) =>
    room.analyticsProvider?.getWeeklyDigestSummary?.(c, week),
  );
  const lines: DigestLine[] = told.rooms.flatMap(({ id, value }) =>
    value.headline
      ? [{ pluginId: id, name: session.registry.getById(id)?.displayName ?? id, ...value }]
      : [],
  );
  return { ...told, lines };
}
export const flat = <T>(told: Told<T[]>): T[] => told.rooms.flatMap((r) => r.value);

export interface Report<T> {
  value: T;
  missing: string[];
  asOf: number;
}
/** The last answer to each question, so coming back to a page starts from it. */
const answered = new Map<string, Report<unknown>>();
/**
 * An answer made from many rooms. It is made from what is here, then once more if hearing what is
 * new changed something, and again whenever a record changes on this device.
 */
export function useRooms<T>(
  key: string,
  work: (hand: Hand) => Promise<Report<T>>,
  { reads = firstReads, fresh = freshReads }: { reads?: number; fresh?: number } = {},
) {
  const session = useSpace();
  const { repo, profile, space, index, configs } = session;
  const noted = useNoted(repo);
  const [full, count] = useState<ReadonlySet<string>>(new Set());
  const [busy, wait] = useState(true);
  const [turn, again] = useState(0);
  const settings = JSON.stringify(configs.map((c) => (c.enabled ? [c.pluginId, c.settings] : 0)));
  const name = [profile.uid, space.root, settings, key].join(' ');
  const [found, set] = useState<{ name: string; report: Report<T> }>();
  const latest = useRef({ work, session });
  latest.current = { work, session };
  const caught = useRef('');
  const ready = key && session.ready;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const show = (report: Report<T>) => {
      if (!live) return;
      if (answered.size > 24) answered.clear();
      answered.set(name, report);
      set({ name, report });
    };
    async function run() {
      wait(true);
      const hand = handOf(latest.current.session, reads, full);
      const first = await latest.current.work(hand);
      show(first);
      if (!live) return;
      // Days before today are what counts here. What was heard since midnight has them complete.
      const midnight = localMidnightMillis(getTodayLocalDate(profile.timezone), profile.timezone);
      const visit = `${name} ${midnight}`;
      const pressed = turn > 0 && !caught.current;
      if (caught.current === visit || (!fresh && !pressed)) return;
      caught.current = visit;
      const known = [...hand.asked.values()]
        .flatMap((asked) => [...asked.values()])
        .sort((a, b) => a.heard - b.heard);
      // By itself a visit asks for the oldest few. Someone who presses the button gets all of it.
      const some = pressed ? known : known.filter((a) => a.heard < midnight).slice(0, fresh);
      if (!some.length) return;
      const before = repo.noted;
      const unique = new Map(some.map(({ query }) => [JSON.stringify(query), query]));
      await Promise.all([...unique.values()].map((query) => hear(repo, query)));
      if (live && before === repo.noted)
        show(await latest.current.work(handOf(latest.current.session, 0, full)));
    }
    void run()
      .catch(() => undefined)
      .finally(() => live && wait(false));
    return () => {
      live = false;
    };
  }, [name, ready, index, noted, full, turn, reads, fresh]);
  const report =
    found?.name === name ? found.report : (answered.get(name) as Report<T> | undefined);
  return {
    report,
    busy,
    /** Fetches the lists of rooms that could not answer. Only a person asks for that. */
    count: () => count(new Set([...full, ...(report?.missing ?? [])])),
    /** Asks the server about everything again. */
    renew: () => {
      caught.current = '';
      again((n) => n + 1);
    },
  };
}
/** The names of rooms, for saying who could not answer. Rooms that are off are left out. */
export function useNames(ids: readonly string[]) {
  const { configs, registry } = useSpace();
  const names = ids.flatMap((id) =>
    configs.some((c) => c.enabled && c.pluginId === id)
      ? (registry.getById(id)?.displayName ?? [])
      : [],
  );
  return useMemo(
    () => new Intl.ListFormat(undefined, { type: 'conjunction' }).format(names),
    [names.join()],
  );
}
export const past = (today: string, days: number): DateRange => ({
  startDate: addDays(assertLocalDate(today), -days),
  endDate: addDays(assertLocalDate(today), -1),
});
