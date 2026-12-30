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
 * Checks whether Local Sandbox mode has been explicitly forced (used by Playwright E2E
 * runs and local sandbox testing when `.env.local` with live Firebase credentials exists).
 */
export function isLocalSandboxForced(): boolean {
  if (import.meta.env.VITE_FORCE_LOCAL_SANDBOX === 'true') {
    return true;
  }

  if (
    typeof globalThis !== 'undefined' &&
    (globalThis as { __TRIFENA_FORCE_LOCAL_SANDBOX__?: boolean })
      .__TRIFENA_FORCE_LOCAL_SANDBOX__ === true
  ) {
    return true;
  }

  if (typeof document !== 'undefined') {
    const meta = document.querySelector('meta[name="trifena-force-local-sandbox"]');
    if (meta?.getAttribute('content') === 'true') {
      return true;
    }
  }

  return false;
}

/**
 * Fetches runtime public Firebase web config from Hono (`GET /api/config`),
 * allowing Cloud Run / Node server env var injection without rebuilding the Vite bundle.
 * Guards `content-type` so static hosts with SPA HTML rewrites (e.g. Firebase Hosting)
 * never throw when returning `index.html`.
 */
export async function fetchServerRuntimeFirebaseConfig(): Promise<PublicFirebaseConfig | null> {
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
    const contentType = res.headers.get('content-type')?.toLowerCase() ?? '';
    if (!contentType.includes('application/json')) return null;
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

export interface ResolveFirebaseConfigOptions {
  buildConfig?: PublicFirebaseConfig | null;
  forceLocalSandbox?: boolean;
}

/**
 * Resolves public Firebase configuration:
 * 1. Explicit Local Sandbox override (Playwright E2E / local sandbox flag) -> `null`,
 * 2. Build-time `VITE_FIREBASE_*` (primary path for Firebase Hosting — avoids `/api/config` round-trip),
 * 3. Runtime server config (`GET /api/config` for portable Hono / Cloud Run deployments).
 */
export async function resolvePublicFirebaseConfig(
  options?: ResolveFirebaseConfigOptions,
): Promise<PublicFirebaseConfig | null> {
  if (options?.forceLocalSandbox ?? isLocalSandboxForced()) {
    return null;
  }

  const fromBuild =
    options && 'buildConfig' in options
      ? (options.buildConfig ?? null)
      : readViteBuildFirebaseConfig();
  if (fromBuild) {
    return fromBuild;
  }

  return fetchServerRuntimeFirebaseConfig();
}

let cachedRuntimePromise: Promise<DataRuntime> | null = null;

/**
 * Lazily initializes the active persistence/auth runtime:
 * 1. Explicit Local Sandbox override -> `InMemoryDataStore` + `LocalSandboxAuthAdapter`,
 * 2. Build-time `VITE_FIREBASE_*` (Firebase Hosting static PWA),
 * 3. Runtime server config (`GET /api/config` from Hono / Cloud Run env vars),
 * 4. Local Sandbox fallback (`InMemoryDataStore` + `LocalSandboxAuthAdapter`).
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
