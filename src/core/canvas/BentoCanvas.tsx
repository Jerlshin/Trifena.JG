import { backupDue, remindLater } from '@core/backup/reminder';
import { useSpace } from '@core/connections/Spaces';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { SpaceContext } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { Movable, Sort } from '@core/ui/Sort';
import * as Dialog from '@radix-ui/react-dialog';
import { formatLocalDate, getTodayLocalDate } from '@shared/dates/localDate';
import type {
  BentoWidgetPlacement,
  ModuleConfig,
  UserPreferences,
  UserProfile,
  ViewportLayouts,
  WidgetSize,
} from '@shared/schemas/base';
import {
  ArrowDown,
  ArrowUp,
  Check,
  LayoutGrid,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';

interface BentoCanvasProps {
  profile: UserProfile;
  preferences: UserPreferences;
  moduleConfigs: ModuleConfig[];
  context: SpaceContext;
  onUpdateLayouts: (next: ViewportLayouts) => Promise<unknown>;
  onDismissChecklist: () => Promise<unknown>;
  onNavigate: (path: string) => void;
}

const widgetLazyCache = new Map<string, ReturnType<typeof lazy>>();

function getLazyWidget(pluginId: string, widgetId: string) {
  const key = `${pluginId}:${widgetId}`;
  const cached = widgetLazyCache.get(key);
  if (cached) return cached;
  const manifest = defaultPluginRegistry.getById(pluginId);
  const def = manifest?.dashboardWidgets.find((w) => w.widgetId === widgetId);
  if (!def) return null;
  const Component = lazy(def.lazyComponent);
  widgetLazyCache.set(key, Component);
  return Component;
}

function spanClasses(size: WidgetSize): string {
  switch (size) {
    case '1x1':
      return 'col-span-1';
    case '2x1':
      return 'col-span-1 sm:col-span-2';
    case '2x2':
      return 'col-span-1 sm:col-span-2 row-span-2';
    case '4x1':
      return 'col-span-1 sm:col-span-2 lg:col-span-4';
    case '4x2':
      return 'col-span-1 sm:col-span-2 lg:col-span-4 row-span-2';
  }
}

export function BentoCanvas({
  profile,
  preferences,
  moduleConfigs,
  onUpdateLayouts,
  onDismissChecklist,
  onNavigate,
}: BentoCanvasProps) {
  const session = useSpace();
  const viewport = () =>
    window.innerWidth < 768 ? 'mobile' : window.innerWidth < 1024 ? 'tablet' : 'desktop';
  const [device, setDevice] = useState<string>(viewport);
  useEffect(() => {
    const resize = () => setDevice(viewport());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const placements = preferences.bentoLayouts[device as keyof ViewportLayouts];
  const customizeCanvas = useShellStore((s) => s.customizeCanvas);
  const setCustomizeCanvas = useShellStore((s) => s.setCustomizeCanvas);
  const pushToast = useShellStore((s) => s.pushToast);
  const [addWidgetOpen, setAddWidgetOpen] = useState(false);
  const [due, remind] = useState(() => backupDue(preferences, profile));

  const enabledPluginIds = useMemo(
    () => new Set(moduleConfigs.filter((c) => c.enabled).map((c) => c.pluginId)),
    [moduleConfigs],
  );

  // Strict zero-bloat invariant: disabled plugins render 0 widgets on the canvas!
  const visiblePlacements = useMemo(
    () =>
      [...placements]
        .filter((item) => enabledPluginIds.has(item.pluginId))
        .sort((a, b) => a.order - b.order),
    [placements, enabledPluginIds],
  );

  const availableWidgets = useMemo(
    () => defaultPluginRegistry.getAvailableWidgets(moduleConfigs),
    [moduleConfigs],
  );

  const todayStr = getTodayLocalDate(profile.timezone);
  const formattedToday = formatLocalDate(todayStr, undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const commitDesktopPlacements = async (nextDesktop: BentoWidgetPlacement[]) => {
    const normalized = nextDesktop.map((item, idx) => ({ ...item, order: idx }));
    const nextLayouts: ViewportLayouts = {
      ...preferences.bentoLayouts,
      [device]: normalized,
    };
    await onUpdateLayouts(nextLayouts);
  };

  const handleMove = async (index: number, direction: number) => {
    const target = index + direction;
    if (target < 0 || target >= visiblePlacements.length) return;
    const copy = [...visiblePlacements];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    const hidden = placements.filter((p) => !enabledPluginIds.has(p.pluginId));
    await commitDesktopPlacements([...copy, ...hidden]);
  };

  const handleResize = async (instanceId: string, nextSize: WidgetSize) => {
    const nextDesktop = placements.map((item) =>
      item.instanceId === instanceId ? { ...item, size: nextSize } : item,
    );
    await commitDesktopPlacements(nextDesktop);
  };

  const handleRemove = async (instanceId: string) => {
    const previous = preferences.bentoLayouts;
    const nextDesktop = placements.filter((item) => item.instanceId !== instanceId);
    await commitDesktopPlacements(nextDesktop);
    pushToast({
      message: 'Widget removed from canvas',
      undoLabel: 'Undo',
      onUndo: () => {
        void onUpdateLayouts(previous);
      },
    });
  };

  const handleAddWidget = async (pluginId: string, widgetId: string, defaultSize: WidgetSize) => {
    const instance: BentoWidgetPlacement = {
      instanceId: `${pluginId}:${widgetId}:${Date.now()}`,
      pluginId,
      widgetId,
      size: defaultSize,
      order: placements.length,
    };
    await commitDesktopPlacements([...placements, instance]);
    setAddWidgetOpen(false);
    pushToast({ message: 'Widget added to Bento canvas' });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p
            className="text-xs font-medium uppercase tracking-wider tabular-nums"
            style={{ color: 'var(--text-muted)' }}
          >
            {formattedToday} · {profile.timezone}
          </p>
          <h1
            className="mt-1 text-2xl font-medium sm:text-3xl"
            style={{ color: 'var(--text-primary)' }}
          >
            {session.mine ? `Welcome back, ${profile.displayName}` : session.space.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCustomizeCanvas(!customizeCanvas)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-3.5 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: customizeCanvas ? 'var(--accent)' : 'var(--bg-surface)',
              borderColor: customizeCanvas ? 'var(--accent)' : 'var(--border-subtle)',
              color: customizeCanvas ? 'var(--text-on-accent)' : 'var(--text-primary)',
            }}
          >
            {customizeCanvas ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Done customizing
              </>
            ) : (
              <>
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Customize canvas
              </>
            )}
          </button>

          {customizeCanvas && (
            <button
              type="button"
              onClick={() => setAddWidgetOpen(true)}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border px-3.5 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add widget
            </button>
          )}
        </div>
      </header>

      <div className="line quiet">
        <button type="button" className="action" onClick={() => onNavigate('/connections')}>
          {session.members.length
            ? `Connections · ${session.members.length} ${session.members.length === 1 ? 'circle' : 'circles'}`
            : 'Connect with someone'}
        </button>
        <span>{session.space.title}</span>
      </div>
      {session.mine && due !== null && (
        <section aria-label="Backup reminder" className="line scope">
          <span className="grow">
            {preferences.lastBackupExportedAt
              ? `Your last backup was ${due} days ago.`
              : 'You have not made a backup yet.'}{' '}
            It takes one tap.
          </span>
          <button type="button" className="action" onClick={() => onNavigate('/settings')}>
            Back up
          </button>
          <button
            type="button"
            className="action"
            onClick={() => {
              remindLater();
              remind(null);
            }}
          >
            Later
          </button>
        </section>
      )}
      {session.mine && !profile.onboardingChecklistDismissed && (
        <section
          aria-label="Getting started guide"
          className="surface-card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"
        >
          <div className="space-y-1">
            <h2 className="text-base font-medium" style={{ color: 'var(--text-primary)' }}>
              Your space is ready
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Turn modules on or off in <strong>Plugins</strong>, press{' '}
              <kbd
                className="rounded border px-1.5 py-0.5 text-[11px]"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                ⌘K
              </kbd>{' '}
              to find anything, and keep a backup from <strong>Settings</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/plugins')}
              className="min-h-10 cursor-pointer rounded-[var(--radius-md)] px-3.5 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Manage plugins
            </button>
            <button
              type="button"
              onClick={() => void onDismissChecklist()}
              aria-label="Dismiss getting started guide"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[var(--radius-md)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {visiblePlacements.length === 0 ? (
        <section className="surface-card flex flex-col items-center justify-center px-6 py-16 text-center">
          <span
            className="flex h-12 w-12 items-center justify-center rounded-full"
            style={{ backgroundColor: 'var(--bg-surface-subtle)', color: 'var(--text-muted)' }}
          >
            <LayoutGrid className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-xl font-medium">A quiet, open canvas</h2>
          <p className="mt-2 max-w-md text-sm" style={{ color: 'var(--text-secondary)' }}>
            {enabledPluginIds.size === 0
              ? 'No modules are enabled yet. Enable only the plugins that serve your daily rhythm.'
              : 'Your enabled plugins are ready—add their widgets to build your Bento view.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {enabledPluginIds.size === 0 ? (
              <button
                type="button"
                onClick={() => onNavigate('/plugins')}
                className="min-h-11 cursor-pointer rounded-[var(--radius-md)] px-4 text-sm font-semibold"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                Enable plugins
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAddWidgetOpen(true)}
                className="min-h-11 cursor-pointer rounded-[var(--radius-md)] px-4 text-sm font-semibold"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                Add your first widget
              </button>
            )}
          </div>
        </section>
      ) : (
        <section
          aria-label="Bento dashboard widgets"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <Sort
            ids={visiblePlacements.map((p) => p.instanceId)}
            drop={(from, to) => void handleMove(from, to - from)}
          >
            {visiblePlacements.map((placement, index) => {
              const manifest = defaultPluginRegistry.getById(placement.pluginId);
              const widgetDef = manifest?.dashboardWidgets.find(
                (w) => w.widgetId === placement.widgetId,
              );
              const LazyWidget = getLazyWidget(placement.pluginId, placement.widgetId);
              if (!manifest || !widgetDef || !LazyWidget) return null;

              return (
                <Movable
                  enabled={customizeCanvas}
                  id={placement.instanceId}
                  label={widgetDef.title}
                  key={placement.instanceId}
                  className={`surface-card flex flex-col justify-between p-5 ${spanClasses(placement.size)}`}
                >
                  {customizeCanvas && (
                    <div
                      className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2.5"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleMove(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move ${widgetDef.title} earlier`}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border disabled:opacity-40"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleMove(index, 1)}
                          disabled={index === visiblePlacements.length - 1}
                          aria-label={`Move ${widgetDef.title} later`}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border disabled:opacity-40"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {widgetDef.supportedSizes.map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => void handleResize(placement.instanceId, sz)}
                            className="h-7 cursor-pointer rounded px-2 text-[11px] font-medium tabular-nums"
                            style={{
                              backgroundColor:
                                placement.size === sz
                                  ? 'var(--accent-soft)'
                                  : 'var(--bg-surface-subtle)',
                              color:
                                placement.size === sz ? 'var(--accent)' : 'var(--text-secondary)',
                            }}
                          >
                            {sz}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => void handleRemove(placement.instanceId)}
                          aria-label={`Remove ${widgetDef.title}`}
                          className="ml-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded"
                          style={{ color: 'var(--status-danger)' }}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}

                  <Suspense
                    fallback={
                      <div
                        className="h-28 rounded-[var(--radius-md)]"
                        style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
                      />
                    }
                  >
                    <LazyWidget
                      context={session.context(placement.pluginId)}
                      size={placement.size}
                      config={{}}
                    />
                  </Suspense>
                </Movable>
              );
            })}
          </Sort>
        </section>
      )}

      <Dialog.Root open={addWidgetOpen} onOpenChange={setAddWidgetOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px]" />
          <Dialog.Content className="surface-float fixed top-1/2 left-1/2 z-50 w-[min(92vw,480px)] -translate-x-1/2 -translate-y-1/2 p-6">
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-medium">Add Bento Widget</Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close widget picker"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Description className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Only widgets from currently enabled plugins appear here.
            </Dialog.Description>

            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {availableWidgets.length === 0 ? (
                <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                  Enable a plugin first to add its dashboard widgets.
                </p>
              ) : (
                availableWidgets.map(({ plugin, widget }) => (
                  <button
                    key={`${plugin.id}:${widget.widgetId}`}
                    type="button"
                    onClick={() =>
                      void handleAddWidget(plugin.id, widget.widgetId, widget.defaultSize)
                    }
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-md)] border p-3 text-left transition-colors hover:opacity-90"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div>
                      <p className="text-sm font-semibold">{widget.title}</p>
                      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {plugin.displayName} · {widget.description}
                      </p>
                    </div>
                    <Plus className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                  </button>
                ))
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
