import { defaultPluginRegistry, syncCustomModules } from '@core/plugins/catalog';
import { useShellStore } from '@core/state/shellStore';
import { getUserTimezone } from '@shared/dates/localDate';
import { PRIMARY_DEFAULT_CURRENCIES } from '@shared/money/minorUnits';
import {
  CURRENT_SCHEMA_VERSION,
  type CustomModuleDefinition,
  type ModuleConfig,
  type UserPreferences,
  type UserProfile,
  type ViewportLayouts,
} from '@shared/schemas/base';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuthUser, DataStore } from './types';

export interface WorkspaceBootstrapData {
  profile: UserProfile;
  preferences: UserPreferences;
  moduleConfigs: ModuleConfig[];
}

function guessDefaultCurrency(): string {
  if (typeof navigator === 'undefined') return 'EUR';
  const lang = (navigator.language || '').toUpperCase();
  if (lang.includes('ID')) return 'IDR';
  if (lang.includes('IN')) return 'INR';
  if (lang.includes('US')) return 'USD';
  return PRIMARY_DEFAULT_CURRENCIES[0];
}

function normalizePreferences(uid: string, raw: UserPreferences): UserPreferences {
  return {
    ...raw,
    uid: raw.uid || uid,
    surfaceStyle: raw.surfaceStyle ?? 'linen',
    density: raw.density ?? 'balanced',
    fontScale: raw.fontScale ?? 100,
    serifHeadings: raw.serifHeadings ?? true,
    activeSceneId: raw.activeSceneId ?? 'default',
    scenes: raw.scenes ?? [],
    lifeAreas: raw.lifeAreas ?? [],
    automations: raw.automations ?? [],
    customModules: raw.customModules ?? [],
    autoPurgeExpiredTrash: raw.autoPurgeExpiredTrash ?? false,
  };
}

export async function loadOrBootstrapWorkspace(
  store: DataStore,
  user: AuthUser,
): Promise<WorkspaceBootstrapData> {
  const now = new Date().toISOString();
  let profile = await store.getUserProfile(user.uid);
  const loadedPrefs = await store.getUserPreferences(user.uid);
  let preferences = loadedPrefs ? normalizePreferences(user.uid, loadedPrefs) : null;
  let moduleConfigs = await store.listModuleConfigs(user.uid);

  if (!profile) {
    profile = {
      id: user.uid,
      uid: user.uid,
      displayName: user.displayName,
      email: user.email,
      photoUrl: user.photoUrl,
      timezone: getUserTimezone(),
      displayCurrency: guessDefaultCurrency(),
      onboardingCompleted: false,
      onboardingChecklistDismissed: false,
      starterPresetId: null,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      deletedAt: null,
      deletedBy: null,
      purgeAfter: null,
    };
    await store.saveUserProfile(profile);
  }

  if (!preferences) {
    preferences = {
      id: 'preferences',
      uid: user.uid,
      themeMode: 'light',
      accent: 'sage',
      surfaceStyle: 'linen',
      density: 'balanced',
      fontScale: 100,
      serifHeadings: true,
      weekStart: 'monday',
      backupReminderDays: 30,
      lastBackupExportedAt: null,
      mobilePinnedTabs: ['dashboard'],
      bentoLayouts: { desktop: [], tablet: [], mobile: [] },
      activeSceneId: 'default',
      scenes: [],
      lifeAreas: [],
      automations: [],
      customModules: [],
      autoPurgeExpiredTrash: false,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      deletedAt: null,
      deletedBy: null,
      purgeAfter: null,
    };
    await store.saveUserPreferences(preferences);
  }

  syncCustomModules(defaultPluginRegistry, preferences.customModules ?? []);
  const allManifests = defaultPluginRegistry.getAll();
  if (moduleConfigs.length === 0) {
    moduleConfigs = defaultPluginRegistry.buildModuleConfigsForPreset([], now);
    await store.saveModuleConfigsBatch(user.uid, moduleConfigs);
  } else {
    // Non-destructively append any newly introduced v2 modules as disabled (`enabled: false`).
    const knownIds = new Set(moduleConfigs.map((c) => c.pluginId));
    const missing = allManifests
      .filter((m) => !knownIds.has(m.id))
      .map((manifest, offset) => ({
        id: manifest.id,
        pluginId: manifest.id,
        enabled: false,
        navOrder: moduleConfigs.length + offset,
        settings: { ...manifest.defaultSettings },
        schemaVersion: CURRENT_SCHEMA_VERSION,
        createdAt: now,
        updatedAt: now,
        revision: 1,
        deletedAt: null,
        deletedBy: null,
        purgeAfter: null,
      }));
    if (missing.length > 0) {
      moduleConfigs = [...moduleConfigs, ...missing];
      await store.saveModuleConfigsBatch(user.uid, missing);
    }
  }

  return { profile, preferences, moduleConfigs };
}

export function workspaceQueryKey(uid: string) {
  return ['workspace', uid] as const;
}

export function useWorkspace(store: DataStore | null, user: AuthUser | null) {
  const queryClient = useQueryClient();
  const setSyncStatus = useShellStore((s) => s.setSyncStatus);
  const pushToast = useShellStore((s) => s.pushToast);

  const query = useQuery({
    queryKey: user ? workspaceQueryKey(user.uid) : ['workspace', 'anonymous'],
    enabled: Boolean(store && user),
    staleTime: 60_000,
    networkMode: 'offlineFirst',
    queryFn: async () => {
      if (!store || !user) throw new Error('Workspace unavailable');
      return loadOrBootstrapWorkspace(store, user);
    },
  });

  const invalidate = async () => {
    if (!user) return;
    await queryClient.invalidateQueries({ queryKey: workspaceQueryKey(user.uid) });
  };

  const withSync = async <T>(fn: () => Promise<T>): Promise<T> => {
    setSyncStatus('syncing');
    try {
      const result = await fn();
      setSyncStatus(navigator.onLine ? 'synced' : 'offline');
      return result;
    } catch (error) {
      setSyncStatus('error');
      throw error;
    }
  };

  const saveProfileMutation = useMutation({
    mutationFn: async (patch: Partial<UserProfile>) => {
      if (!store || !user || !query.data) return;
      const next: UserProfile = {
        ...query.data.profile,
        ...patch,
        updatedAt: new Date().toISOString(),
        revision: query.data.profile.revision + 1,
      };
      await withSync(() => store.saveUserProfile(next));
      return next;
    },
    onSuccess: (next) => {
      if (!user || !next) return;
      queryClient.setQueryData<WorkspaceBootstrapData>(workspaceQueryKey(user.uid), (prev) =>
        prev ? { ...prev, profile: next } : prev,
      );
    },
  });

  const savePreferencesMutation = useMutation({
    mutationFn: async (patch: Partial<UserPreferences>) => {
      if (!store || !user || !query.data) return;
      const next: UserPreferences = {
        ...query.data.preferences,
        ...patch,
        updatedAt: new Date().toISOString(),
        revision: query.data.preferences.revision + 1,
      };
      await withSync(() => store.saveUserPreferences(next));
      return next;
    },
    onSuccess: (next) => {
      if (!user || !next) return;
      queryClient.setQueryData<WorkspaceBootstrapData>(workspaceQueryKey(user.uid), (prev) =>
        prev ? { ...prev, preferences: next } : prev,
      );
    },
  });

  const togglePluginMutation = useMutation({
    mutationFn: async ({ pluginId, enabled }: { pluginId: string; enabled: boolean }) => {
      if (!store || !user || !query.data) return null;
      const existing = query.data.moduleConfigs.find((c) => c.pluginId === pluginId);
      if (!existing) return null;
      const next: ModuleConfig = {
        ...existing,
        enabled,
        updatedAt: new Date().toISOString(),
        revision: existing.revision + 1,
      };
      const { preferences } = query.data;
      const bentoLayouts =
        enabled && defaultPluginRegistry.placeWidget(preferences.bentoLayouts, pluginId);
      const placed = bentoLayouts
        ? {
            ...preferences,
            bentoLayouts,
            updatedAt: next.updatedAt,
            revision: preferences.revision + 1,
          }
        : preferences;
      await withSync(async () => {
        await store.saveModuleConfig(user.uid, next);
        if (bentoLayouts) await store.saveUserPreferences(placed);
      });
      return { previous: existing, next, preferences: placed };
    },
    onSuccess: (res) => {
      if (!user || !res) return;
      queryClient.setQueryData<WorkspaceBootstrapData>(workspaceQueryKey(user.uid), (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          preferences: res.preferences,
          moduleConfigs: prev.moduleConfigs.map((c) =>
            c.pluginId === res.next.pluginId ? res.next : c,
          ),
        };
      });
      const manifest = defaultPluginRegistry.getById(res.next.pluginId);
      const name = manifest?.displayName ?? res.next.pluginId;
      pushToast({
        message: res.next.enabled ? `${name} is on` : `${name} is off. Your records are kept.`,
        tone: 'neutral',
        undoLabel: 'Undo',
        onUndo: () => {
          togglePluginMutation.mutate({
            pluginId: res.previous.pluginId,
            enabled: res.previous.enabled,
          });
        },
      });
    },
  });

  const reorderPluginsMutation = useMutation({
    mutationFn: async (orderedPluginIds: string[]) => {
      if (!store || !user || !query.data) return null;
      const now = new Date().toISOString();
      const map = new Map(query.data.moduleConfigs.map((c) => [c.pluginId, c]));
      const updated: ModuleConfig[] = orderedPluginIds
        .map((id, index) => {
          const item = map.get(id);
          if (!item) return null;
          return {
            ...item,
            navOrder: index,
            updatedAt: now,
            revision: item.revision + 1,
          };
        })
        .filter((x): x is ModuleConfig => x !== null);
      await withSync(() => store.saveModuleConfigsBatch(user.uid, updated));
      return updated;
    },
    onSuccess: (updated) => {
      if (!user || !updated) return;
      queryClient.setQueryData<WorkspaceBootstrapData>(workspaceQueryKey(user.uid), (prev) =>
        prev ? { ...prev, moduleConfigs: updated } : prev,
      );
    },
  });

  const completeOnboardingMutation = useMutation({
    mutationFn: async (payload: {
      displayName: string;
      displayCurrency: string;
      themeMode: UserPreferences['themeMode'];
      accent: UserPreferences['accent'];
      presetId: string;
      enabledPluginIds: string[];
    }) => {
      if (!store || !user || !query.data) return null;
      const now = new Date().toISOString();
      const nextProfile: UserProfile = {
        ...query.data.profile,
        displayName: payload.displayName.trim() || query.data.profile.displayName,
        displayCurrency: payload.displayCurrency,
        onboardingCompleted: true,
        starterPresetId: payload.presetId,
        updatedAt: now,
        revision: query.data.profile.revision + 1,
      };
      const nextConfigs = defaultPluginRegistry.buildModuleConfigsForPreset(
        payload.enabledPluginIds,
        now,
      );
      const starterLayouts = defaultPluginRegistry.buildStarterBentoLayouts(
        payload.enabledPluginIds,
      );
      const pinnedTabs = ['dashboard', ...payload.enabledPluginIds.slice(0, 3)];
      const nextPrefs: UserPreferences = {
        ...query.data.preferences,
        themeMode: payload.themeMode,
        accent: payload.accent,
        mobilePinnedTabs: pinnedTabs,
        bentoLayouts: starterLayouts,
        updatedAt: now,
        revision: query.data.preferences.revision + 1,
      };

      await withSync(async () => {
        await store.saveUserProfile(nextProfile);
        await store.saveUserPreferences(nextPrefs);
        await store.saveModuleConfigsBatch(user.uid, nextConfigs);
      });

      return { profile: nextProfile, preferences: nextPrefs, moduleConfigs: nextConfigs };
    },
    onSuccess: (next) => {
      if (!user || !next) return;
      queryClient.setQueryData<WorkspaceBootstrapData>(workspaceQueryKey(user.uid), next);
    },
  });

  const updateBentoLayoutsMutation = useMutation({
    mutationFn: async (bentoLayouts: ViewportLayouts) => {
      if (!store || !user || !query.data) return null;
      const next: UserPreferences = {
        ...query.data.preferences,
        bentoLayouts,
        updatedAt: new Date().toISOString(),
        revision: query.data.preferences.revision + 1,
      };
      await withSync(() => store.saveUserPreferences(next));
      return next;
    },
    onSuccess: (next) => {
      if (!user || !next) return;
      queryClient.setQueryData<WorkspaceBootstrapData>(workspaceQueryKey(user.uid), (prev) =>
        prev ? { ...prev, preferences: next } : prev,
      );
    },
  });

  const updateModuleSettingsMutation = useMutation({
    mutationFn: async ({
      pluginId,
      settings,
    }: {
      pluginId: string;
      settings: Record<string, unknown>;
    }) => {
      if (!store || !user || !query.data) return null;
      const existing = query.data.moduleConfigs.find((c) => c.pluginId === pluginId);
      const now = new Date().toISOString();
      const next: ModuleConfig = existing
        ? { ...existing, settings, updatedAt: now, revision: existing.revision + 1 }
        : {
            id: pluginId,
            pluginId,
            enabled: true,
            navOrder: query.data.moduleConfigs.length,
            settings,
            schemaVersion: CURRENT_SCHEMA_VERSION,
            createdAt: now,
            updatedAt: now,
            revision: 1,
            deletedAt: null,
            deletedBy: null,
            purgeAfter: null,
          };
      await withSync(() => store.saveModuleConfig(user.uid, next));
      return next;
    },
    onSuccess: (next) => {
      if (!user || !next) return;
      queryClient.setQueryData<WorkspaceBootstrapData>(workspaceQueryKey(user.uid), (prev) => {
        if (!prev) return prev;
        const exists = prev.moduleConfigs.some((c) => c.pluginId === next.pluginId);
        return {
          ...prev,
          moduleConfigs: exists
            ? prev.moduleConfigs.map((c) => (c.pluginId === next.pluginId ? next : c))
            : [...prev.moduleConfigs, next],
        };
      });
    },
  });

  const enableCustomModuleMutation = useMutation({
    mutationFn: async (def: CustomModuleDefinition) => {
      if (!store || !user || !query.data) return null;
      const defs = [
        ...(query.data.preferences.customModules ?? []).filter((m) => m.id !== def.id),
        def,
      ];
      syncCustomModules(defaultPluginRegistry, defs);
      const now = new Date().toISOString();
      const existing = query.data.moduleConfigs.find((c) => c.pluginId === def.id);
      const nextConfig: ModuleConfig = existing
        ? { ...existing, enabled: true, updatedAt: now, revision: existing.revision + 1 }
        : {
            id: def.id,
            pluginId: def.id,
            enabled: true,
            navOrder: query.data.moduleConfigs.length,
            settings: {},
            schemaVersion: CURRENT_SCHEMA_VERSION,
            createdAt: now,
            updatedAt: now,
            revision: 1,
            deletedAt: null,
            deletedBy: null,
            purgeAfter: null,
          };
      const placed = defaultPluginRegistry.placeWidget(query.data.preferences.bentoLayouts, def.id);
      const nextPrefs: UserPreferences = {
        ...query.data.preferences,
        customModules: defs,
        ...(placed ? { bentoLayouts: placed } : {}),
        updatedAt: now,
        revision: query.data.preferences.revision + 1,
      };
      await withSync(async () => {
        await store.saveModuleConfig(user.uid, nextConfig);
        await store.saveUserPreferences(nextPrefs);
      });
      return { config: nextConfig, preferences: nextPrefs };
    },
    onSuccess: (res) => {
      if (!user || !res) return;
      queryClient.setQueryData<WorkspaceBootstrapData>(workspaceQueryKey(user.uid), (prev) => {
        if (!prev) return prev;
        const exists = prev.moduleConfigs.some((c) => c.pluginId === res.config.pluginId);
        return {
          ...prev,
          preferences: res.preferences,
          moduleConfigs: exists
            ? prev.moduleConfigs.map((c) => (c.pluginId === res.config.pluginId ? res.config : c))
            : [...prev.moduleConfigs, res.config],
        };
      });
    },
  });

  return {
    ...query,
    invalidate,
    saveProfile: saveProfileMutation.mutateAsync,
    savePreferences: savePreferencesMutation.mutateAsync,
    togglePlugin: togglePluginMutation.mutateAsync,
    reorderPlugins: reorderPluginsMutation.mutateAsync,
    completeOnboarding: completeOnboardingMutation.mutateAsync,
    updateBentoLayouts: updateBentoLayoutsMutation.mutateAsync,
    updateModuleSettings: (pluginId: string, settings: Record<string, unknown>) =>
      updateModuleSettingsMutation.mutateAsync({ pluginId, settings }),
    enableCustomModule: enableCustomModuleMutation.mutateAsync,
  };
}
