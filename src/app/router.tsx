import { SignInScreen } from '@core/auth/SignInScreen';
import { getDataRuntime } from '@core/data/runtime';
import type { AuthUser, DataRuntime } from '@core/data/types';
import { createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState } from 'react';

const AuthenticatedWorkspace = lazy(() => import('./Workspace'));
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

  return (
    <Suspense fallback={<main>Opening Trifena…</main>}>
      <AuthenticatedWorkspace key={user.uid} runtime={runtime} user={user} />
    </Suspense>
  );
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
  createRoute({ getParentRoute: () => rootRoute, path: '/connections', component: () => null }),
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
