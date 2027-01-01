import { SignInScreen } from '@core/auth/SignInScreen';
import { arrivalAt, returned } from '@core/data/arrival';
import { nobodyHere, readBoot } from '@core/data/boot';
import { account, followAccount, getDataRuntime, recordsOf } from '@core/data/runtime';
import type { AuthUser } from '@core/data/types';
import { RecoveryNotice, RecoveryPage, Waiting } from '@core/recovery/Recovery';
import { whenIdle } from '@core/ui/idle';
import { loadable } from '@core/ui/loadable';
import { createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
/** This page is the way back from Google, so nobody has to see the welcome page on the way in. */
const fromGoogle = returned();
const nobody = !fromGoogle && !readBoot() && nobodyHere();
// Both start before React does. A returning person needs the workspace first and Firebase second.
if (readBoot()) void AuthenticatedWorkspace.preload();
void getDataRuntime().catch(() => {});

function RootShell() {
  /** Undefined until this device or Firebase says who is here. Null means nobody. */
  const [user, setUser] = useState<AuthUser | null | undefined>(
    () => readBoot()?.user ?? (nobody ? null : undefined),
  );
  /** Firebase has answered, so the Google window can open at the very first press. */
  const [answered, answer] = useState(false);
  const [failure, fail] = useState<unknown>();

  /** Someone who saw the welcome page, or came from Google, arrives at Home and not where they left. */
  const arriving = useRef(fromGoogle);
  if (user === null) arriving.current = true;

  useEffect(
    () =>
      followAccount((who) => {
        answer(true);
        setUser(who);
      }, fail),
    [],
  );
  useLayoutEffect(() => {
    if (!user || !arriving.current) return;
    arriving.current = false;
    const to = arrivalAt(location);
    if (!to) return;
    window.scrollTo(0, 0);
    appRouter.history.replace(to);
  }, [user]);
  useEffect(() => {
    if (user !== null || !answered) return;
    let stop = () => {};
    // The pictures of the welcome page come first. Nobody is through the Google window this soon.
    const timer = setTimeout(() => {
      stop = whenIdle(() => {
        void AuthenticatedWorkspace.preload();
        void getDataRuntime()
          .then((runtime) => runtime.warm?.())
          .catch(() => {});
      });
    }, 2_000);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [user, answered]);

  if (user === null) return <SignInScreen auth={account} ready={answered || !!failure} />;
  if (!user)
    return failure ? (
      <RecoveryNotice page error={failure} label="Trifena" />
    ) : (
      <Waiting label={fromGoogle ? 'Signing you in…' : 'Preparing Trifena…'} />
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
