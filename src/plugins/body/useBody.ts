import { useSpace } from '@core/connections/Spaces';
import { entryId } from '@core/data/documents';
import { useListening } from '@core/data/useRows';
import { useShellStore } from '@core/state/shellStore';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  shiftMonth,
} from '@shared/dates/localDate';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type BodyMonth,
  type Days,
  type Mark,
  type Move,
  movePatch,
  type Noted,
  type Patch,
  reach,
  read,
  undoing,
  waterPatch,
} from './engine';
import { dayChange, monthQuery } from './marks';
import { type Feature, has, type Prefs, prefsOf } from './prefs';

export function usePrefs() {
  const { context, updateModuleSettings } = useSpace();
  const { settings } = context('body');
  const prefs = useMemo(() => prefsOf(settings), [settings]);
  return {
    prefs,
    feature: (key: Feature) => has(settings, key),
    set: (next: Partial<Prefs>) => {
      const all = Object.entries({ ...settings, ...next }).filter(([, v]) => v !== undefined);
      void updateModuleSettings?.('body', Object.fromEntries(all));
    },
  };
}
const monthsBetween = (from: Day, to: Day) => {
  const months: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = shiftMonth(m, 1)) months.push(m);
  return months;
};
/** The time on this person's clock, "HH:MM". */
export const timeNow = (timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone }).format();

/** Water waits this long for the day to arrive, so a glass is added to what is there already. */
const patience = 4000;

/**
 * The days up to one of them. It listens to the months the last `need` days are in, and uses what
 * this device remembers of the others. A widget asks only for the few days it draws.
 */
export function useBody(
  day: Day,
  { span = reach, need = span }: { span?: number; need?: number } = {},
) {
  const { repo, profile, mine } = useSpace();
  const { uid } = profile;
  const wanted = mine ? monthsBetween(add(day, -span), day) : [];
  const asked = mine ? monthsBetween(add(day, -need), day) : [];
  useListening(
    repo,
    asked.map((m) => monthQuery(uid, m)),
  );
  const seen = wanted.map((m) => repo.rows<BodyMonth>(monthQuery(uid, m)));
  const versions = seen.map((s) => s.version).join();
  const now = seen.at(-1);
  const ready = !mine || now?.rows !== undefined;
  const days: Days = useMemo(() => {
    const all = new Map<Day, Noted>();
    for (const { rows } of seen)
      for (const [d, mark] of Object.entries(rows?.[0]?.marks ?? {})) all.set(d as Day, read(mark));
    return all;
  }, [versions, wanted.join()]);

  // A tap can follow another before the page is drawn again, so the newest copy is read each time.
  const month = () => repo.rows<BodyMonth>(monthQuery(uid, day.slice(0, 7))).rows?.[0];
  const raw = (): Mark => month()?.marks?.[day] ?? {};
  function save(patch: Patch, say?: string) {
    if (!mine) return;
    const back = undoing(raw(), patch);
    repo.post([dayChange(uid, day, patch, month())]);
    if (!say) return;
    useShellStore.getState().pushToast({
      message: say,
      undoLabel: 'Undo',
      onUndo: () => void repo.post([dayChange(uid, day, back, month())]),
    });
  }

  /** Poured before the day was here. It shows at once and is added as soon as the rest is known. */
  const held = useRef({ ml: 0, day, pour: (_ml: number) => {} });
  const [waiting, wait] = useState(0);
  // What waits belongs to the day it was poured on, also when another one is opened meanwhile.
  if (!held.current.ml || held.current.day === day) {
    held.current.day = day;
    held.current.pour = (ml) => save(waterPatch((read(raw()).ml ?? 0) + ml));
  }
  function drink(ml: number) {
    if (month() || ready) return held.current.pour(ml);
    held.current.ml += ml;
    wait(held.current.ml);
  }
  const [flush] = useState(() => () => {
    const { ml, pour } = held.current;
    if (!ml) return;
    held.current.ml = 0;
    wait(0);
    pour(ml);
  });
  useEffect(() => flush, [day, flush]);
  useEffect(() => {
    if (ready) return flush();
    const timer = waiting ? setTimeout(flush, patience) : undefined;
    window.addEventListener('pagehide', flush);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
    };
  }, [ready, !!waiting]);

  const noted = days.get(day) ?? read();
  const shown = waiting ? { ...noted, ml: Math.max(0, (noted.ml ?? 0) + waiting) } : noted;
  /** Reads the list as it is now, so two changes in a row both count. */
  const move = (change: (moves: Move[]) => Move[], say?: string) =>
    save(movePatch(change(read(raw()).moves)), say);
  return {
    day,
    days,
    noted: shown,
    raw,
    ready,
    /** The first day that can be here at all. Before it nothing is known. */
    since: `${wanted[0] ?? day.slice(0, 7)}-01` as Day,
    /** Every month that was asked for has answered. */
    full: seen.slice(-asked.length).every((s) => s.rows !== undefined),
    mine: !!mine,
    timezone: profile.timezone,
    save,
    drink,
    move,
    addMove: (next: Omit<Move, 'id'>, say?: string) =>
      move((moves) => [...moves, { ...next, id: entryId() }], say),
  };
}
export type Diary = ReturnType<typeof useBody>;
