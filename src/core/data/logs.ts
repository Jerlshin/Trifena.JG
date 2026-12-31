import { useSpace } from '@core/connections/Spaces';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { useMemo } from 'react';
import { base, type Change, change, type Documents } from './documents';
import { useRows } from './useRows';

interface Signed {
  /** Who wrote it. The rules check this and nobody can change it. */
  by: string;
  /** Taken back. The mark stays, so an undo can bring it home. */
  gone?: true;
}
export type Mark<M> = M & Signed;
/** One document a year, or a second one once it grows long. Reading a whole year costs one read. */
export interface Log<M> extends BaseDocument {
  marks: Record<string, Mark<M>>;
  /** The mark the last change touched. */
  last: string;
}
const full = 600_000;
const most = 24;

/** Joins what makes an entry unique. Field names of a document allow only some characters. */
export function logKey(...parts: (string | number)[]) {
  return parts.map((p) => String(p).replace(/[^A-Za-z0-9-]/g, '-')).join('_');
}
interface Place {
  repo: Documents;
  root: string;
  plugin: string;
  uid: string;
}
const pathOf = ({ root, plugin }: Pick<Place, 'root' | 'plugin'>) =>
  `${root}/modules/${plugin}/logs`;
/** The document an entry lives in, or the one a new entry goes to. */
function periodOf<M>(logs: readonly Log<M>[], year: string, key: string) {
  const mine = logs.filter((l) => l.id.startsWith(year)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const holds = mine.find((l) => l.marks[key]);
  const last = mine.at(-1);
  if (holds) return holds;
  if (!last) return base(year);
  if (JSON.stringify(last.marks).length < full) return last;
  const letter = last.id.slice(4) || 'a';
  return base(`${year}${String.fromCharCode(letter.charCodeAt(0) + 1)}`);
}
/**
 * One entry as a change, to commit together with the record it belongs to. `patch` sends only the
 * fields given and leaves the others. Pass the logs already loaded, or none for a new entry.
 */
export function logChange<M extends object>(
  { root, plugin, uid }: Omit<Place, 'repo'>,
  day: string,
  key: string,
  mark: M | null,
  { logs = [], patch }: { logs?: readonly Log<M>[]; patch?: boolean } = {},
): Change {
  const period = periodOf(logs, day.slice(0, 4), key);
  const old = (period as Partial<Log<M>>).marks?.[key];
  const by = old?.by ?? uid;
  const next = mark ? { ...mark, by } : { by, gone: true };
  return {
    ...change(pathOf({ root, plugin }), {
      ...period,
      updatedAt: new Date().toISOString(),
      revision: period.revision + (logs.length ? 1 : 0),
      marks: { [key]: next },
      last: key,
    } as BaseDocument),
    mergeKey: key,
    ...(patch && mark ? { patch } : {}),
  };
}
/** Entries that still count, by key. Two documents of one year read as one. */
export function entriesOfLog<M>(logs: readonly Log<M>[]): Record<string, Mark<M>> {
  const all: Record<string, Mark<M>> = {};
  for (const log of logs)
    for (const [key, mark] of Object.entries(log.marks ?? {})) if (!mark.gone) all[key] = mark;
  return all;
}
const listed = (from: string) => ({
  filter: {},
  size: most,
  // `2025z` sorts after every part of 2025 and before 2026.
  after: `${Number(from.slice(0, 4)) - 1}z`,
});
/** For series and measures. Costs one read a year, and none while the page is listening. */
export async function readLog<M>(ctx: SpaceContext, plugin: string, range: DateRange) {
  if (!ctx.repo) return {};
  const root = `${ctx.spaceType === 'circle' ? 'circles' : 'users'}/${ctx.spaceId}`;
  // Nobody reads the log of another person: it holds private records next to shared ones.
  if (ctx.spaceType === 'personal' && ctx.spaceId !== ctx.viewerUid) return {};
  const { filter, size, after } = listed(range.startDate);
  const logs = await ctx.repo.page<Log<M>>(pathOf({ root, plugin }), filter, after, size, 300_000);
  return entriesOfLog(logs.filter((l) => l.id.slice(0, 4) <= range.endDate.slice(0, 4)));
}

/**
 * The history of a module on a page. `years` counts back from this one. In someone else's space there
 * is none, and `open` says so.
 */
export function useLog<M extends object>(plugin: string, years = 1) {
  const { repo, space, mine, profile } = useSpace();
  const { root } = space;
  const { uid } = profile;
  const today = getTodayLocalDate(profile.timezone);
  const open = mine || !!space.circle;
  const { size, after } = listed(String(Number(today.slice(0, 4)) - years + 1));
  const { rows, settled } = useRows<Log<M>>(
    repo,
    open ? pathOf({ root, plugin }) : '',
    {},
    size,
    after,
  );
  const logs = rows ?? [];
  const marks = useMemo(() => entriesOfLog(rows ?? []), [rows]);
  const place = { root, plugin, uid };
  const send = (day: string, key: string, mark: M | null, patch?: boolean) =>
    repo.post([logChange(place, day, key, mark, { logs, patch })]);
  const bare = (key: string) => {
    const { by: _, gone: __, ...rest } = marks[key] ?? { by: '' };
    return key in marks ? (rest as M) : null;
  };
  const tell = (say: string | undefined, onUndo: () => void) => {
    if (say) useShellStore.getState().pushToast({ message: say, undoLabel: 'Undo', onUndo });
  };
  return {
    open,
    marks,
    ready: !!rows,
    settled,
    /** For a commit that also changes a record. */
    change: (day: string, key: string, mark: M | null, patch?: boolean) =>
      logChange(place, day, key, mark, { logs, patch }),
    write(day: string, key: string, mark: M, say?: string) {
      const before = bare(key);
      send(day, key, mark);
      tell(say, () => send(day, key, before));
    },
    /** Changes a few fields. The rest of the entry stays as whoever changed it last left it. */
    patch(day: string, key: string, fields: Partial<M>) {
      send(day, key, fields as M, true);
    },
    remove(day: string, key: string, say?: string) {
      const before = bare(key);
      send(day, key, null);
      if (before) tell(say, () => send(day, key, before));
    },
  };
}
