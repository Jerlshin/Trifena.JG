import type { Item } from '@core/data/item';
import type { DayPage } from './engine';

/**
 * What an earlier year said about today is read once a day and remembered here, in a table of the
 * Journal's own. Leaving the account deletes it, see `privateTables`.
 */
export const tableName = 'trifena_rows_journal_';
const store = 'memory';
/** Storage of a private window may never answer. A page does not wait for it. */
const patience = 400;

async function using<T>(
  uid: string,
  mode: IDBTransactionMode,
  ask: (table: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  if (typeof indexedDB === 'undefined') return;
  const work = new Promise<T | undefined>((resolve) => {
    const opening = indexedDB.open(tableName + uid, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(store);
    opening.onerror = () => resolve(undefined);
    opening.onsuccess = () => {
      const db = opening.result;
      db.onversionchange = () => db.close();
      const tx = db.transaction(store, mode);
      const request = ask(tx.objectStore(store));
      const end = (value?: T) => {
        db.close();
        resolve(value);
      };
      tx.oncomplete = () => end(request.result);
      tx.onerror = tx.onabort = () => end();
    };
  });
  const late = new Promise<undefined>((resolve) => setTimeout(resolve, patience));
  return Promise.race([work.catch(() => undefined), late]);
}
export interface Memory {
  day: string;
  pages: Item<DayPage>[];
}
export async function remembered(uid: string, day: string) {
  const found = await using<Memory | undefined>(uid, 'readonly', (t) => t.get('today'));
  return found?.day === day ? found.pages : undefined;
}
export const remember = (uid: string, memory: Memory) =>
  using(uid, 'readwrite', (t) => t.put(memory, 'today'));
