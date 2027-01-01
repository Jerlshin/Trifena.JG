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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { keepBoot, readBoot } from './boot';
import { abandoned, leftovers, stash, unstash } from './outbox';
import type { AuthUser, DataStore, WorkspaceData, WorkspacePatch } from './types';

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
const blank = (id: string, now: string) => ({
  id,
  schemaVersion: CURRENT_SCHEMA_VERSION,
  createdAt: now,
  updatedAt: now,
  revision: 1,
  deletedAt: null,
  deletedBy: null,
  purgeAfter: null,
});
const newConfig = (pluginId: string, navOrder: number, more: Partial<ModuleConfig> = {}) => ({
  ...blank(pluginId, new Date().toISOString()),
  pluginId,
  enabled: false,
  navOrder,
  settings: {},
  ...more,
});
const byModule = (configs: ModuleConfig[]) =>
  Object.fromEntries(configs.map((c) => [c.pluginId, c]));

export async function loadOrBootstrapWorkspace(
  store: DataStore,
  user: AuthUser,
): Promise<WorkspaceData> {
  const now = new Date().toISOString();
  const stored = await store.loadWorkspace(user.uid);
  const fresh: UserProfile = {
    ...blank(user.uid, now),
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoUrl: user.photoUrl,
    timezone: getUserTimezone(),
    displayCurrency: guessDefaultCurrency(),
    onboardingCompleted: false,
    onboardingChecklistDismissed: false,
    starterPresetId: null,
  };
  const known = stored.profile ?? fresh;
  // Modules are switched on at the end of the introduction and never before it.
  const profile = stored.moduleConfigs.some((c) => c.enabled)
    ? { ...known, onboardingCompleted: true }
    : known;
  const preferences: UserPreferences = stored.preferences
    ? normalizePreferences(user.uid, stored.preferences)
    : {
        ...blank('preferences', now),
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
      };
  syncCustomModules(defaultPluginRegistry, preferences.customModules ?? []);

  let missing: ModuleConfig[] = [];
  // Only the server can say that something does not exist. A gap in a local copy proves nothing,
  // and filling it with defaults would switch someone's modules off everywhere.
  if (stored.confirmed) {
    const known = new Set(stored.moduleConfigs.map((c) => c.pluginId));
    // New modules arrive switched off. Nothing existing changes.
    missing = stored.moduleConfigs.length
      ? defaultPluginRegistry
          .getAll()
          .filter((m) => !known.has(m.id))
          .map((m, i) =>
            newConfig(m.id, stored.moduleConfigs.length + i, {
              settings: { ...m.defaultSettings },
            }),
          )
      : defaultPluginRegistry.buildModuleConfigsForPreset([], now);
    if (!stored.profile || !stored.preferences || missing.length)
      await store.patchWorkspace(user.uid, {
        at: now,
        ...(stored.profile ? {} : { profile }),
        ...(stored.preferences ? {} : { preferences }),
        ...(missing.length ? { configs: byModule(missing) } : {}),
      });
  }
  return { profile, preferences, moduleConfigs: [...stored.moduleConfigs, ...missing] };
}

/** The arrangement after a change, whether or not the server has heard of it. */
export function applyPatch(data: WorkspaceData, patch: WorkspacePatch): WorkspaceData {
  const onto = <T extends { revision: number }>(old: T, fields?: Partial<T>): T =>
    fields ? { ...old, ...fields, updatedAt: patch.at, revision: old.revision + 1 } : old;
  const { configs } = patch;
  const known = new Set(data.moduleConfigs.map((c) => c.pluginId));
  return {
    profile: onto(data.profile, patch.profile),
    preferences: onto(data.preferences, patch.preferences),
    moduleConfigs: configs
      ? [
          ...data.moduleConfigs.map((c) => onto(c, configs[c.pluginId])),
          ...Object.entries(configs).flatMap(([id, c]) =>
            known.has(id) ? [] : [c as ModuleConfig],
          ),
        ].sort((a, b) => a.navOrder - b.navOrder)
      : data.moduleConfigs,
  };
}

export function workspaceQueryKey(uid: string) {
  return ['workspace', uid] as const;
}
/** Changes from an earlier visit are sent once, however often the workspace mounts. */
const resent = new Set<string>();

/**
 * How the workspace is arranged. Starts from what this device remembers, shows every change in the
 * same frame, and sends only the changed fields. The server confirms or refuses in the background.
 */
export function useWorkspace(store: DataStore, user: AuthUser) {
  const { uid } = user;
  const queryClient = useQueryClient();
  const queryKey = workspaceQueryKey(uid);
  const [earlier] = useState(() => leftovers<WorkspacePatch>('space', uid));
  /** Shown already and still on their way. */
  const [waiting, queue] = useState<WorkspacePatch[]>(() => earlier.map((w) => w.value));
  const landed = useRef<{ patch: WorkspacePatch; at: number }[]>([]);

  const query = useQuery({
    queryKey,
    staleTime: 300_000,
    gcTime: 1_800_000,
    networkMode: 'offlineFirst',
    initialData: () => {
      const boot = readBoot();
      return boot?.user.uid === uid ? boot.data : undefined;
    },
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const asked = Date.now();
      const answer = await loadOrBootstrapWorkspace(store, user);
      // Whatever was accepted while the question was on its way is newer than this answer.
      const newer = landed.current.filter((l) => l.at >= asked).map((l) => l.patch);
      return newer.reduce(applyPatch, answer);
    },
  });
  const data = useMemo(
    () => query.data && waiting.reduce(applyPatch, query.data),
    [query.data, waiting],
  );
  const latest = useRef(data);
  latest.current = data;

  useEffect(() => {
    if (data?.profile.onboardingCompleted) keepBoot({ user, data });
  }, [user, data]);

  async function deliver(patch: WorkspacePatch, key: string) {
    const { setSyncStatus, pushToast } = useShellStore.getState();
    setSyncStatus('syncing');
    try {
      await store.patchWorkspace(uid, patch);
      landed.current.push({ patch, at: Date.now() });
      queryClient.setQueryData<WorkspaceData>(queryKey, (old) => old && applyPatch(old, patch));
      setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch {
      setSyncStatus('error');
      pushToast({
        message: 'That change could not be saved, so it was put back.',
        tone: 'warning',
        undoLabel: 'Try again',
        onUndo: () => void change(patch),
      });
    } finally {
      unstash(key);
      queue((all) => all.filter((p) => p !== patch));
    }
  }
  /** Returns at once. The interface has already moved on. */
  async function change(fields: Omit<WorkspacePatch, 'at'>) {
    if (!latest.current) return;
    const patch = { ...fields, at: new Date().toISOString() };
    latest.current = applyPatch(latest.current, patch);
    queue((all) => [...all, patch]);
    void deliver(patch, stash('space', uid, patch));
  }
  const sendEarlier = useRef(deliver);
  sendEarlier.current = deliver;
  useEffect(() => {
    void abandoned('space', uid, earlier).then((found) => {
      // Another open tab sends its own. This one stops showing them until the server has them.
      const gone = new Set(earlier.filter((w) => !found.includes(w)).map((w) => w.value));
      if (gone.size) queue((all) => all.filter((p) => !gone.has(p)));
      for (const { key, value } of found) {
        if (resent.has(key)) continue;
        resent.add(key);
        void sendEarlier.current(value, key);
      }
    });
  }, [uid, earlier]);

  async function togglePlugin({ pluginId, enabled }: { pluginId: string; enabled: boolean }) {
    const now = latest.current;
    const existing = now?.moduleConfigs.find((c) => c.pluginId === pluginId);
    if (!now || !existing) return;
    const bentoLayouts =
      enabled && defaultPluginRegistry.placeWidget(now.preferences.bentoLayouts, pluginId);
    void change({
      configs: { [pluginId]: { enabled } },
      ...(bentoLayouts ? { preferences: { bentoLayouts } } : {}),
    });
    const name = defaultPluginRegistry.getById(pluginId)?.displayName ?? pluginId;
    useShellStore.getState().pushToast({
      message: enabled ? `${name} is on` : `${name} is off. Your records are kept.`,
      tone: 'neutral',
      undoLabel: 'Undo',
      onUndo: () => void togglePlugin({ pluginId, enabled: existing.enabled }),
    });
  }
  const savePreferences = (preferences: Partial<UserPreferences>) => change({ preferences });
  const configOf = (pluginId: string, fields: Partial<ModuleConfig>) => {
    const all = latest.current?.moduleConfigs ?? [];
    return all.some((c) => c.pluginId === pluginId)
      ? fields
      : newConfig(pluginId, all.length, { enabled: true, ...fields });
  };

  return {
    data,
    /** Only when there is nothing to show. A failed refresh never takes a working space away. */
    failed: query.isError && !data,
    refetch: query.refetch,
    invalidate: () => queryClient.invalidateQueries({ queryKey }),
    saveProfile: (profile: Partial<UserProfile>) => change({ profile }),
    savePreferences,
    togglePlugin,
    reorderPlugins: (ids: string[]) =>
      change({ configs: Object.fromEntries(ids.map((id, navOrder) => [id, { navOrder }])) }),
    updateBentoLayouts: (bentoLayouts: ViewportLayouts) => savePreferences({ bentoLayouts }),
    updateModuleSettings: (pluginId: string, settings: Record<string, unknown>) =>
      change({ configs: { [pluginId]: configOf(pluginId, { settings }) } }),
    async enableCustomModule(def: CustomModuleDefinition) {
      const now = latest.current;
      if (!now) return;
      const customModules = [
        ...(now.preferences.customModules ?? []).filter((m) => m.id !== def.id),
        def,
      ];
      syncCustomModules(defaultPluginRegistry, customModules);
      const bentoLayouts = defaultPluginRegistry.placeWidget(now.preferences.bentoLayouts, def.id);
      await change({
        preferences: { customModules, ...(bentoLayouts ? { bentoLayouts } : {}) },
        configs: { [def.id]: configOf(def.id, { enabled: true }) },
      });
    },
    async completeOnboarding(payload: {
      displayName: string;
      displayCurrency: string;
      themeMode: UserPreferences['themeMode'];
      artWorld: UserPreferences['artWorld'];
      artStyle: UserPreferences['artStyle'];
      accent: UserPreferences['accent'];
      presetId: string;
      enabledPluginIds: string[];
    }) {
      const { enabledPluginIds: ids, themeMode, accent, displayCurrency } = payload;
      const displayName = payload.displayName.trim() || latest.current?.profile.displayName;
      await change({
        profile: {
          displayName,
          displayCurrency,
          onboardingCompleted: true,
          starterPresetId: payload.presetId,
        },
        preferences: {
          themeMode,
          artWorld: payload.artWorld,
          artStyle: payload.artStyle,
          accent,
          mobilePinnedTabs: ['dashboard', ...ids.slice(0, 2)],
          bentoLayouts: defaultPluginRegistry.buildStarterBentoLayouts(ids),
        },
        configs: byModule(
          defaultPluginRegistry.buildModuleConfigsForPreset(ids, new Date().toISOString()),
        ),
      });
    },
  };
}
