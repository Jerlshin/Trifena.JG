import { emitCoreEvent } from '@core/automations/engine';
import { type Documents, put } from '@core/data/documents';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { type Check, clear, type Entry, key, type Logging, logBatch, type Month } from './engine';

export interface Desk {
  repo: Documents;
  uid: string;
  timezone: string;
  /** The space the habit lives in. The check-in itself always belongs to the person. */
  root: string;
}
/** What happened, for automations. Only when a habit was just kept, not at every sip on the way. */
function announce({ root }: Desk, h: Entry, day: Day) {
  const { title, anchor, mode } = h.payload;
  const said = { pluginId: 'habits', itemId: h.id, root, day, data: { title, anchor } };
  emitCoreEvent({ ...said, event: 'record.completed', on: 'habit.logged' });
  if (mode === 'Routine') emitCoreEvent({ ...said, event: 'habit.routine_finished' });
}
/**
 * One check-in: one write, or two where totals are shared. On screen before this returns. `habits`
 * has to hold every active habit, because the shared totals are counted from them.
 */
export function checkIn(
  desk: Desk,
  h: Entry,
  day: Day,
  check: Check,
  month: Month | undefined,
  habits: Entry[],
  options: Logging = {},
) {
  const { repo, uid, timezone, root } = desk;
  const id = key(h.id, day);
  const old = month?.marks[id];
  const { batch, next } = logBatch(uid, timezone, root, h, day, check, month, habits, options);
  const saved = put(repo, batch);
  if (next.marks[id]?.score === 1 && old?.score !== 1) announce(desk, h, day);
  /** Exactly as it was before, the time and the low battery included. */
  const undo = () => {
    const { at: _, lowBattery: __, ...frame } = options;
    const back = { ...frame, known: true, at: old?.at };
    const before = old ?? clear;
    void put(repo, logBatch(uid, timezone, root, h, day, before, next, habits, back).batch);
  };
  return { saved, next, undo };
}
