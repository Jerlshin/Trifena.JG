import {
  extractPublicFirebaseConfig,
  type PublicFirebaseConfig,
} from '@shared/schemas/runtimeConfig';
import { type FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { type Auth, connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  type Firestore,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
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
let cachedServices: { app: FirebaseApp; auth: Auth; db: Firestore } | null = null;
let authEmulatorConnected = false;

export function configureFirebaseWebConfig(config: PublicFirebaseConfig): void {
  activeConfig = config;
}

export function resetFirebaseServicesCache(): void {
  cachedServices = null;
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
  const auth = getAuth(app);
  const db = createOrGetFirestore(app);

  if (config.useEmulators) {
    const authEmulatorHost = config.authEmulatorHost || 'http://127.0.0.1:9099';
    const fsEmulatorHost = config.firestoreEmulatorHost || '127.0.0.1:8080';
    const [host, portStr] = fsEmulatorHost.split(':');
    if (!authEmulatorConnected) {
      connectAuthEmulator(auth, authEmulatorHost, { disableWarnings: true });
      authEmulatorConnected = true;
    }
    try {
      connectFirestoreEmulator(db, host || '127.0.0.1', Number(portStr) || 8080);
    } catch {
      // Ignore if emulator was already bound to this Firestore instance
    }
  }

  cachedServices = { app, auth, db };
  return cachedServices;
}
