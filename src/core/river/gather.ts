import { type Session, useSpace } from '@core/connections/Spaces';
import { useNoted } from '@core/data/useRows';
import type { DateRange, TimelineEvent } from '@core/plugins/types';
import { useEffect, useState } from 'react';

export interface Days {
  /** Newest day first. Within a day by time, then by title. */
  events: TimelineEvent[];
  /** Modules that could not answer. A screen names them instead of showing a quiet day. */
  missing: string[];
}
const kept = new Map<string, Days>();
const keyOf = (root: string, { startDate, endDate }: DateRange, plans: boolean) =>
  `${root} ${startDate} ${endDate}${plans ? ' plans' : ''}`;
const timeOf = (e: TimelineEvent) => e.at ?? '99';
/**
 * What every module that is on says about a stretch of days. The same answer for every screen. With
 * `plans`, modules that only log are left out.
 */
export async function gatherDays(
  {
    configs,
    registry,
    context,
    space,
  }: Pick<Session, 'configs' | 'registry' | 'context' | 'space'>,
  range: DateRange,
  plans = false,
): Promise<Days> {
  const asked = configs.flatMap((c) => {
    const manifest = c.enabled ? registry.getById(c.pluginId) : undefined;
    return manifest?.timelineProvider && !(plans && manifest.onlyLogs) ? [manifest] : [];
  });
  const missing: string[] = [];
  const groups = await Promise.all(
    asked.map((m) =>
      Promise.resolve(m.timelineProvider?.projectTimeline(context(m.id), range, plans)).catch(
        () => {
          missing.push(m.displayName);
          return [] as TimelineEvent[];
        },
      ),
    ),
  );
  const events = groups
    .flatMap((g) => g ?? [])
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        timeOf(a).localeCompare(timeOf(b)) ||
        a.title.localeCompare(b.title),
    );
  const days = { events, missing };
  if (kept.size > 20) kept.clear();
  kept.set(keyOf(space.root, range, plans), days);
  return days;
}
/**
 * The days a page wants to draw. What another screen gathered earlier is there at once, and a newer
 * answer takes its place when something changed. Undefined until anything is known.
 */
export function useDays({ startDate, endDate }: DateRange, plans = false): Days | undefined {
  const session = useSpace();
  const noted = useNoted(session.repo);
  const key = keyOf(session.space.root, { startDate, endDate }, plans);
  const [found, set] = useState<{ key: string; days: Days }>();
  const on = session.configs.flatMap((c) => (c.enabled ? [c.pluginId] : [])).join();
  useEffect(() => {
    let live = true;
    void gatherDays(session, { startDate, endDate }, plans).then((days) => {
      if (live) set({ key, days });
    });
    return () => {
      live = false;
    };
    // `index` changes with every record on screen, and `noted` with an expense or a call.
  }, [key, on, session.index, noted]);
  return found?.key === key ? found.days : kept.get(key);
}
/** Forgets what was gathered, for when someone signs out. */
export function forgetDays() {
  kept.clear();
}
