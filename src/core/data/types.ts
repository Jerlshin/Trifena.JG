import type {
  ModuleConfig,
  PluginRecord,
  UserPreferences,
  UserProfile,
} from '@shared/schemas/base';
import type { Documents } from './documents';

/**
 * Abstract persistence & auth contracts.
 *
 * INVARIANT (AGENTS.md §2.2):
 * UI components, hooks, and plugins talk EXCLUSIVELY to these typed interfaces.
 * Only `src/adapters/firestore/` may import `firebase/firestore` or `firebase/auth`.
 */

export interface AuthUser {
  uid: string;
  displayName: string;
  email: string | null;
  photoUrl: string | null;
  provider: 'google' | 'local-sandbox';
}

/** Why the Google window did not end in a signed-in account. */
export type SignInStop = 'closed' | 'blocked' | 'offline' | 'failed';
export class SignInStopped extends Error {
  constructor(readonly why: SignInStop) {
    super(`sign-in ${why}`);
  }
}

export interface AuthAdapter {
  readonly mode: 'firebase' | 'local-sandbox';
  getCurrentUser(): AuthUser | null;
  subscribe(listener: (user: AuthUser | null) => void): () => void;
  /** Phase 1 v1 sign-in: Google Sign-In only (interface remains extensible for future providers). */
  signInWithGoogle(): Promise<AuthUser>;
  /** Signs out and clears local persisted IndexedDB / cache state (AGENTS.md §3). */
  signOut(): Promise<void>;
}

export interface WorkspaceData {
  profile: UserProfile;
  preferences: UserPreferences;
  moduleConfigs: ModuleConfig[];
}
/** Only what someone changed. Fields nobody touched are never sent. */
export interface WorkspacePatch {
  at: string;
  profile?: Partial<UserProfile>;
  preferences?: Partial<UserPreferences>;
  /** By module. A module without a stored config sends a whole one. */
  configs?: Record<string, Partial<ModuleConfig>>;
}
export interface StoredWorkspace {
  profile: UserProfile | null;
  preferences: UserPreferences | null;
  moduleConfigs: ModuleConfig[];
  /** False when the answer came from this device, so a gap in it proves nothing. */
  confirmed: boolean;
}

export interface QueryPageOptions {
  limit: number;
  includeDeleted?: boolean;
}

export interface DataStore {
  readonly documents: Documents;
  readonly backendName: 'firestore' | 'memory';

  /** Everything the first screen needs, asked for together. */
  loadWorkspace(uid: string): Promise<StoredWorkspace>;

  // User profile & preferences
  getUserProfile(uid: string): Promise<UserProfile | null>;
  saveUserProfile(profile: UserProfile): Promise<void>;

  getUserPreferences(uid: string): Promise<UserPreferences | null>;
  saveUserPreferences(prefs: UserPreferences): Promise<void>;

  // Per-plugin configs (soft-state enabled/disabled, navOrder, settings)
  listModuleConfigs(uid: string): Promise<ModuleConfig[]>;
  saveModuleConfig(uid: string, config: ModuleConfig): Promise<void>;
  saveModuleConfigsBatch(uid: string, configs: ModuleConfig[]): Promise<void>;
  /**
   * Changes only the named fields, all in one commit. Resolves once accepted, or once queued on this
   * device. An older copy of the rest can therefore never replace something newer.
   */
  patchWorkspace(uid: string, patch: WorkspacePatch): Promise<void>;

  // Scoped plugin records (supports Phase 1 starter / backup round-trip & Phase 2+ plugins)
  listPluginRecords(
    uid: string,
    pluginId: string,
    options: QueryPageOptions,
  ): Promise<PluginRecord[]>;
  savePluginRecord(uid: string, record: PluginRecord): Promise<void>;
  softDeletePluginRecord(uid: string, pluginId: string, recordId: string): Promise<void>;

  /** Used strictly by verified restore / test wipe flows */
  clearUserLocalSandbox?(uid: string): Promise<void>;
}

export interface DataRuntime {
  auth: AuthAdapter;
  /** Available once `ready` has resolved. */
  readonly store: DataStore;
  /**
   * Resolves when the store can be used: its code is here, and local storage has answered or a
   * fallback is in place. Rejects when the code did not arrive, and can be asked again.
   */
  ready?(): Promise<void>;
  /** Fetches the code of the store for someone who is about to sign in. */
  warm?(): Promise<void>;
}
