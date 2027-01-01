import { awaitReturn } from '@core/data/arrival';
import {
  type AuthAdapter,
  type AuthUser,
  type DataRuntime,
  type DataStore,
  type SignInStop,
  SignInStopped,
} from '@core/data/types';
import { fetchCode } from '@core/recovery';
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
import { configureFirebaseWebConfig, getErrorCode, getFirebaseAccount } from './firebaseClient';

/** The larger half of Firebase. Someone who only looks at the welcome page does not wait for it. */
const records = () => fetchCode(() => import('./firestoreDataStore'));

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
    const { auth } = getFirebaseAccount();
    return auth.currentUser ? mapFirebaseUser(auth.currentUser) : null;
  }

  subscribe(listener: (user: AuthUser | null) => void): () => void {
    const { auth } = getFirebaseAccount();
    return onAuthStateChanged(auth, (fbUser) => {
      listener(fbUser ? mapFirebaseUser(fbUser) : null);
    });
  }

  async signInWithGoogle(): Promise<AuthUser> {
    const { auth } = getFirebaseAccount();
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
    const { auth } = getFirebaseAccount();
    const { closeDatabase } = await records();
    await closeDatabase(auth.currentUser?.uid, () => firebaseSignOut(auth));
  }
}

export function createFirestoreRuntime(
  config?: PublicFirebaseConfig,
  { returning = false } = {},
): DataRuntime {
  if (config) configureFirebaseWebConfig(config, returning);
  let store: DataStore | undefined;
  const warm = () => records().then(() => {});
  // Somebody who was here before needs it right after the first screen.
  if (returning) void warm().catch(() => {});
  return {
    auth: new FirebaseGoogleAuthAdapter(),
    get store() {
      if (!store) throw new Error('The records are not ready yet.');
      return store;
    },
    warm,
    async ready() {
      const code = await records();
      store ??= new code.FirestoreDataStore();
      // Storage that fails has a fallback of its own. Only missing code keeps the records away.
      await code.ensureFirestoreAnswers().catch(() => {});
    },
  };
}
