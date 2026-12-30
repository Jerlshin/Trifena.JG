import {
  DEFAULT_AUTOMATION_RECIPES,
  evaluateAutomations,
  subscribeCoreEvents,
} from '@core/automations/engine';
import { BentoCanvas } from '@core/canvas/BentoCanvas';
import { type Session, Spaces } from '@core/connections/Spaces';
import { lateWrites } from '@core/data/documents';
import { adoptDrafts, syncDrafts } from '@core/data/drafts';
import type { AuthUser, DataRuntime } from '@core/data/types';
import { useWorkspace } from '@core/data/useWorkspace';
import { localIndex } from '@core/index/localIndex';
import { AppShell } from '@core/layout/AppShell';
import { OnboardingFlow } from '@core/onboarding/OnboardingFlow';
import { defaultPluginRegistry, syncCustomModules } from '@core/plugins/catalog';
import { useShellStore } from '@core/state/shellStore';
import { useThemeSync } from '@core/theme/useTheme';
import { Outlet, useRouter, useRouterState } from '@tanstack/react-router';
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';

const Connections = lazy(() => import('@core/connections/Connections'));
const LazyRiver = lazy(() => import('@core/river/River'));
const LazyForgeStudio = lazy(() => import('@core/forge/ForgeStudio'));
const LazyRituals = lazy(() => import('@core/rituals/Rituals'));
const LazyPluginManagerPage = lazy(async () => {
  const mod = await import('@core/plugins/PluginManagerPage');
  return { default: mod.PluginManagerPage };
});

const LazySettingsBackupPage = lazy(async () => {
  const mod = await import('@core/backup/SettingsBackupPage');
  return { default: mod.SettingsBackupPage };
});

const pluginRouteLazyCache = new Map<string, ReturnType<typeof lazy>>();

function getLazyPluginRoute(pluginId: string) {
  const cached = pluginRouteLazyCache.get(pluginId);
  if (cached) return cached;
  const manifest = defaultPluginRegistry.getById(pluginId);
  const firstRoute = manifest?.routes[0];
  if (!firstRoute) return null;
  const Component = lazy(firstRoute.lazyComponent);
  pluginRouteLazyCache.set(pluginId, Component);
  return Component;
}

export default function AuthenticatedWorkspace({
  runtime,
  user,
}: {
  runtime: DataRuntime;
  user: AuthUser;
}) {
  const appRouter = useRouter();
  useEffect(() => {
    if (location.hash.startsWith('#invite=') && location.pathname !== '/connections')
      void appRouter.navigate({ to: '/connections', hash: location.hash.slice(1) });
  }, [appRouter]);

  const [settled, settle] = useState(false);
  useEffect(() => {
    void localIndex.bind(user.uid);
    // Drafts left by a closed tab belong to this one now. Editors wait until that is decided.
    void adoptDrafts(user.uid)
      .catch(() => {})
      .then(() => settle(true));
    const retry = () =>
      void syncDrafts(runtime.store.documents, user.uid).catch(() =>
        useShellStore.getState().setSyncStatus('error'),
      );
    if (navigator.onLine) retry();
    window.addEventListener('online', retry);
    lateWrites.failed = () => {
      const status = useShellStore.getState();
      status.setSyncStatus('error');
      status.pushToast({
        message: 'A change made offline was refused. Your access or the record may have changed.',
        tone: 'warning',
      });
    };
    return () => {
      window.removeEventListener('online', retry);
      lateWrites.failed = () => {};
    };
  }, [runtime.store, user.uid]);

  const workspace = useWorkspace(runtime.store, user);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Sync direct NFC/bookmark `/scene/$sceneId` URL into activeSceneId cleanly.
  useEffect(() => {
    if (!pathname.startsWith('/scene/') || !workspace.data) return;
    const targetId = pathname.slice(7).split('/')[0] ?? '';
    if (targetId && workspace.data.preferences.activeSceneId !== targetId) {
      void workspace.savePreferences({ activeSceneId: targetId });
    }
  }, [pathname, workspace.data?.preferences.activeSceneId]);

  // Local Automations ("Rhythms & Triggers") event bus subscription
  useEffect(() => {
    const prefs = workspace.data?.preferences;
    if (!prefs) return;
    const rules =
      (prefs.automations?.length ?? 0) > 0 ? prefs.automations : [...DEFAULT_AUTOMATION_RECIPES];
    return subscribeCoreEvents((event) => {
      const fired = evaluateAutomations(rules, event);
      const first = fired[0];
      if (!first) return;
      const shell = useShellStore.getState();
      if (first.action.type === 'suggest_low_battery') {
        shell.setAutomationBanner({
          id: first.id,
          title: first.name,
          body: first.action.message,
          ctaLabel: 'Turn on Low-Battery Mode',
          onAction: () => useShellStore.getState().setLowBattery(true),
        });
      } else if (first.action.type === 'prompt_capture') {
        const targetPlugin = first.action.targetPlugin;
        shell.setAutomationBanner({
          id: first.id,
          title: first.name,
          body: first.action.message,
          ctaLabel: 'Capture now',
          onAction: () => useShellStore.getState().setQuickCaptureOpen(true, targetPlugin),
        });
      } else if (first.action.type === 'suggest_scene') {
        const sceneId = first.action.sceneId;
        shell.setAutomationBanner({
          id: first.id,
          title: first.name,
          body: first.action.message,
          ctaLabel: 'Switch scene',
          onAction: () => {
            void workspace.savePreferences({ activeSceneId: sceneId });
            void appRouter.navigate({ to: '/' });
          },
        });
      } else if (first.action.type === 'show_calm_card') {
        const ctaRoute = first.action.ctaRoute;
        shell.setAutomationBanner({
          id: first.id,
          title: first.action.title,
          body: first.action.body,
          ctaLabel: 'Open',
          onAction: () => {
            if (ctaRoute) void appRouter.navigate({ to: ctaRoute });
          },
        });
      }
    });
  }, [workspace.data?.preferences.automations, appRouter]);

  const prefs = workspace.data?.preferences;
  // Keep Forge custom modules synchronized into the live PluginRegistry cleanly.
  if (prefs?.customModules) {
    syncCustomModules(defaultPluginRegistry, prefs.customModules);
  }
  const activeScene = (prefs?.scenes ?? []).find((s) => s.id === prefs?.activeSceneId);
  const themeMode = prefs?.themeMode ?? 'light';
  const accent = activeScene?.accent ?? prefs?.accent ?? 'sage';
  const surfaceStyle = prefs?.surfaceStyle ?? 'linen';
  const density = activeScene?.density ?? prefs?.density ?? 'balanced';
  const fontScale = prefs?.fontScale ?? 100;
  const serifHeadings = prefs?.serifHeadings ?? true;
  useThemeSync(themeMode, accent, surfaceStyle, density, fontScale, serifHeadings);

  if (workspace.isError)
    return (
      <main className="page">
        <h1>Couldn’t open your space</h1>
        <p>Check your connection and try again.</p>
        <button type="button" className="action" onClick={() => void workspace.refetch()}>
          Retry
        </button>
      </main>
    );
  if (workspace.isLoading || !workspace.data || !settled) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="surface-card w-full max-w-sm space-y-3 p-6 text-center">
          <p className="font-editorial text-xl">Opening your space…</p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Your preferences and modules
          </p>
        </div>
      </main>
    );
  }

  const { profile, preferences, moduleConfigs } = workspace.data;

  if (!profile.onboardingCompleted) {
    return (
      <OnboardingFlow
        profile={profile}
        preferences={preferences}
        onComplete={(payload) => workspace.completeOnboarding(payload)}
      />
    );
  }

  const navigate = (to: string) => {
    void appRouter.navigate({ to });
  };

  const handleToggleTheme = () => {
    const nextMode = preferences.themeMode === 'dark' ? 'light' : 'dark';
    void workspace.savePreferences({ themeMode: nextMode });
  };

  const renderRouteView = (session: Session) => {
    if (pathname === '/river') {
      return (
        <Suspense fallback={<PageSkeleton />}>
          <LazyRiver />
        </Suspense>
      );
    }
    if (pathname === '/forge') {
      return (
        <Suspense fallback={<PageSkeleton />}>
          <LazyForgeStudio
            preferences={preferences}
            onSavePreferences={(patch) => workspace.savePreferences(patch)}
            onEnableCustomModule={async (def) => {
              await workspace.enableCustomModule(def);
            }}
            onNavigate={navigate}
          />
        </Suspense>
      );
    }
    if (pathname === '/rituals') {
      return (
        <Suspense fallback={<PageSkeleton />}>
          <LazyRituals />
        </Suspense>
      );
    }
    if (pathname === '/connections')
      return (
        <Suspense fallback={<PageSkeleton />}>
          <Connections />
        </Suspense>
      );
    if (pathname === '/plugins') {
      return (
        <Suspense fallback={<PageSkeleton />}>
          <LazyPluginManagerPage
            moduleConfigs={moduleConfigs}
            preferences={preferences}
            onTogglePlugin={(args) => workspace.togglePlugin(args)}
            onReorderPlugins={(ids) => workspace.reorderPlugins(ids)}
            onUpdatePinnedTabs={(tabs) => workspace.savePreferences({ mobilePinnedTabs: tabs })}
            onOpenForge={() => navigate('/forge')}
          />
        </Suspense>
      );
    }

    if (pathname === '/settings' || pathname.startsWith('/settings/')) {
      const initialTab = pathname.startsWith('/settings/')
        ? pathname.slice(10).split('/')[0]
        : undefined;
      return (
        <Suspense fallback={<PageSkeleton />}>
          <LazySettingsBackupPage
            auth={runtime.auth}
            store={runtime.store}
            user={user}
            profile={profile}
            preferences={preferences}
            initialTab={initialTab}
            onSaveProfile={(patch) => workspace.saveProfile(patch)}
            onSavePreferences={(patch) => workspace.savePreferences(patch)}
            onWorkspaceRestored={async () => {
              await localIndex.clear(user.uid);
              await workspace.invalidate();
            }}
          />
        </Suspense>
      );
    }

    if (pathname.startsWith('/p/')) {
      const pluginId = pathname.slice(3).split('/')[0] ?? '';
      const cfg = session.configs.find((c) => c.pluginId === pluginId);
      const LazyPluginView = cfg?.enabled ? getLazyPluginRoute(pluginId) : null;
      if (LazyPluginView) {
        return (
          <Suspense fallback={<PageSkeleton />}>
            <LazyPluginView context={session.context(pluginId)} />
          </Suspense>
        );
      }
      return (
        <div className="surface-card mx-auto max-w-lg p-6 text-center">
          <h1 className="text-xl font-medium">This module is off</h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Nothing from it loads while it is off. Your records are safe and return the moment you
            turn it on.
          </p>
          <button
            type="button"
            onClick={() => navigate('/plugins')}
            className="mt-4 min-h-11 cursor-pointer rounded-[var(--radius-md)] px-4 text-xs font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            Choose modules
          </button>
        </div>
      );
    }

    return (
      <BentoCanvas
        profile={profile}
        preferences={preferences}
        moduleConfigs={session.configs}
        context={session.context('habits')}
        onUpdateLayouts={(layouts) => workspace.updateBentoLayouts(layouts)}
        onSavePreferences={(patch) => workspace.savePreferences(patch)}
        onDismissChecklist={() => workspace.saveProfile({ onboardingChecklistDismissed: true })}
        onNavigate={navigate}
      />
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
        <Spaces
          registry={defaultPluginRegistry}
          route={pathname}
          repo={runtime.store.documents}
          profile={profile}
          preferences={preferences}
          weekStart={preferences.weekStart}
          configs={moduleConfigs}
          navigate={navigate}
          updateModuleSettings={(pluginId, settings) =>
            workspace.updateModuleSettings(pluginId, settings)
          }
          savePreferences={(patch) => workspace.savePreferences(patch)}
        >
          {(session) => (
            <AppShell
              currentPath={pathname}
              profile={profile}
              preferences={preferences}
              moduleConfigs={session.configs}
              onNavigate={navigate}
              onToggleTheme={handleToggleTheme}
            >
              {renderRouteView(session)}
              <Outlet />
            </AppShell>
          )}
        </Spaces>
      </LazyMotion>
    </MotionConfig>
  );
}

function PageSkeleton() {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div
        className="h-10 w-56 rounded-[var(--radius-md)]"
        style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
      />
      <div
        className="h-44 w-full rounded-[var(--radius-lg)]"
        style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
      />
    </div>
  );
}
