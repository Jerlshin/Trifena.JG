import { useSpace } from '@core/connections/Spaces';
import type { NormalizedTimeSeries as Series } from '@core/plugins/types';
import { whenIdle } from '@core/ui/idle';
import { type LocalDateString as Day, getTodayLocalDate } from '@shared/dates/localDate';
import { useEffect, useMemo, useState } from 'react';
import { comparing, daysOf, type Findings, pairKey } from './engine';
import { flat, past, seriesIn, useRooms } from './rooms';
import { type Found, type Prefs, useOwn, usePrefs } from './store';

/** Twelve weeks up to yesterday. Today is not over, so it would count as a poor day. */
export const window = 84;
/** So many measures of a room are compared without being asked. More pairs hide real findings. */
const unasked = 2;
/** Which measures take part. The person's own choice always wins. */
export function chosen(all: readonly Series[], compared: Prefs['compared']) {
  const count = new Map<string, number>();
  return all.filter((s) => {
    if (!s.correlatable) return false;
    const n = count.get(s.pluginId) ?? 0;
    count.set(s.pluginId, n + 1);
    return compared[s.seriesId] ?? n < unasked;
  });
}
/** Changes when a value, a measure or a day does. The same signature gives the same findings. */
export function signature(all: readonly Series[], days: readonly Day[]) {
  let sum = 5381;
  const mix = (n: number) => {
    sum = (Math.imul(sum, 33) ^ n) >>> 0;
  };
  const text = (s: string) => {
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
  };
  for (const s of all) {
    text(s.seriesId + s.aggregation);
    for (const p of s.points) {
      text(p.date);
      text(String(p.value));
    }
  }
  return `${days[0]} ${days.length} ${all.length} ${sum}`;
}
const done = new Map<string, Findings>();
/** Works while nobody is waiting, eight milliseconds at a time, so the page never stands still. */
export function inPieces<T>(steps: Generator<void, T>, finish: (value: T) => void, piece = 8) {
  let stop = () => {};
  const go = () => {
    const until = performance.now() + piece;
    do {
      const { done: over, value } = steps.next();
      if (over) return finish(value);
    } while (performance.now() < until);
    stop = whenIdle(go);
  };
  stop = whenIdle(go);
  return () => stop();
}
export function useFindings(on = true) {
  const { profile, mine } = useSpace();
  const { prefs } = usePrefs();
  const today = getTodayLocalDate(profile.timezone);
  const days = useMemo(() => daysOf(past(today, window)), [today]);
  const rooms = useRooms(on ? `series ${today}` : '', async (hand) => {
    const told = await seriesIn(hand, past(today, window));
    return { ...told, value: flat(told) };
  });
  const series = rooms.report?.value;
  const compared = mine ? prefs.compared : {};
  const wanted = JSON.stringify(compared);
  const { taking, name } = useMemo(() => {
    const some = chosen(series ?? [], JSON.parse(wanted));
    return { taking: some, name: series ? signature(some, days) : '' };
  }, [series, wanted, days]);
  const [, look] = useState('');
  useEffect(() => {
    if (!name || done.has(name)) return;
    return inPieces(comparing(taking, days), (found) => {
      if (done.size > 6) done.clear();
      done.set(name, found);
      look(name);
    });
  }, [name]);
  const found = done.get(name);
  const own = useOwn<Found>('findings');
  const old = own.item?.payload.kind === 'findings' ? own.item.payload : undefined;
  const keys = (links: { a: string; b: string }[]) =>
    links
      .map((l) => pairKey(l.a, l.b))
      .sort()
      .join('|');
  const now = found?.links.map((l) => ({
    a: l.a.seriesId,
    b: l.b.seriesId,
    lag: l.lag,
    split: l.split,
    more: l.more,
    less: l.less,
    days: l.days,
  }));
  const fresh = !!now && keys(now) !== keys(old?.links ?? []);
  // Kept when something is new, and once a week so the widget does not grow old. A room that could
  // not answer may be why a finding is gone, so then fewer findings never replace more.
  const old7 = !!old && daysOf({ startDate: old.day, endDate: today }).length > 7;
  const write =
    mine &&
    own.settled &&
    !!now &&
    !rooms.busy &&
    (!rooms.report?.missing.length || !old || now.length >= old.links.length) &&
    (!old || fresh || old7);
  const first = new Set((old?.links ?? []).map((l) => pairKey(l.a, l.b)));
  const newest = !!old && old.day === today && old.since === today;
  useEffect(() => {
    if (!write || !now) return;
    own.keep({
      kind: 'findings',
      title: 'Findings',
      day: today,
      since: fresh || !old ? today : old.since,
      links: now,
    });
  }, [write]);
  return {
    ...rooms,
    days,
    today,
    series: series ?? [],
    found,
    /** Since when the findings are the same. */
    since: old?.since ?? today,
    isNew: (a: string, b: string) => newest || (!!old && !first.has(pairKey(a, b))),
  };
}
export type Finder = ReturnType<typeof useFindings>;
