import {
  evaluateAutomations,
  fill,
  rulesFor,
  rulesInReach,
  subscribeCoreEvents,
} from '@core/automations/engine';
import { BentoCanvas } from '@core/canvas/BentoCanvas';
import { draftOf } from '@core/capture/handoff';
import { type Session, Spaces } from '@core/connections/Spaces';
import { readBoot } from '@core/data/boot';
import { rebase } from '@core/data/documents';
import { adoptDrafts, syncDrafts } from '@core/data/drafts';
import { account, announce, recordsOf, storeFor } from '@core/data/runtime';
import type { AuthUser } from '@core/data/types';
import { useWorkspace } from '@core/data/useWorkspace';
import { guideAhead } from '@core/guide/load';
import { Pane } from '@core/guide/open';
import { localIndex } from '@core/index/localIndex';
import { AppShell, pageOf } from '@core/layout/AppShell';
import { addressOf } from '@core/links/address';
import { OnboardingFlow } from '@core/onboarding/OnboardingFlow';
import { defaultPluginRegistry, syncCustomModules } from '@core/plugins/catalog';
import { captureView, pageView, widgetView } from '@core/plugins/views';
import { SafeView, Waiting } from '@core/recovery/Recovery';
import {
  BUILTIN_SCENE_TEMPLATES,
  buildSceneFromTemplate,
  resolveActiveLayouts,
} from '@core/scenes/scenes';
import { useShellStore } from '@core/state/shellStore';
import { useKeptPrints } from '@core/theme/plates';
import { firstStyle, firstWorld, useThemeSync } from '@core/theme/useTheme';
import { whenIdle } from '@core/ui/idle';
import { type Loadable, loadable } from '@core/ui/loadable';
import { Missing, Unreadable } from '@core/ui/Unreadable';
import { Outlet, useRouter, useRouterState } from '@tanstack/react-router';
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { Action, Skeleton as PageSkeleton, Problem } from '../design-system/Primitives';
import { Empty } from '../design-system/Surface';

const Connections = loadable(() => import('@core/connections/Connections'));
const River = loadable(() => import('@core/river/River'));
const ForgeStudio = loadable(() => import('@core/forge/ForgeStudio'));
const Rituals = loadable(() => import('@core/rituals/Rituals'));
const PluginManager = loadable(async () => ({
  default: (await import('@core/plugins/PluginManagerPage')).PluginManagerPage,
}));
const Settings = loadable(async () => ({
  default: (await import('@core/backup/SettingsBackupPage')).SettingsBackupPage,
}));
const pages: Record<string, Loadable<never>> = {
  '/connections': Connections as Loadable<never>,
  '/river': River as Loadable<never>,
  '/forge': ForgeStudio as Loadable<never>,
  '/rituals': Rituals as Loadable<never>,
  '/plugins': PluginManager as Loadable<never>,
  '/settings': Settings as Loadable<never>,
};
/** Fetches the code of a page someone is about to open. */
function preloadPage(path: string) {
  const id = path.startsWith('/p/') ? path.slice(3).split('/')[0] : undefined;
  return (id ? pageView(id) : pages[pageOf(path)])?.preload();
}

const drafts = new Map<string, { done: boolean; job: Promise<void> }>();
/** Drafts left by a closed tab belong to this one now. Decided once, before any editor opens. */
function claimDrafts(uid: string) {
  let claim = drafts.get(uid);
  if (!claim) {
    const pause = new Promise<void>((resolve) => setTimeout(resolve, 1_000));
    const job = Promise.race([adoptDrafts(uid), pause]).catch(() => {});
    claim = { done: false, job };
    drafts.set(uid, claim);
    void job.then(() => {
      if (claim) claim.done = true;
    });
  }
  return claim;
}
/** Code and drafts for the screen a returning person sees first. */
export async function prepare(uid: string) {
  const known = readBoot()?.data;
  if (!known) return;
  const { preferences, moduleConfigs } = known;
  syncCustomModules(defaultPluginRegistry, preferences.customModules ?? []);
  const on = new Set(moduleConfigs.filter((c) => c.enabled).map((c) => c.pluginId));
  const { layouts } = resolveActiveLayouts(preferences, preferences.activeSceneId ?? 'default');
  const { pathname } = location;
  const id = pathname.startsWith('/p/') ? (pathname.slice(3).split('/')[0] ?? '') : '';
  const first =
    pathname === '/' || pathname.startsWith('/scene/')
      ? [...layouts.desktop, ...layouts.tablet, ...layouts.mobile]
          .filter((w) => on.has(w.pluginId))
          .map((w) => widgetView(w.pluginId, w.widgetId)?.preload())
      : !id || on.has(id)
        ? [preloadPage(pathname)]
        : [];
  await Promise.all([claimDrafts(uid).job, ...first]);
}
/**
 * Modules open without a pause once their code is here, and so do their tips where somebody wants
 * them. Switched-off modules are never fetched.
 */
function preloadRest(ids: string[], tips: boolean) {
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saving || !navigator.onLine) return;
  const views = ids.flatMap((id) => [pageView(id), captureView(id)]).filter((v) => !!v);
  const queue = views.map((view) => view.ahead);
  // The words come last. They are small, and with them a tip also opens without a connection.
  if (tips)
    queue.push(
      Pane.ahead,
      ...ids.flatMap((id) => {
        const manifest = defaultPluginRegistry.getById(id);
        return manifest ? [() => guideAhead(manifest)] : [];
      }),
    );
  let stop = () => {};
  const next = () => {
    const load = queue.shift();
    // A part that is missing is the first of many: the line is down, or a release has come.
    if (load) stop = whenIdle(() => void load().then((here) => here && next()), 5_000);
  };
  const timer = setTimeout(next, 1_500);
  return () => {
    clearTimeout(timer);
    queue.length = 0;
    stop();
  };
}

export default function AuthenticatedWorkspace({ user }: { user: AuthUser }) {
  const { uid } = user;
  const repo = recordsOf(uid);
  const store = storeFor(uid);
  const appRouter = useRouter();
  useEffect(() => {
    if (location.hash.startsWith('#invite=') && location.pathname !== '/connections')
      void appRouter.navigate({ to: '/connections', hash: location.hash.slice(1) });
  }, [appRouter]);

  const [settled, settle] = useState(() => claimDrafts(uid).done);
  useEffect(() => {
    void claimDrafts(uid).job.then(() => settle(true));
    const stopIdle = whenIdle(() => void localIndex.bind(uid));
    const status = useShellStore.getState();
    announce.status = status.setSyncStatus;
    announce.refused = (_, changes) => {
      status.setSyncStatus('error');
      status.pushToast(
        changes.length
          ? {
              message: 'Could not save. Check your access or reload the latest version.',
              tone: 'warning',
              undoLabel: 'Try again',
              onUndo: () => repo.post(changes),
            }
          : {
              message:
                'A change made offline was refused. Your access or the record may have changed.',
              tone: 'warning',
            },
      );
    };
    announce.clashed = (mine, theirs) => {
      const { title } = (mine.data as { payload?: { title?: string } }).payload ?? {};
      status.pushToast({
        message: `Someone else changed ${title ? `“${title}”` : 'this'} at the same moment. Their version is kept.`,
        tone: 'warning',
        stay: true,
        undoLabel: 'Use mine',
        onUndo: () => {
          // Only what this person wrote comes back, on top of whatever has happened since.
          const now = repo.find(mine.path) ?? theirs;
          repo.post([{ path: mine.path, data: rebase(theirs, mine.data, now).next }]);
        },
      });
    };
    const retry = () =>
      void syncDrafts(repo, uid).catch(() => useShellStore.getState().setSyncStatus('error'));
    if (navigator.onLine) retry();
    window.addEventListener('online', retry);
    return () => {
      stopIdle();
      window.removeEventListener('online', retry);
      announce.status = () => {};
      announce.refused = () => {};
      announce.clashed = undefined;
    };
  }, [repo, uid]);

  const workspace = useWorkspace(store, user);
  const enabledIds = (workspace.data?.moduleConfigs ?? [])
    .filter((c) => c.enabled)
    .map((c) => c.pluginId)
    .join();
  const tips = workspace.data?.preferences.tips !== false;
  useEffect(
    () => (enabledIds ? preloadRest(enabledIds.split(','), tips) : undefined),
    [enabledIds, tips],
  );
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Sync direct NFC/bookmark `/scene/$sceneId` URL into activeSceneId cleanly.
  useEffect(() => {
    if (!pathname.startsWith('/scene/') || !workspace.data) return;
    const targetId = pathname.slice(7).split('/')[0] ?? '';
    if (
      targetId &&
      workspace.data.preferences.scenes?.some((scene) => scene.id === targetId) &&
      workspace.data.preferences.activeSceneId !== targetId
    ) {
      void workspace.savePreferences({ activeSceneId: targetId });
    }
    void appRouter.navigate({ to: '/', replace: true });
  }, [pathname, workspace.data?.preferences.activeSceneId]);

  // Shortcuts, tags and the share sheet bring words along, in the part of an address that never
  // reaches a server. They open the line and save nothing.
  useEffect(() => {
    if (pathname !== '/capture' || !workspace.data) return;
    const sent = new URLSearchParams(location.hash.slice(1));
    const words = ['title', 'text', 'url'].flatMap((k) => sent.get(k)?.trim() || []);
    const module = sent.get('to') ?? '';
    void appRouter.navigate({ to: '/', replace: true });
    const shell = useShellStore.getState();
    if (words.length) shell.captureWords([...new Set(words)].join(' ').slice(0, 2_000));
    else shell.setQuickCaptureOpen(true, module);
  }, [pathname, !!workspace.data, appRouter]);

  // Suggestions that run on this device. They offer something and never write by themselves.
  useEffect(() => {
    const data = workspace.data;
    if (!data) return;
    const { preferences, moduleConfigs } = data;
    const on = new Set(moduleConfigs.filter((c) => c.enabled).map((c) => c.pluginId));
    const rules = rulesInReach(rulesFor(preferences.automations), on);
    return subscribeCoreEvents((event) => {
      const shell = useShellStore.getState();
      for (const { id, name, action } of evaluateAutomations(rules, event)) {
        const show = (body: string, ctaLabel: string, onAction: () => void, title = name) =>
          shell.setAutomationBanner({ id, title, body, ctaLabel, onAction });
        if (action.type === 'suggest_low_battery')
          show(action.message, 'Turn on Low-Battery Mode', () => shell.setLowBattery(true));
        else if (action.type === 'prompt_capture')
          show(action.message, 'Capture now', () => {
            if (action.words) shell.captureWords(fill(action.words, event.data));
            else shell.setQuickCaptureOpen(true, action.targetPlugin, draftOf(event));
          });
        else if (action.type === 'suggest_scene') {
          const scenes = preferences.scenes ?? [];
          const saved = scenes.some((s) => s.id === action.sceneId);
          const template = BUILTIN_SCENE_TEMPLATES.find((t) => t.id === action.sceneId);
          if (!saved && !template) continue;
          show(action.message, saved ? 'Switch scene' : 'Create this scene', () => {
            const made =
              template && buildSceneFromTemplate(template, defaultPluginRegistry, [...on]);
            void workspace.savePreferences({
              activeSceneId: action.sceneId,
              ...(saved || !made ? {} : { scenes: [...scenes, made] }),
            });
            void appRouter.navigate({ to: '/' });
          });
        } else if (action.type === 'show_calm_card')
          show(
            action.body,
            'Open',
            () => {
              const { pluginId, itemId, root } = event;
              const own = itemId && action.ctaRoute === `/p/${pluginId}`;
              const circle = root?.startsWith('circles/') ? root.slice(8) : undefined;
              if (own) appRouter.history.push(addressOf({ circle }, pluginId ?? '', itemId, ''));
              else if (action.ctaRoute) void appRouter.navigate({ to: action.ctaRoute });
            },
            action.title,
          );
      }
    });
  }, [workspace.data?.preferences, workspace.data?.moduleConfigs, appRouter]);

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
  useThemeSync(
    themeMode,
    accent,
    surfaceStyle,
    density,
    fontScale,
    serifHeadings,
    prefs,
    workspace.data?.profile.timezone,
    !!workspace.data?.profile.onboardingCompleted,
  );
  useKeptPrints(prefs?.artStyle ?? firstStyle, prefs && (prefs.artWorld ?? firstWorld));

  if (workspace.failed)
    return (
      <main className="page">
        <h1>Couldn’t open your space</h1>
        <Problem retry={() => void workspace.refetch()}>
          Check your connection and try again.
        </Problem>
      </main>
    );
  if (!workspace.data || !settled) return <Waiting />;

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
    const nextMode = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    void workspace.savePreferences({ themeMode: nextMode });
  };

  const renderRouteView = (session: Session, pathname: string) => {
    if (pathname === '/river') {
      return <River waiting={<PageSkeleton />} />;
    }
    if (pathname === '/forge') {
      return (
        <ForgeStudio
          waiting={<PageSkeleton />}
          preferences={preferences}
          onSavePreferences={(patch) => workspace.savePreferences(patch)}
          onEnableCustomModule={async (def) => {
            await workspace.enableCustomModule(def);
          }}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/rituals') {
      return <Rituals waiting={<PageSkeleton />} />;
    }
    if (pathname === '/connections') return <Connections waiting={<PageSkeleton />} />;
    if (pathname === '/plugins') {
      return (
        <PluginManager
          waiting={<PageSkeleton />}
          moduleConfigs={moduleConfigs}
          preferences={preferences}
          onTogglePlugin={async (args) => {
            // A module that is off keeps no listener open, not even for coming back quickly.
            if (!args.enabled) repo.quiet(`users/${uid}/`);
            await workspace.togglePlugin(args);
          }}
          onReorderPlugins={(ids) => workspace.reorderPlugins(ids)}
          onUpdatePinnedTabs={(tabs) => workspace.savePreferences({ mobilePinnedTabs: tabs })}
          onOpenForge={() => navigate('/forge')}
        />
      );
    }

    if (pathname === '/settings' || pathname.startsWith('/settings/')) {
      const initialTab = pathname.startsWith('/settings/')
        ? pathname.slice(10).split('/')[0]
        : undefined;
      return (
        <Settings
          waiting={<PageSkeleton />}
          auth={account}
          store={store}
          user={user}
          profile={profile}
          preferences={preferences}
          initialTab={initialTab}
          onSaveProfile={(patch) => workspace.saveProfile(patch)}
          onSavePreferences={(patch) => workspace.savePreferences(patch)}
          onWorkspaceRestored={async () => {
            repo.refresh();
            await localIndex.clear(uid);
            await workspace.invalidate();
          }}
        />
      );
    }

    if (pathname.startsWith('/p/')) {
      const pluginId = pathname.slice(3).split('/')[0] ?? '';
      const cfg = session.configs.find((c) => c.pluginId === pluginId);
      const PluginView = cfg?.enabled ? pageView(pluginId) : null;
      if (PluginView) {
        return (
          <>
            <Missing pluginId={pluginId} />
            <PluginView
              waiting={
                <PageSkeleton
                  shape={
                    pluginId === 'notes' ? 'reading' : pluginId === 'money' ? 'ledger' : 'page'
                  }
                />
              }
              context={session.context(pluginId)}
            />
            <Unreadable records={session.broken[pluginId] ?? []} />
          </>
        );
      }
      return (
        <Empty motif="lantern">
          {!session.mine ? (
            <>
              <h1>Unavailable in this space</h1>
              <p>Check the selected space and your access to this module.</p>
              <Action onClick={() => navigate('/')}>Back to dashboard</Action>
            </>
          ) : (
            <>
              <h1>This module is off</h1>
              <p>Your records stay safe. Turn the module back on to see them.</p>
              <Action tone="primary" onClick={() => navigate('/plugins')}>
                Choose modules
              </Action>
            </>
          )}
        </Empty>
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
          repo={repo}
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
            <>
              <AppShell
                currentPath={pathname}
                profile={profile}
                preferences={preferences}
                moduleConfigs={session.configs}
                onNavigate={navigate}
                onToggleTheme={handleToggleTheme}
                onIntent={(path) => void preloadPage(path)}
              >
                {(path) => <SafeView label="this view">{renderRouteView(session, path)}</SafeView>}
              </AppShell>
              <Outlet />
            </>
          )}
        </Spaces>
      </LazyMotion>
    </MotionConfig>
  );
}
