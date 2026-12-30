import {
  extractPublicFirebaseConfig,
  type PublicFirebaseConfig,
} from '@shared/schemas/runtimeConfig';
import { type FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  type Auth,
  browserLocalPersistence,
  connectAuthEmulator,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth';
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

export function readBuildTimeFirebaseConfig(): PublicFirebaseConfig | null {
  return extractPublicFirebaseConfig({
    VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
    VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
    VITE_USE_FIREBASE_EMULATORS: import.meta.env.VITE_USE_FIREBASE_EMULATORS,
    VITE_AUTH_EMULATOR_HOST: import.meta.env.VITE_AUTH_EMULATOR_HOST,
    VITE_FIRESTORE_EMULATOR_HOST: import.meta.env.VITE_FIRESTORE_EMULATOR_HOST,
  });
}

let activeConfig: PublicFirebaseConfig | null = null;
let returning = false;
let durable = true;
let cachedServices: { app: FirebaseApp; auth: Auth; db: Firestore } | null = null;
let authEmulatorConnected = false;

export function configureFirebaseWebConfig(config: PublicFirebaseConfig, known = false): void {
  activeConfig = config;
  returning = known;
}
/** Whether an accepted change survives closing the page. */
export function keepsQueue() {
  return durable;
}

export function resetFirebaseServicesCache(): void {
  cachedServices = null;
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
/**
 * `getAuth` also prepares the sign-in window, which loads a Google frame before it says who is here.
 * Someone already signed in needs neither. The window is passed in when they sign in again.
 */
function createOrGetAuth(app: FirebaseApp): Auth {
  if (!returning) return getAuth(app);
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    });
  } catch {
    return getAuth(app);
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
  const services = getFirebaseServices();
  if (!durable) return;
  const probe = getDocFromCache(doc(services.db, 'users/probe')).then(
    () => true,
    () => true,
  );
  const silent = new Promise<false>((resolve) => setTimeout(resolve, patience, false));
  if (await Promise.race([probe, silent])) return;
  durable = false;
  // The hanging instance may never finish closing, so nothing waits for it.
  void terminate(services.db).catch(() => {});
  const db = initializeFirestore(services.app, { localCache: memoryLocalCache() });
  if (activeConfig) useFirestoreEmulator(db, activeConfig);
  cachedServices = { ...services, db };
}

export function getFirebaseServices(overrideConfig?: PublicFirebaseConfig): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
} {
  if (overrideConfig) {
    activeConfig = overrideConfig;
  }
  if (cachedServices) return cachedServices;

  const config = activeConfig ?? readBuildTimeFirebaseConfig();
  if (!config) {
    throw new Error('Firebase web configuration is missing or uses placeholder values.');
  }

  const existing = getApps()[0];
  const app = existing ?? initializeApp(config);
  const auth = createOrGetAuth(app);
  const db = createOrGetFirestore(app);

  if (config.useEmulators) {
    const authEmulatorHost = config.authEmulatorHost || 'http://127.0.0.1:9099';
    if (!authEmulatorConnected) {
      connectAuthEmulator(auth, authEmulatorHost, { disableWarnings: true });
      authEmulatorConnected = true;
    }
    useFirestoreEmulator(db, config);
  }

  cachedServices = { app, auth, db };
  return cachedServices;
}
