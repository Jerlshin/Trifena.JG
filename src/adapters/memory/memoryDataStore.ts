import type {
  AuthAdapter,
  AuthUser,
  DataStore,
  QueryPageOptions,
  StoredWorkspace,
  WorkspacePatch,
} from '@core/data/types';
import type {
  ModuleConfig,
  PluginRecord,
  UserPreferences,
  UserProfile,
} from '@shared/schemas/base';
import { MemoryDocuments } from './documents';

interface MemoryBucket {
  profiles: Record<string, UserProfile>;
  preferences: Record<string, UserPreferences>;
  moduleConfigs: Record<string, Record<string, ModuleConfig>>;
  pluginRecords: Record<string, Record<string, Record<string, PluginRecord>>>;
}

const STORAGE_KEY_DATA = 'trifena.sandbox.datastore.v1';
const STORAGE_KEY_AUTH = 'trifena.sandbox.auth.v1';

function emptyBucket(): MemoryBucket {
  return {
    profiles: {},
    preferences: {},
    moduleConfigs: {},
    pluginRecords: {},
  };
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Deterministic in-memory DataStore (optionally mirrored to localStorage for
 * offline local sandbox evaluation when Firebase keys are not yet configured).
 */
export class InMemoryDataStore implements DataStore {
  readonly backendName = 'memory' as const;
  readonly documents: MemoryDocuments;
  private bucket: MemoryBucket;
  private readonly persistToBrowserStorage: boolean;

  constructor(options?: { persistToBrowserStorage?: boolean }) {
    this.persistToBrowserStorage = options?.persistToBrowserStorage ?? false;
    this.bucket = this.loadInitialBucket();
    this.documents = new MemoryDocuments(this.persistToBrowserStorage);
  }

  private loadInitialBucket(): MemoryBucket {
    if (!this.persistToBrowserStorage || typeof window === 'undefined') {
      return emptyBucket();
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_DATA);
      if (!raw) return emptyBucket();
      return JSON.parse(raw) as MemoryBucket;
    } catch {
      return emptyBucket();
    }
  }

  private flush(): void {
    if (!this.persistToBrowserStorage || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY_DATA, JSON.stringify(this.bucket));
    } catch {
      // Ignore storage quota errors in restricted private browsing tabs
    }
  }

  async loadWorkspace(uid: string): Promise<StoredWorkspace> {
    const [profile, preferences, moduleConfigs] = await Promise.all([
      this.getUserProfile(uid),
      this.getUserPreferences(uid),
      this.listModuleConfigs(uid),
    ]);
    return { profile, preferences, moduleConfigs, confirmed: true };
  }

  async patchWorkspace(uid: string, patch: WorkspacePatch): Promise<void> {
    const onto = <T extends { revision: number }>(old: T | undefined, fields: Partial<T>) =>
      deepClone({
        ...(old as T),
        ...fields,
        updatedAt: patch.at,
        revision: (old?.revision ?? 0) + 1,
      });
    if (patch.profile) this.bucket.profiles[uid] = onto(this.bucket.profiles[uid], patch.profile);
    if (patch.preferences)
      this.bucket.preferences[uid] = onto(this.bucket.preferences[uid], patch.preferences);
    const configs = this.bucket.moduleConfigs[uid] ?? {};
    for (const [id, fields] of Object.entries(patch.configs ?? {}))
      configs[id] = onto(configs[id], fields);
    this.bucket.moduleConfigs[uid] = configs;
    this.flush();
  }

  async getUserProfile(uid: string): Promise<UserProfile | null> {
    const profile = this.bucket.profiles[uid];
    return profile ? deepClone(profile) : null;
  }

  async saveUserProfile(profile: UserProfile): Promise<void> {
    this.bucket.profiles[profile.uid] = deepClone(profile);
    this.flush();
  }

  async getUserPreferences(uid: string): Promise<UserPreferences | null> {
    const prefs = this.bucket.preferences[uid];
    return prefs ? deepClone(prefs) : null;
  }

  async saveUserPreferences(prefs: UserPreferences): Promise<void> {
    this.bucket.preferences[prefs.uid] = deepClone(prefs);
    this.flush();
  }

  async listModuleConfigs(uid: string): Promise<ModuleConfig[]> {
    const map = this.bucket.moduleConfigs[uid] ?? {};
    return Object.values(map)
      .map((cfg) => deepClone(cfg))
      .sort((a, b) => a.navOrder - b.navOrder);
  }

  async saveModuleConfig(uid: string, config: ModuleConfig): Promise<void> {
    if (!this.bucket.moduleConfigs[uid]) {
      this.bucket.moduleConfigs[uid] = {};
    }
    const userMap = this.bucket.moduleConfigs[uid];
    if (userMap) {
      userMap[config.pluginId] = deepClone(config);
    }
    this.flush();
  }

  async saveModuleConfigsBatch(uid: string, configs: ModuleConfig[]): Promise<void> {
    for (const config of configs) {
      await this.saveModuleConfig(uid, config);
    }
  }

  async listPluginRecords(
    uid: string,
    pluginId: string,
    options: QueryPageOptions,
  ): Promise<PluginRecord[]> {
    const recordsMap = this.bucket.pluginRecords[uid]?.[pluginId] ?? {};
    const all = Object.values(recordsMap)
      .filter((r) => (options.includeDeleted ? true : r.deletedAt === null))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return all.slice(0, options.limit).map((r) => deepClone(r));
  }

  async savePluginRecord(uid: string, record: PluginRecord): Promise<void> {
    if (!this.bucket.pluginRecords[uid]) {
      this.bucket.pluginRecords[uid] = {};
    }
    const userPlugins = this.bucket.pluginRecords[uid];
    if (userPlugins && !userPlugins[record.pluginId]) {
      userPlugins[record.pluginId] = {};
    }
    const pluginMap = userPlugins?.[record.pluginId];
    if (pluginMap) {
      pluginMap[record.id] = deepClone(record);
    }
    this.flush();
  }

  async softDeletePluginRecord(uid: string, pluginId: string, recordId: string): Promise<void> {
    const existing = this.bucket.pluginRecords[uid]?.[pluginId]?.[recordId];
    if (!existing) return;
    const now = new Date();
    const purgeAfter = new Date(now.getTime() + 30 * 86_400_000);
    existing.deletedAt = now.toISOString();
    existing.deletedBy = uid;
    existing.purgeAfter = purgeAfter.toISOString();
    existing.updatedAt = now.toISOString();
    existing.revision += 1;
    this.flush();
  }

  async clearUserLocalSandbox(uid: string): Promise<void> {
    delete this.bucket.profiles[uid];
    delete this.bucket.preferences[uid];
    delete this.bucket.moduleConfigs[uid];
    delete this.bucket.pluginRecords[uid];
    this.flush();
  }
}

export class LocalSandboxAuthAdapter implements AuthAdapter {
  readonly mode = 'local-sandbox' as const;
  private currentUser: AuthUser | null;
  private readonly listeners = new Set<(user: AuthUser | null) => void>();
  private readonly persistSession: boolean;

  constructor(options?: { persistSession?: boolean; initialUser?: AuthUser | null }) {
    this.persistSession = options?.persistSession ?? true;
    this.currentUser = options?.initialUser ?? this.readStoredUser();
  }

  private readStoredUser(): AuthUser | null {
    if (!this.persistSession || typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_AUTH);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.currentUser);
    }
  }

  getCurrentUser(): AuthUser | null {
    return this.currentUser;
  }

  subscribe(listener: (user: AuthUser | null) => void): () => void {
    this.listeners.add(listener);
    listener(this.currentUser);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async signInWithGoogle(): Promise<AuthUser> {
    const user: AuthUser = {
      uid: 'local-sandbox-owner',
      displayName: 'Jerlshin',
      email: 'local.sandbox@trifena.app',
      photoUrl: null,
      provider: 'local-sandbox',
    };
    this.currentUser = user;
    if (this.persistSession && typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify(user));
    }
    this.notify();
    return user;
  }

  async signOut(): Promise<void> {
    this.currentUser = null;
    if (this.persistSession && typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEY_AUTH);
    }
    this.notify();
  }
}
