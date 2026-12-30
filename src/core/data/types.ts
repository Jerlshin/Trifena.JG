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

export interface AuthAdapter {
  readonly mode: 'firebase' | 'local-sandbox';
  getCurrentUser(): AuthUser | null;
  subscribe(listener: (user: AuthUser | null) => void): () => void;
  /** Phase 1 v1 sign-in: Google Sign-In only (interface remains extensible for future providers). */
  signInWithGoogle(): Promise<AuthUser>;
  /** Signs out and clears local persisted IndexedDB / cache state (AGENTS.md §3). */
  signOut(): Promise<void>;
}

export interface QueryPageOptions {
  limit: number;
  includeDeleted?: boolean;
}

export interface DataStore {
  readonly documents: Documents;
  readonly backendName: 'firestore' | 'memory';

  // User profile & preferences
  getUserProfile(uid: string): Promise<UserProfile | null>;
  saveUserProfile(profile: UserProfile): Promise<void>;

  getUserPreferences(uid: string): Promise<UserPreferences | null>;
  saveUserPreferences(prefs: UserPreferences): Promise<void>;

  // Per-plugin configs (soft-state enabled/disabled, navOrder, settings)
  listModuleConfigs(uid: string): Promise<ModuleConfig[]>;
  saveModuleConfig(uid: string, config: ModuleConfig): Promise<void>;
  saveModuleConfigsBatch(uid: string, configs: ModuleConfig[]): Promise<void>;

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
  store: DataStore;
}
