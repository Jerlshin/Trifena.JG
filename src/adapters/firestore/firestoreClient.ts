import type { PublicFirebaseConfig } from '@shared/schemas/runtimeConfig';
import type { FirebaseApp } from 'firebase/app';
import {
  connectFirestoreEmulator,
  doc,
  type Firestore,
  getDocFromCache,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
} from 'firebase/firestore';
import { getFirebaseAccount } from './firebaseClient';

let durable = true;
let database: Firestore | null = null;
/** Whether an accepted change survives closing the page. */
export function keepsQueue() {
  return durable;
}

/** After signing out. The next database starts from nothing. */
export function resetDatabase(): void {
  database = null;
  durable = true;
}

function createOrGetFirestore(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Fallback if Firestore was already initialized on this FirebaseApp instance
    return getFirestore(app);
  }
}
function useFirestoreEmulator(db: Firestore, config: PublicFirebaseConfig) {
  if (!config.useEmulators) return;
  const [host, port] = (config.firestoreEmulatorHost || '127.0.0.1:8080').split(':');
  try {
    connectFirestoreEmulator(db, host || '127.0.0.1', Number(port) || 8080);
  } catch {
    // Ignore if emulator was already bound to this Firestore instance
  }
}
/**
 * Local storage can hang without an error: another tab mid-upgrade, a full disk, a browser bug. One
 * read from the cache tells. If it stays silent Firestore starts again in memory, and the outbox
 * keeps every change until the server has it. A single-tab cache would open the same storage, so it
 * could not help here.
 */
export async function ensureFirestoreAnswers(patience = 3000): Promise<void> {
  const db = getDatabase();
  if (!durable) return;
  const probe = getDocFromCache(doc(db, 'users/probe')).then(
    () => true,
    () => true,
  );
  const silent = new Promise<false>((resolve) => setTimeout(resolve, patience, false));
  if (await Promise.race([probe, silent])) return;
  durable = false;
  // The hanging instance may never finish closing, so nothing waits for it.
  void terminate(db).catch(() => {});
  const { app, config } = getFirebaseAccount();
  database = initializeFirestore(app, { localCache: memoryLocalCache() });
  useFirestoreEmulator(database, config);
}

export function getDatabase(): Firestore {
  if (database) return database;
  const { app, config } = getFirebaseAccount();
  database = createOrGetFirestore(app);
  useFirestoreEmulator(database, config);
  return database;
}
