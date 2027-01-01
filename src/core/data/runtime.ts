import { distant } from '@adapters/memory/latency';
import { InMemoryDataStore, LocalSandboxAuthAdapter } from '@adapters/memory/memoryDataStore';
import { localIndex } from '@core/index/localIndex';
import { fetchCode } from '@core/recovery';
import {
  extractPublicFirebaseConfig,
  type PublicFirebaseConfig,
  RuntimePublicConfigResponseSchema,
} from '@shared/schemas/runtimeConfig';
import { arrivalAt } from './arrival';
import { forgetBoot, noteNobody, readBoot } from './boot';
import { type Documents, lateWrites } from './documents';
import { LocalDocuments, type Report } from './local';
import { undelivered } from './outbox';
import { eraseShelf } from './shelf';
import type { AuthAdapter, AuthUser, DataRuntime, DataStore } from './types';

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
let opened: DataRuntime | null = null;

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
      const mod = await fetchCode(() => import('@adapters/firestore/firestoreRuntime'));
      return mod.createFirestoreRuntime(firebaseConfig, { returning: !!readBoot() });
    }
    return distant({
      auth: new LocalSandboxAuthAdapter({ persistSession: true }),
      store: new InMemoryDataStore({ persistToBrowserStorage: true }),
    });
  })();
  cachedRuntimePromise.then(
    (runtime) => {
      opened = runtime;
    },
    () => {
      cachedRuntimePromise = null;
    },
  );

  return cachedRuntimePromise;
}

/** Another try when the connection returns, or after a while that grows up to half a minute. */
function nextChance(attempt: number) {
  return new Promise<void>((resolve) => {
    const go = () => {
      clearTimeout(timer);
      removeEventListener('online', go);
      resolve();
    };
    const timer = setTimeout(go, Math.min(30_000, 1_000 * 2 ** attempt));
    addEventListener('online', go);
  });
}
/** The runtime, however long it takes. Whoever waits for it has something on screen already. */
async function eventualRuntime() {
  for (let attempt = 0; ; attempt++)
    try {
      return await getDataRuntime();
    } catch {
      await nextChance(attempt);
    }
}
/** The signed-in session of one person, once the account and the store have both answered. */
const sessions = new Map<string, Promise<DataRuntime>>();
function connected(uid: string) {
  let session = sessions.get(uid);
  if (!session) {
    session = eventualRuntime().then(async (runtime) => {
      await new Promise<void>((resolve) => {
        let stop: (() => void) | undefined;
        let done = false;
        stop = runtime.auth.subscribe((user) => {
          if (user?.uid !== uid) return;
          done = true;
          stop?.();
          resolve();
        });
        if (done) stop();
      });
      for (let attempt = 0; ; attempt++)
        try {
          await runtime.ready?.();
          return runtime;
        } catch {
          await nextChance(attempt);
        }
    });
    sessions.set(uid, session);
  }
  return session;
}

/** A store that can be handed to screens before it exists. Every call waits its turn. */
const stores = new Map<string, DataStore>();
export function storeFor(uid: string): DataStore {
  const known = stores.get(uid);
  if (known) return known;
  const store = new Proxy({} as DataStore, {
    get(_, name) {
      if (name === 'then') return undefined;
      // Backups and restores read and write the server directly, past the copy on this device.
      if (name === 'documents') return documentsOf(uid);
      if (name === 'backendName')
        return opened?.auth.mode === 'local-sandbox' ? 'memory' : 'firestore';
      return async (...args: unknown[]) => {
        const { store } = await connected(uid);
        const method = Reflect.get(store, name) as (...args: unknown[]) => unknown;
        return method.apply(store, args);
      };
    },
  });
  stores.set(uid, store);
  return store;
}
function documentsOf(uid: string): Documents {
  const ready = async () => (await connected(uid)).store.documents;
  return {
    read: async (path) => (await ready()).read(path),
    page: async (path, filter, after, size, age, order) =>
      (await ready()).page(path, filter, after, size, age, order),
    trash: async (path, size) => (await ready()).trash(path, size),
    write: async (changes, later) => (await ready()).write(changes, later),
    remove: async (paths) => (await ready()).remove?.(paths),
    watch(path, filter, receive, size, after, order) {
      let live = true;
      let stop: (() => void) | undefined;
      void ready().then((documents) => {
        if (live) stop = documents.watch(path, filter, receive, size, after, order);
      });
      return () => {
        live = false;
        stop?.();
      };
    },
  };
}

/** Filled in by the workspace, which owns the status line and the notices. */
export const announce: Report = { status() {}, refused() {} };
const locals = new Map<string, LocalDocuments>();
export function recordsOf(uid: string) {
  let local = locals.get(uid);
  if (!local) {
    local = new LocalDocuments(
      uid,
      connected(uid).then((runtime) => runtime.store.documents),
      {
        status: (status) => announce.status(status),
        refused: (error, changes) => announce.refused(error, changes),
        clashed: (mine, theirs) => announce.clashed?.(mine, theirs),
      },
    );
    locals.set(uid, local);
    const here = local;
    lateWrites.failed = (error) => {
      here.doubt();
      announce.refused(error, []);
    };
  }
  return local;
}
/** A sign-out that still has something to erase. Nothing may reload the page before it is done. */
let closing: Promise<unknown> | undefined;
/** Ends a session on this device. Drafts and unsent changes stay until they are delivered. */
async function leave(uid: string) {
  forgetBoot();
  sessions.delete(uid);
  stores.delete(uid);
  const local = locals.get(uid);
  locals.delete(uid);
  await Promise.all([local?.close(true) ?? eraseShelf(uid), localIndex.clear(uid)]);
}

/**
 * Says who is here: null for nobody. Someone who was here before is assumed to still be, and this
 * confirms or corrects it once Firebase has loaded.
 */
export function followAccount(
  /** Undefined while the last session is being closed. */
  listener: (user: AuthUser | null | undefined) => void,
  failed: (error: unknown) => void,
) {
  let live = true;
  let stop: (() => void) | undefined;
  let last = readBoot()?.user.uid;
  getDataRuntime().catch((error) => {
    if (live) failed(error);
  });
  void eventualRuntime().then((runtime) => {
    if (!live) return;
    stop = runtime.auth.subscribe((user) => {
      noteNobody(!user);
      const gone = last && last !== user?.uid ? last : undefined;
      last = user?.uid;
      const left = gone && leave(gone);
      if (left && !user && runtime.auth.mode === 'firebase') {
        // The Google window has to be ready before someone taps, or a phone blocks it. Firebase only
        // prepares it while it starts, so a signed-out person gets a page that started signed out.
        // Nothing of the last session stays in memory either.
        listener(undefined);
        void Promise.allSettled([left, closing]).then(() => {
          const to = arrivalAt(location);
          if (to) location.replace(to);
          // An invitation opened after the session ran out is still in the address.
          else location.reload();
        });
        return;
      }
      listener(user);
    });
  });
  return () => {
    live = false;
    stop?.();
  };
}
/** The account itself, usable before Firebase has loaded. */
export const account: AuthAdapter = {
  get mode() {
    return opened?.auth.mode ?? 'firebase';
  },
  getCurrentUser: () => opened?.auth.getCurrentUser() ?? null,
  subscribe: (listener) =>
    followAccount(
      (user) => listener(user ?? null),
      () => {},
    ),
  signInWithGoogle: async () => (await getDataRuntime()).auth.signInWithGoogle(),
  async signOut() {
    const { auth } = await getDataRuntime();
    const uid = auth.getCurrentUser()?.uid ?? '';
    // Signing out erases this device, so whatever is still on its way goes first.
    for (let waited = 0; undelivered(uid); waited += 200) {
      if (waited >= 8_000)
        throw new Error(
          'Some changes have not been saved yet. Reconnect for a moment, then sign out.',
        );
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    closing = (async () => {
      const erase = Promise.all([import('@core/writing/versions'), import('@core/river/gather')]);
      await auth.signOut();
      const [{ forgetVersions }, { forgetDays }] = await erase;
      forgetDays();
      await forgetVersions(uid);
    })();
    await closing;
  },
};
