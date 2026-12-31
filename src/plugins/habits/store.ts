import { emitCoreEvent } from '@core/automations/engine';
import { change, type Documents, put } from '@core/data/documents';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import {
  type Check,
  clear,
  type Entry,
  exposed,
  key,
  type Logging,
  logBatch,
  type Month,
  summaryOf,
} from './engine';

export interface Desk {
  repo: Documents;
  uid: string;
  timezone: string;
  /** The space the habit lives in. The check-in itself always belongs to the person. */
  root: string;
}
export interface Options extends Logging {
  /** Asks for all habits. Given when the list handed over may be a part of them. */
  every?: () => Promise<Entry[]>;
}
export const monthPath = (uid: string, day: string) =>
  `users/${uid}/habitRollups/${day.slice(0, 7)}`;

/** What happened, for automations. Only when a habit was just kept, not at every sip on the way. */
function announce({ root }: Desk, h: Entry, day: Day) {
  const { title, anchor, mode } = h.payload;
  const said = { pluginId: 'habits', itemId: h.id, root, day, data: { title, anchor } };
  emitCoreEvent({ ...said, event: 'record.completed', on: 'habit.logged' });
  if (mode === 'Routine') emitCoreEvent({ ...said, event: 'habit.routine_finished' });
}
/** Totals for others, once everything they are counted from is here. A part would say something false. */
async function countLater(
  { repo, uid, root }: Desk,
  h: Entry,
  day: Day,
  habits: Entry[],
  { every, ...frame }: Options,
) {
  if (!exposed([h], root).length) return;
  const [month, rows] = await Promise.all([
    repo.read<Month>(monthPath(uid, day)),
    every?.() ?? habits,
  ]);
  const active = rows.filter((r) => !r.deletedAt && r.payload.state === 'Active');
  const summary = summaryOf(uid, exposed(active, root), day, month?.marks ?? {}, frame);
  if (summary)
    await put(repo, [change(`${root}/summaries`, { ...summary, revision: month?.revision ?? 1 })]);
}
/**
 * One check-in: one write, or two where totals are shared. On screen before this returns. `habits`
 * holds every active habit, because the shared totals are counted from them, or `every` finds them.
 */
export function checkIn(
  desk: Desk,
  h: Entry,
  day: Day,
  check: Check,
  month: Month | undefined,
  habits: Entry[],
  options: Options = {},
) {
  const { repo, uid, timezone, root } = desk;
  const id = key(h.id, day);
  const old = month?.marks[id];
  const uncounted = options.known === false || !!options.every;
  const send = (c: Check, held: Month | undefined, how: Options) => {
    const { every: _, ...rest } = how;
    const made = logBatch(uid, timezone, root, h, day, c, held, habits, { ...rest, uncounted });
    const saved = put(repo, made.batch);
    // It is a count for others. When it cannot be made now, the next check-in makes it.
    if (uncounted) void countLater(desk, h, day, habits, how).catch(() => {});
    return { saved, next: made.next };
  };
  const { saved, next } = send(check, month, options);
  if (next.marks[id]?.score === 1 && old?.score !== 1) announce(desk, h, day);
  /** Exactly as it was before, the time and the low battery included. */
  const undo = () =>
    void send(old ?? clear, next, { ...options, known: true, lowBattery: false, at: old?.at });
  return { saved, next, undo };
}
