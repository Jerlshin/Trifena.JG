import { openTabs, tabId } from './tab';

/**
 * Changes made before the real store is listening. The first screen comes from this device, so
 * someone can tick a habit and close the app before Firestore has even started. Kept in
 * localStorage because that write is finished when the call returns.
 */
const prefix = 'trifena.outbox';
export interface Waiting<T> {
  key: string;
  value: T;
}
/** Records and the arrangement of the workspace travel separately. */
export type Lane = 'records' | 'space';
const start = (lane: Lane, uid: string) => `${prefix}.${lane}.${uid}.`;
let count = 0;
export function stash<T>(lane: Lane, uid: string, value: T) {
  const order = `${Date.now()}.${String(count++).padStart(4, '0')}`;
  const key = `${start(lane, uid)}${tabId()}.${order}`;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return key;
  } catch {
    return '';
  }
}
export function unstash(key: string) {
  if (key) localStorage.removeItem(key);
}
/** What earlier visits left behind. Call this before the first change of a new page. */
export function leftovers<T>(lane: Lane, uid: string): Waiting<T>[] {
  const order = (key: string) => key.split('.').slice(-2).join('.');
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(start(lane, uid)))
      .sort((a, b) => order(a).localeCompare(order(b)))
      .flatMap((key) => {
        try {
          return [{ key, value: JSON.parse(localStorage.getItem(key) ?? '') as T }];
        } catch {
          localStorage.removeItem(key);
          return [];
        }
      });
  } catch {
    return [];
  }
}
/** Leaves out what another open tab is still sending itself. */
export async function abandoned<T>(lane: Lane, uid: string, found: Waiting<T>[]) {
  if (!found.length) return found;
  const open = await openTabs();
  const owner = (key: string) => key.slice(start(lane, uid).length).split('.')[0] ?? '';
  return found.filter((w) => owner(w.key) === tabId() || !open.has(owner(w.key)));
}
/** Whether anything typed or ticked here has not reached the store yet. */
export function undelivered(uid: string) {
  return leftovers('records', uid).length + leftovers('space', uid).length > 0;
}
