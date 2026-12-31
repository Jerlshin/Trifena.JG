import { SignInScreen } from '@core/auth/SignInScreen';
import { readBoot } from '@core/data/boot';
import { account, followAccount, getDataRuntime, recordsOf } from '@core/data/runtime';
import type { AuthUser } from '@core/data/types';
import { RecoveryNotice, RecoveryPage, Waiting } from '@core/recovery/Recovery';
import { whenIdle } from '@core/ui/idle';
import { loadable } from '@core/ui/loadable';
import { createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { ViewBoundary } from '../design-system/Primitives';

const AuthenticatedWorkspace = loadable(async () => {
  const uid = readBoot()?.user.uid;
  // Records come from this device and code from its cache. Neither waits for the other.
  const remembered = uid && recordsOf(uid).remembered;
  const module = await import('./Workspace');
  // Everything the first screen draws, if it is here within a moment. Never longer than that.
  await Promise.race([
    Promise.all([remembered, uid && module.prepare(uid)]),
    new Promise((resolve) => setTimeout(resolve, 250)),
  ]);
  return module;
});
// Both start before React does. A returning person needs the workspace first and Firebase second.
if (readBoot()) void AuthenticatedWorkspace.preload();
void getDataRuntime().catch(() => {});

function RootShell() {
  /** Undefined until this device or Firebase says who is here. Null means nobody. */
  const [user, setUser] = useState<AuthUser | null | undefined>(() => readBoot()?.user);
  const [failure, fail] = useState<unknown>();

  useEffect(() => followAccount(setUser, fail), []);
  useEffect(() => {
    if (user === null) return whenIdle(() => void AuthenticatedWorkspace.preload());
  }, [user]);

  if (user === null) return <SignInScreen auth={account} />;
  if (!user)
    return failure ? (
      <RecoveryNotice page error={failure} label="Trifena" />
    ) : (
      <Waiting label="Preparing Trifena…" />
    );
  return (
    <ViewBoundary
      fallback={(error, retry) => (
        <RecoveryNotice page error={error} label="your workspace" retry={retry} />
      )}
    >
      <AuthenticatedWorkspace waiting={<Waiting />} key={user.uid} user={user} />
    </ViewBoundary>
  );
}

const rootRoute = createRootRoute({
  component: RootShell,
});

const empty = () => null;
const routeTree = rootRoute.addChildren(
  [
    '/',
    '/river',
    '/forge',
    '/rituals',
    '/scene/$sceneId',
    '/connections',
    '/plugins',
    '/capture',
    '/settings',
    '/settings/$tab',
    '/p/$pluginId',
    '/p/$pluginId/$subView',
    '/p/$pluginId/item/$itemId',
  ].map((path) => createRoute({ getParentRoute: () => rootRoute, path, component: empty })),
);

export const appRouter = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultErrorComponent: RecoveryPage,
  defaultNotFoundComponent: empty,
});

export function AppRouterRoot() {
  return <RouterProvider router={appRouter} />;
}
