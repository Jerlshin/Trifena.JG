import { awaitReturn } from '@core/data/arrival';
import { tidy } from '@core/data/documents';
import {
  type AuthAdapter,
  type AuthUser,
  type DataRuntime,
  type DataStore,
  type QueryPageOptions,
  type SignInStop,
  SignInStopped,
  type StoredWorkspace,
  type WorkspacePatch,
} from '@core/data/types';
import type {
  ModuleConfig,
  PluginRecord,
  UserPreferences,
  UserProfile,
} from '@shared/schemas/base';
import type { PublicFirebaseConfig } from '@shared/schemas/runtimeConfig';
import {
  browserPopupRedirectResolver,
  type User as FirebaseUser,
  signOut as firebaseSignOut,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence,
  collection,
  doc,
  documentId,
  type Firestore,
  getDoc,
  getDocs,
  getDocsFromCache,
  increment,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  terminate,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore';
import { FirestoreDocuments, settle } from './documents';
import {
  configureFirebaseWebConfig,
  ensureFirestoreAnswers,
  getFirebaseServices,
  keepsQueue,
  resetFirebaseServicesCache,
} from './firebaseClient';

export interface PersistenceCleanupResult {
  terminated: boolean;
  cleared: boolean;
  reason?: string;
}

export interface PersistenceCleanupDeps<TDb> {
  terminateFn: (db: TDb) => Promise<void>;
  clearPersistenceFn: (db: TDb) => Promise<void>;
  onResetCache?: () => void;
  timeoutMs?: number;
}

function getErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String(error.code);
  }
  return error instanceof Error ? error.message : 'unknown';
}

function withBoundedTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label}-timeout`));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export class UndeliveredChanges extends Error {}
/**
 * Signing out erases the local database, and with it anything written offline that the server has
 * not received. Staying signed in is always better than losing it. Resolves at once when there is
 * nothing to deliver, so signing out offline still works for everyone else.
 */
export async function deliverPendingWrites(pending: Promise<void>, timeoutMs = 8000) {
  try {
    await withBoundedTimeout(pending, timeoutMs, 'deliver');
  } catch {
    throw new UndeliveredChanges(
      'Some changes made offline have not been saved yet. Reconnect for a moment, then sign out.',
    );
  }
}

/**
 * Terminates Firestore BEFORE clearing IndexedDB persistence, catching `failed-precondition`
 * (e.g. multiple open tabs), `unimplemented`, or bounded timeouts cleanly so sign-out NEVER
 * throws or hangs.
 */
export async function cleanupFirestorePersistence<TDb>(
  db: TDb,
  deps: PersistenceCleanupDeps<TDb>,
): Promise<PersistenceCleanupResult> {
  const timeoutMs = deps.timeoutMs ?? 3000;
  let terminated = false;

  try {
    await withBoundedTimeout(deps.terminateFn(db), timeoutMs, 'terminate');
    terminated = true;
  } catch (error) {
    deps.onResetCache?.();
    return { terminated: false, cleared: false, reason: getErrorCode(error) };
  }

  try {
    await withBoundedTimeout(deps.clearPersistenceFn(db), timeoutMs, 'clear-persistence');
    deps.onResetCache?.();
    return { terminated: true, cleared: true };
  } catch (error) {
    const code = getErrorCode(error);
    deps.onResetCache?.();
    // `failed-precondition` occurs when another tab holds IndexedDB open; never throw/hang sign-out.
    return { terminated, cleared: false, reason: code };
  }
}

function mapFirebaseUser(user: FirebaseUser): AuthUser {
  return {
    uid: user.uid,
    displayName: user.displayName || user.email?.split('@')[0] || 'Trifena User',
    email: user.email,
    photoUrl: user.photoURL,
    provider: 'google',
  };
}

const stops: Record<string, SignInStop> = {
  'auth/popup-closed-by-user': 'closed',
  'auth/cancelled-popup-request': 'closed',
  'auth/user-cancelled': 'closed',
  'auth/popup-blocked': 'blocked',
  'auth/operation-not-supported-in-this-environment': 'blocked',
  'auth/web-storage-unsupported': 'blocked',
  'auth/network-request-failed': 'offline',
};
export const signInStop = (error: unknown): SignInStop => stops[getErrorCode(error)] ?? 'failed';

class FirebaseGoogleAuthAdapter implements AuthAdapter {
  readonly mode = 'firebase' as const;

  getCurrentUser(): AuthUser | null {
    const { auth } = getFirebaseServices();
    return auth.currentUser ? mapFirebaseUser(auth.currentUser) : null;
  }

  subscribe(listener: (user: AuthUser | null) => void): () => void {
    const { auth } = getFirebaseServices();
    return onAuthStateChanged(auth, (fbUser) => {
      listener(fbUser ? mapFirebaseUser(fbUser) : null);
    });
  }

  async signInWithGoogle(): Promise<AuthUser> {
    const { auth } = getFirebaseServices();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      return mapFirebaseUser(result.user);
    } catch (error: unknown) {
      const why = signInStop(error);
      // Browsers keep the storage of two sites apart, so a full-page trip only brings the account
      // back when the sign-in page lives on this very address. Anywhere else it would end on the
      // signed-out page again. There a second tap works, because the window is ready by then.
      if (why === 'blocked' && auth.config.authDomain === location.host) {
        awaitReturn();
        await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
      }
      throw new SignInStopped(why);
    }
  }

  async signOut(): Promise<void> {
    const { auth, db } = getFirebaseServices();
    await deliverPendingWrites(waitForPendingWrites(db));
    if (auth.currentUser) localStorage.removeItem(configsSlot(auth.currentUser.uid));
    await firebaseSignOut(auth);
    // AGENTS.md §3: Terminate Firestore client before clearing IndexedDB persistence;
    // gracefully handle failed-precondition (e.g. multiple open tabs) without throwing/hanging.
    const { cleared } = await cleanupFirestorePersistence<Firestore>(db, {
      terminateFn: terminate,
      clearPersistenceFn: clearIndexedDbPersistence,
      onResetCache: resetFirebaseServicesCache,
      timeoutMs: 3000,
    });
    // Tabs coordinate through these notes. They hold no records, but nobody is left to read them.
    if (cleared)
      for (const key of Object.keys(localStorage))
        if (key.startsWith('firestore_')) localStorage.removeItem(key);
  }
}

const configsSlot = (uid: string) => `trifena.configs.${uid}`;
/** When this device last read all module settings and how many there were, if that was today. */
function configsToday(uid: string) {
  try {
    const [at, count] = (localStorage.getItem(configsSlot(uid)) ?? '').split(' ').map(Number);
    const age = Date.now() - (at || 0);
    return at && count && age >= 0 && age < 20 * 3_600_000 ? { at, count } : undefined;
  } catch {
    return;
  }
}
function rememberConfigs(uid: string, count: number) {
  try {
    localStorage.setItem(configsSlot(uid), `${Date.now()} ${count}`);
  } catch {
    // Without storage every start reads all of them, as before.
  }
}

class FirestoreDataStore implements DataStore {
  readonly documents = new FirestoreDocuments(() => getFirebaseServices().db, keepsQueue);
  readonly backendName = 'firestore' as const;

  private async configs(uid: string) {
    const { db } = getFirebaseServices();
    const all = collection(db, 'users', uid, 'moduleConfigs');
    const news = await this.newConfigs(uid).catch(() => undefined);
    if (news) return news;
    const rows: ModuleConfig[] = [];
    let confirmed = true;
    let after: string | undefined;
    for (;;) {
      const snap = await getDocs(
        query(all, orderBy(documentId()), ...(after ? [startAfter(after)] : []), limit(50)),
      );
      rows.push(...snap.docs.map((d) => d.data() as ModuleConfig));
      confirmed &&= !snap.metadata.fromCache;
      if (snap.size < 50) break;
      after = snap.docs.at(-1)?.id;
    }
    if (confirmed) rememberConfigs(uid, rows.length);
    return { rows: rows.sort((a, b) => a.navOrder - b.navOrder), confirmed };
  }
  /**
   * The settings of every module are read on each start, and hardly ever change. A device that has
   * read all of them today asks only for what was changed since the day before, which leaves room for
   * a device that was offline or has a wrong clock. Undefined when only the whole list will do.
   */
  private async newConfigs(uid: string) {
    const last = configsToday(uid);
    if (!last) return;
    const all = collection(getFirebaseServices().db, 'users', uid, 'moduleConfigs');
    // Fifty is as many as the rules hand out at once. Nobody has more modules than that by far.
    const kept = await getDocsFromCache(query(all, limit(50)));
    // The browser may have thrown some away.
    if (kept.size < last.count || kept.size >= 50) return;
    const known = new Map(kept.docs.map((d) => [d.id, d.data() as ModuleConfig]));
    const since = new Date(last.at - 86_400_000).toISOString();
    const snap = await getDocs(query(all, where('updatedAt', '>', since), limit(50)));
    for (const d of snap.docs) known.set(d.id, d.data() as ModuleConfig);
    return {
      rows: [...known.values()].sort((a, b) => a.navOrder - b.navOrder),
      confirmed: !snap.metadata.fromCache,
    };
  }

  async loadWorkspace(uid: string): Promise<StoredWorkspace> {
    const [profile, preferences, { rows, confirmed }] = await Promise.all([
      this.getUserProfile(uid),
      this.getUserPreferences(uid),
      this.configs(uid),
    ]);
    // Firestore throws for a document it cannot confirm, but returns an empty list for a collection.
    if (!confirmed && !rows.length) throw new Error('Your space could not be reached.');
    return { profile, preferences, moduleConfigs: rows, confirmed };
  }

  async patchWorkspace(uid: string, patch: WorkspacePatch): Promise<void> {
    const { db } = getFirebaseServices();
    const batch = writeBatch(db);
    const send = (path: string[], fields: object) => {
      const data = { ...tidy(fields), updatedAt: patch.at, revision: increment(1) };
      // Naming the fields replaces each one whole. A plain merge would keep settings someone removed.
      batch.set(doc(db, 'users', uid, ...path), data, { mergeFields: Object.keys(data) });
    };
    if (patch.profile) send([], patch.profile);
    if (patch.preferences) send(['meta', 'preferences'], patch.preferences);
    for (const [id, fields] of Object.entries(patch.configs ?? {}))
      send(['moduleConfigs', id], fields);
    await settle(batch.commit());
  }

  async getUserProfile(uid: string): Promise<UserProfile | null> {
    const { db } = getFirebaseServices();
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) return snap.data() as UserProfile;
    // Only the server knows that somebody is new. An old note on this device would send a person
    // who has lived here for years through the introduction again.
    if (snap.metadata.fromCache) throw new Error('Your space could not be reached.');
    return null;
  }

  async saveUserProfile(profile: UserProfile): Promise<void> {
    const { db } = getFirebaseServices();
    await settle(setDoc(doc(db, 'users', profile.uid), tidy(profile), { merge: true }));
  }

  async getUserPreferences(uid: string): Promise<UserPreferences | null> {
    const { db } = getFirebaseServices();
    const snap = await getDoc(doc(db, 'users', uid, 'meta', 'preferences'));
    if (!snap.exists()) return null;
    return snap.data() as UserPreferences;
  }

  async saveUserPreferences(prefs: UserPreferences): Promise<void> {
    const { db } = getFirebaseServices();
    await settle(
      setDoc(doc(db, 'users', prefs.uid, 'meta', 'preferences'), tidy(prefs), { merge: true }),
    );
  }

  async listModuleConfigs(uid: string): Promise<ModuleConfig[]> {
    return (await this.configs(uid)).rows;
  }
  async saveModuleConfig(uid: string, config: ModuleConfig): Promise<void> {
    const { db } = getFirebaseServices();
    await settle(
      setDoc(doc(db, 'users', uid, 'moduleConfigs', config.pluginId), tidy(config), {
        merge: true,
      }),
    );
  }

  async saveModuleConfigsBatch(uid: string, configs: ModuleConfig[]): Promise<void> {
    const { db } = getFirebaseServices();
    const batch = writeBatch(db);
    for (const config of configs) {
      batch.set(doc(db, 'users', uid, 'moduleConfigs', config.pluginId), tidy(config), {
        merge: true,
      });
    }
    await settle(batch.commit());
  }

  async listPluginRecords(
    uid: string,
    pluginId: string,
    options: QueryPageOptions,
  ): Promise<PluginRecord[]> {
    const { db } = getFirebaseServices();
    const baseRef = collection(db, 'users', uid, 'entries');
    const rows: PluginRecord[] = [];
    let after: string | undefined;
    while (rows.length < options.limit) {
      const size = Math.min(50, options.limit - rows.length);
      const snap = await getDocs(
        query(
          baseRef,
          where('pluginId', '==', pluginId),
          ...(options.includeDeleted ? [] : [where('deletedAt', '==', null)]),
          orderBy(documentId()),
          ...(after ? [startAfter(after)] : []),
          limit(size),
        ),
      );
      rows.push(...snap.docs.map((d) => d.data() as PluginRecord));
      if (snap.size < size) break;
      after = snap.docs.at(-1)?.id;
    }
    return rows;
  }
  async savePluginRecord(uid: string, record: PluginRecord): Promise<void> {
    const { db } = getFirebaseServices();
    await setDoc(doc(db, 'users', uid, 'entries', record.id), record, { merge: true });
  }

  async softDeletePluginRecord(uid: string, _pluginId: string, recordId: string): Promise<void> {
    const { db } = getFirebaseServices();
    const now = new Date();
    const purgeAfter = new Date(now.getTime() + 30 * 86_400_000);
    await updateDoc(doc(db, 'users', uid, 'entries', recordId), {
      deletedAt: now.toISOString(),
      deletedBy: uid,
      purgeAfter: purgeAfter.toISOString(),
      updatedAt: now.toISOString(),
    });
  }
}

export function createFirestoreRuntime(
  config?: PublicFirebaseConfig,
  { returning = false } = {},
): DataRuntime {
  if (config) {
    configureFirebaseWebConfig(config, returning);
  }
  return {
    auth: new FirebaseGoogleAuthAdapter(),
    store: new FirestoreDataStore(),
    ready: () => ensureFirestoreAnswers(),
  };
}
