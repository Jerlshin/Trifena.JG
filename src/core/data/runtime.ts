import { InMemoryDataStore, LocalSandboxAuthAdapter } from '@adapters/memory/memoryDataStore';
import {
  extractPublicFirebaseConfig,
  type PublicFirebaseConfig,
  RuntimePublicConfigResponseSchema,
} from '@shared/schemas/runtimeConfig';
import type { DataRuntime } from './types';

function readViteBuildFirebaseConfig(): PublicFirebaseConfig | null {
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

/**
 * Fetches runtime public Firebase web config from Hono (`GET /api/config`),
 * allowing Cloud Run env var injection without rebuilding the Vite bundle.
 * Gracefully returns null when offline or served statically without an API server.
 */
async function fetchServerRuntimeFirebaseConfig(): Promise<PublicFirebaseConfig | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch('/api/config', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const raw: unknown = await res.json();
    const parsed = RuntimePublicConfigResponseSchema.safeParse(raw);
    if (!parsed.success) return null;
    return parsed.data.firebase;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function resolvePublicFirebaseConfig(): Promise<PublicFirebaseConfig | null> {
  const fromServer = await fetchServerRuntimeFirebaseConfig();
  if (fromServer) return fromServer;
  return readViteBuildFirebaseConfig();
}

let cachedRuntimePromise: Promise<DataRuntime> | null = null;

/**
 * Lazily initializes the active persistence/auth runtime:
 * 1. Runtime server config (`GET /api/config` from Cloud Run env vars),
 * 2. Build-time `VITE_FIREBASE_*` fallback,
 * 3. Local Sandbox fallback (`InMemoryDataStore` + `LocalSandboxAuthAdapter`).
 */
export function getDataRuntime(): Promise<DataRuntime> {
  if (cachedRuntimePromise) return cachedRuntimePromise;

  cachedRuntimePromise = (async () => {
    const firebaseConfig = await resolvePublicFirebaseConfig();
    if (firebaseConfig) {
      const mod = await import('@adapters/firestore/firestoreDataStore');
      return mod.createFirestoreRuntime(firebaseConfig);
    }
    return {
      auth: new LocalSandboxAuthAdapter({ persistSession: true }),
      store: new InMemoryDataStore({ persistToBrowserStorage: true }),
    };
  })();

  return cachedRuntimePromise;
}

export function resetDataRuntimeForTests(runtime: DataRuntime | null): void {
  cachedRuntimePromise = runtime ? Promise.resolve(runtime) : null;
}
