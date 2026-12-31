import { type Session, useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import type { Item } from '@core/data/item';
import { useRows } from '@core/data/useRows';
import { featureEnabled } from '@core/plugins/live';
import {
  addDaysLocalDate as addDays,
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
  localMidnightMillis,
} from '@shared/dates/localDate';
import { useEffect, useMemo, useState } from 'react';
import {
  digestWeek,
  figuresOf,
  type Link,
  renewable,
  type Seen,
  type Snapshot,
  type Verdict,
} from './engine';
import { flat, type Hand, linesIn, numbersIn, type Report, seriesIn, useRooms } from './rooms';

export interface Question {
  kind: 'question';
  /** Every record needs one. It names no measure, so nothing of other rooms is written here. */
  title: string;
  a: string;
  b: string;
  from: Day;
  state: Verdict;
  /** One look a week. */
  seen: Seen[];
}
/** What was found last time, by the ids of the measures. Words are made when it is shown. */
export interface Found {
  kind: 'findings';
  title: string;
  day: Day;
  since: Day;
  links: (Pick<Link, 'lag' | 'split' | 'more' | 'less' | 'days'> & { a: string; b: string })[];
}
export type Kept = Snapshot | Question | Found;

export interface Prefs {
  /** Measures that come first on the page and in the widget. */
  pins: string[];
  /** Measures the person switched on or off for comparisons. */
  compared: Record<string, boolean>;
  /** Attention each area should get, from 1 to 5. */
  intent: Record<string, number>;
}
const record = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const only = <T>(value: unknown, is: (v: unknown) => v is T) =>
  Object.fromEntries(Object.entries(record(value)).filter((e): e is [string, T] => is(e[1])));
export function prefsOf(settings: Record<string, unknown>): Prefs {
  const { pins, compared, intent } = settings;
  return {
    pins: Array.isArray(pins) ? pins.filter((p): p is string => typeof p === 'string') : [],
    compared: only(compared, (v): v is boolean => typeof v === 'boolean'),
    intent: only(intent, (v): v is number => typeof v === 'number' && v >= 1 && v <= 5),
  };
}
export type Part = 'questions' | 'areas' | 'digest' | 'patterns';
/** The person's own choices for this module. They live in one's own space and are not shown in others. */
export function usePrefs() {
  const { configs, mine, updateModuleSettings } = useSpace();
  const settings = configs.find((c) => c.pluginId === 'analytics')?.settings ?? {};
  const kept = JSON.stringify(settings);
  const prefs = useMemo(() => prefsOf(JSON.parse(kept)), [kept]);
  return {
    prefs,
    has: (part: Part) => featureEnabled(settings, part, true),
    canChange: mine && !!updateModuleSettings,
    change: (patch: Partial<Prefs>) =>
      void updateModuleSettings?.('analytics', { ...settings, ...patch }),
  };
}

/** One record of this module: from the list where that is loaded, or asked for by itself. */
export function useOwn<T extends Kept>(id: string) {
  const { repo, profile, mine, records, whole } = useSpace();
  const path = `users/${profile.uid}/modules/analytics/items`;
  const here = !!whole.analytics;
  const alone = useRows<Item<T>>(repo, mine && id && !here ? path : '', { id }, 1);
  const rows = here ? ((records.analytics ?? []) as Item<T>[]) : (alone.rows ?? []);
  const item = rows.find((r) => r.id === id && !r.deletedAt);
  /** Written quietly. Nobody made this by hand, so no event and no notice follow from it. */
  function keepAs(name: string, payload: T) {
    if (!mine) return;
    const old = repo.find<Item<T>>(`${path}/${name}`) ?? rows.find((r) => r.id === name);
    const next: Item<T> = {
      ...(old ?? base(name)),
      updatedAt: new Date().toISOString(),
      revision: (old?.revision ?? 0) + 1,
      deletedAt: null,
      deletedBy: null,
      purgeAfter: null,
      author: profile.uid,
      shared: false,
      cap: 'full_edit',
      payload,
    };
    repo.post([change(path, next, old?.revision)]);
  }
  return {
    item,
    settled: here || alone.settled,
    keep: (payload: T) => keepAs(id, payload),
    keepAs,
  };
}

/** Someone with a handful of records has short lists, so asking costs next to nothing. */
export function useBudget() {
  const { records } = useSpace();
  const count = Object.values(records).reduce((n, rows) => n + rows.length, 0);
  return { reads: count < 12 ? 40 : 0, fresh: 0 };
}
export const idOfWeek = (start: Day) => `digest_${start}`;
/** What every room says about one week. Days that have not ended are left out of the figures. */
export async function weekIn(hand: Hand, session: Session, start: Day): Promise<Report<Telling>> {
  const yesterday = addDays(getTodayLocalDate(session.profile.timezone), -1);
  const last = addDays(start, 6);
  const range = { startDate: start, endDate: [last, yesterday].sort()[0] ?? last };
  const [said, series, numbers] = await Promise.all([
    linesIn(hand, session, start),
    seriesIn(hand, range),
    numbersIn(hand, range),
  ]);
  return {
    value: { lines: said.lines, figures: figuresOf(flat(series), flat(numbers)) },
    missing: [...new Set([...said.missing, ...series.missing, ...numbers.missing])],
    asOf: Math.min(...[said.asOf, series.asOf].filter(Boolean)),
  };
}
type Telling = Required<Pick<Snapshot, 'lines' | 'figures'>>;
export function weekOf(start: Day, over: boolean, report: Report<Telling>): Snapshot {
  return {
    kind: 'digest',
    title: `Week of ${format(start)}`,
    day: start,
    asOf: new Date().toISOString(),
    final: over && !report.missing.length,
    numbers: [],
    ...report.value,
    missing: report.missing,
  };
}
const withLine = ({ line: _, ...rest }: Snapshot, line?: string): Snapshot =>
  line ? { ...rest, line } : rest;
/** A week: as it was kept, or as the rooms tell it now. */
export function useWeek(start: Day, budget?: { reads: number; fresh: number }) {
  const session = useSpace();
  const { profile, weekStart, mine } = session;
  const today = getTodayLocalDate(profile.timezone);
  const { start: latest } = digestWeek(today, weekStart);
  const over = addDays(start, 6) < today;
  const { item, settled, keep } = useOwn<Snapshot>(idOfWeek(start));
  const stored = item?.payload.kind === 'digest' ? item.payload : undefined;
  const [asked, ask] = useState<{ week: Day; before?: unknown }>();
  // A week that was kept complete, or is older than the last one, stays as it is until asked for.
  const rests =
    asked?.week !== start && !!stored && ((stored.final && !!stored.figures) || start < latest);
  const { report, busy, count, renew } = useRooms(
    settled && !rests ? `week ${start}` : '',
    (hand) => weekIn(hand, session, start),
    budget,
  );
  const live = report && withLine(weekOf(start, over, report), stored?.line);
  // What was heard after the week ended has all of it. Anything older may lack the last days.
  const closed = localMidnightMillis(addDays(start, 7), profile.timezone);
  const news =
    !stored ||
    Date.parse(stored.asOf) < closed ||
    (stored.missing ?? []).length > (report?.missing.length ?? 99);
  const save =
    mine &&
    over &&
    !busy &&
    !rests &&
    !!live?.lines.length &&
    (report?.asOf ?? 0) >= closed &&
    news;
  // Only an answer that came after the press is what was asked for.
  const answered = asked?.week === start && !busy && !!live && report !== asked.before;
  useEffect(() => {
    if (!live) return;
    if (answered) {
      keep({ ...live, refreshed: new Date().toISOString() });
      ask(undefined);
    } else if (save) keep(live);
    // The answer itself is new on every render. These two say when there is something to write.
  }, [save, answered]);
  return {
    snapshot: rests ? stored : (live ?? stored),
    /** The rooms are still being asked, or nobody knows yet whether the week was kept. */
    busy: !settled || (!rests && busy),
    asOf: rests ? Date.parse(stored?.asOf ?? '') : (report?.asOf ?? 0),
    over,
    latest,
    canRefresh: !stored || !over || renewable(stored, latest),
    count,
    refresh() {
      if (over && mine) ask({ week: start, before: report });
      renew();
    },
    /** A line of one's own. It stays when the week is written again. */
    write: (line: string) => {
      const current = stored ?? live;
      if (current) keep(withLine(current, line.trim()));
    },
  };
}
