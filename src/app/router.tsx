import { SignInScreen } from '@core/auth/SignInScreen';
import { getDataRuntime } from '@core/data/runtime';
import type { AuthUser, DataRuntime } from '@core/data/types';
import { createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Problem, Skeleton, ViewBoundary } from '../design-system/Primitives';

const AuthenticatedWorkspace = lazy(() => import('./Workspace'));
function RootShell() {
  const [runtime, setRuntime] = useState<DataRuntime | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [failed, fail] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let active = true;

    void getDataRuntime()
      .then((rt) => {
        if (!active) return;
        setRuntime(rt);
        unsubscribe = rt.auth.subscribe((nextUser) => {
          setUser(nextUser);
          setAuthReady(true);
        });
      })
      .catch(() => {
        if (active) fail(true);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  if (failed)
    return (
      <main className="page">
        <Problem retry={() => window.location.reload()}>
          Couldn’t start Trifena. Check your connection and try again.
        </Problem>
      </main>
    );
  if (!runtime || !authReady) {
    return (
      <main className="page">
        <Skeleton label="Preparing Trifena…" />
      </main>
    );
  }

  if (!user) {
    return <SignInScreen auth={runtime.auth} />;
  }

  return (
    <ViewBoundary label="your workspace">
      <Suspense
        fallback={
          <main className="page">
            <Skeleton />
          </main>
        }
      >
        <AuthenticatedWorkspace key={user.uid} runtime={runtime} user={user} />
      </Suspense>
    </ViewBoundary>
  );
}

const rootRoute = createRootRoute({
  component: RootShell,
});

const empty = () => null;
const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/river', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/forge', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/rituals', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/scene/$sceneId', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/connections', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/plugins', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/settings', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/settings/$tab', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/p/$pluginId', component: empty }),
  createRoute({ getParentRoute: () => rootRoute, path: '/p/$pluginId/$subView', component: empty }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/p/$pluginId/item/$itemId',
    component: empty,
  }),
]);

export const appRouter = createRouter({
  routeTree,
  defaultNotFoundComponent: empty,
});

export function AppRouterRoot() {
  return <RouterProvider router={appRouter} />;
}
