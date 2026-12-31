import { base, type Change, change, type Documents, put } from '@core/data/documents';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import type { BodyMonth, Mark, Patch } from './engine';

/** One document for a month. It is private by the rules: nobody else can ever read it. */
export const pathOf = (uid: string) => `users/${uid}/bodyRollups`;
export const monthQuery = (uid: string, id: string) => ({
  path: pathOf(uid),
  filter: { id },
  size: 1,
});
/**
 * One write that names only what changed. Whatever else the day holds stays, also when this device
 * has not seen it yet.
 */
export function dayChange(uid: string, day: Day, patch: Patch, month?: BodyMonth): Change {
  const id = day.slice(0, 7);
  const fresh = base(id);
  const data = {
    ...fresh,
    createdAt: month?.createdAt ?? fresh.createdAt,
    marks: { [day]: patch as Mark },
  } as BodyMonth;
  return { ...change(pathOf(uid), data), mergeKey: day, patch: true };
}
export const saveDay = (
  repo: Documents,
  uid: string,
  day: Day,
  patch: Patch,
  month?: BodyMonth | null,
) => put(repo, [dayChange(uid, day, patch, month ?? undefined)]);
