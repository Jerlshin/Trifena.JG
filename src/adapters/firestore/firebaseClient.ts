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
let cachedAccount: { app: FirebaseApp; auth: Auth; config: PublicFirebaseConfig } | null = null;
let authEmulatorConnected = false;

export function configureFirebaseWebConfig(config: PublicFirebaseConfig, known = false): void {
  activeConfig = config;
  returning = known;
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
/** The account alone. The database is four times as large, and the welcome page never asks it. */
export function getFirebaseAccount() {
  if (cachedAccount) return cachedAccount;

  const config = activeConfig ?? readBuildTimeFirebaseConfig();
  if (!config) {
    throw new Error('Firebase web configuration is missing or uses placeholder values.');
  }

  const app = getApps()[0] ?? initializeApp(config);
  const auth = createOrGetAuth(app);
  if (config.useEmulators && !authEmulatorConnected) {
    connectAuthEmulator(auth, config.authEmulatorHost || 'http://127.0.0.1:9099', {
      disableWarnings: true,
    });
    authEmulatorConnected = true;
  }

  cachedAccount = { app, auth, config };
  return cachedAccount;
}

export function getErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String(error.code);
  }
  return error instanceof Error ? error.message : 'unknown';
}
