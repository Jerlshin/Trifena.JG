import { SignInScreen } from '@core/auth/SignInScreen';
import { BentoCanvas } from '@core/canvas/BentoCanvas';
import { getDataRuntime } from '@core/data/runtime';
import type { AuthUser, DataRuntime } from '@core/data/types';
import { useWorkspace } from '@core/data/useWorkspace';
import { AppShell } from '@core/layout/AppShell';
import { OnboardingFlow } from '@core/onboarding/OnboardingFlow';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { SpaceContext } from '@core/plugins/types';
import { useThemeSync } from '@core/theme/useTheme';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouterState,
} from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';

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

function AuthenticatedWorkspace({ runtime, user }: { runtime: DataRuntime; user: AuthUser }) {
  const workspace = useWorkspace(runtime.store, user);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const themeMode = workspace.data?.preferences.themeMode ?? 'light';
  const accent = workspace.data?.preferences.accent ?? 'sage';
  useThemeSync(themeMode, accent);

  const spaceContext: SpaceContext = useMemo(
    () => ({
      spaceType: 'personal',
      spaceId: user.uid,
      viewerUid: user.uid,
      effectiveScope: 'full_edit',
      readOnly: false,
    }),
    [user.uid],
  );

  if (workspace.isLoading || !workspace.data) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="surface-card w-full max-w-sm space-y-3 p-6 text-center">
          <p className="font-editorial text-xl">Opening your space…</p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Syncing local preferences &amp; enabled modules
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

  const renderRouteView = () => {
    if (pathname === '/plugins') {
      return (
        <Suspense fallback={<PageSkeleton />}>
          <LazyPluginManagerPage
            moduleConfigs={moduleConfigs}
            preferences={preferences}
            onTogglePlugin={(args) => workspace.togglePlugin(args)}
            onReorderPlugins={(ids) => workspace.reorderPlugins(ids)}
            onUpdatePinnedTabs={(tabs) => workspace.savePreferences({ mobilePinnedTabs: tabs })}
          />
        </Suspense>
      );
    }

    if (pathname === '/settings') {
      return (
        <Suspense fallback={<PageSkeleton />}>
          <LazySettingsBackupPage
            auth={runtime.auth}
            store={runtime.store}
            user={user}
            profile={profile}
            preferences={preferences}
            onSaveProfile={(patch) => workspace.saveProfile(patch)}
            onSavePreferences={(patch) => workspace.savePreferences(patch)}
            onWorkspaceRestored={async () => {
              await workspace.invalidate();
            }}
          />
        </Suspense>
      );
    }

    if (pathname.startsWith('/p/')) {
      const pluginId = pathname.slice(3).split('/')[0] ?? '';
      const cfg = moduleConfigs.find((c) => c.pluginId === pluginId);
      const LazyPluginView = cfg?.enabled ? getLazyPluginRoute(pluginId) : null;
      if (LazyPluginView) {
        return (
          <Suspense fallback={<PageSkeleton />}>
            <LazyPluginView context={spaceContext} />
          </Suspense>
        );
      }
      return (
        <div className="surface-card mx-auto max-w-lg p-6 text-center">
          <h1 className="text-xl font-medium">Module is currently hidden</h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Disabled modules render zero UI and zero listeners while keeping your records safe.
          </p>
          <button
            type="button"
            onClick={() => navigate('/plugins')}
            className="mt-4 min-h-11 cursor-pointer rounded-[var(--radius-md)] px-4 text-xs font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            Open Plugin Manager
          </button>
        </div>
      );
    }

    return (
      <BentoCanvas
        profile={profile}
        preferences={preferences}
        moduleConfigs={moduleConfigs}
        context={spaceContext}
        onUpdateLayouts={(layouts) => workspace.updateBentoLayouts(layouts)}
        onDismissChecklist={() => workspace.saveProfile({ onboardingChecklistDismissed: true })}
        onNavigate={navigate}
      />
    );
  };

  return (
    <AppShell
      currentPath={pathname}
      profile={profile}
      preferences={preferences}
      moduleConfigs={moduleConfigs}
      onNavigate={navigate}
      onToggleTheme={handleToggleTheme}
    >
      {renderRouteView()}
      <Outlet />
    </AppShell>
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

function RootShell() {
  const [runtime, setRuntime] = useState<DataRuntime | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let active = true;

    void getDataRuntime().then((rt) => {
      if (!active) return;
      setRuntime(rt);
      unsubscribe = rt.auth.subscribe((nextUser) => {
        setUser(nextUser);
        setAuthReady(true);
      });
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  if (!runtime || !authReady) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <p className="font-editorial text-lg" style={{ color: 'var(--text-secondary)' }}>
          Preparing Trifena…
        </p>
      </main>
    );
  }

  if (!user) {
    return <SignInScreen auth={runtime.auth} />;
  }

  return <AuthenticatedWorkspace runtime={runtime} user={user} />;
}

const rootRoute = createRootRoute({
  component: RootShell,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => null,
});

const pluginsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plugins',
  component: () => null,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: () => null,
});

const pluginDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/p/$pluginId',
  component: () => null,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  pluginsRoute,
  settingsRoute,
  pluginDetailRoute,
]);

export const appRouter = createRouter({
  routeTree,
  defaultNotFoundComponent: () => null,
});

export function AppRouterRoot() {
  return <RouterProvider router={appRouter} />;
}
