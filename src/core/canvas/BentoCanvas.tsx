import { backupDue, remindLater } from '@core/backup/reminder';
import { useSpace } from '@core/connections/Spaces';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { SpaceContext } from '@core/plugins/types';
import {
  BUILTIN_SCENE_TEMPLATES,
  buildSceneFromTemplate,
  resolveActiveLayouts,
} from '@core/scenes/scenes';
import { useShellStore } from '@core/state/shellStore';
import { Movable, Sort } from '@core/ui/Sort';
import { Sheet } from '@core/ui/Surface';
import * as Dialog from '@radix-ui/react-dialog';
import { formatLocalDate, getTodayLocalDate } from '@shared/dates/localDate';
import type {
  BentoWidgetPlacement,
  ModuleConfig,
  SceneDefinition,
  UserPreferences,
  UserProfile,
  ViewportLayouts,
  WidgetSize,
} from '@shared/schemas/base';
import {
  ArrowDown,
  ArrowUp,
  BatteryLow,
  Check,
  LayoutGrid,
  Mail,
  Plus,
  Settings2,
  SlidersHorizontal,
  Sparkles,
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
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<unknown>;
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
  onSavePreferences,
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

  const activeSceneId = preferences.activeSceneId ?? 'default';
  const { scene: activeScene, layouts: activeLayouts } = resolveActiveLayouts(
    preferences,
    activeSceneId,
  );
  const placements = activeLayouts[device as keyof ViewportLayouts];
  const customizeCanvas = useShellStore((s) => s.customizeCanvas);
  const setCustomizeCanvas = useShellStore((s) => s.setCustomizeCanvas);
  const lowBattery = useShellStore((s) => s.lowBattery);
  const setLowBattery = useShellStore((s) => s.setLowBattery);
  const pushToast = useShellStore((s) => s.pushToast);

  const [addWidgetOpen, setAddWidgetOpen] = useState(false);
  const [sceneSheetOpen, setSceneSheetOpen] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');
  const [configTarget, setConfigTarget] = useState<BentoWidgetPlacement | null>(null);
  const [widgetLabel, setWidgetLabel] = useState('');
  const [widgetFilter, setWidgetFilter] = useState('');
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

  // Proactively detect any unlocked Time Capsule waiting in Notes!
  const unlockedCapsules = useMemo(() => {
    const notes = session.records.notes ?? [];
    const now = Date.now();
    return notes.filter((n) => {
      const cap = (n as { payload?: { capsule?: { unlockAt: number; opened: boolean } } }).payload
        ?.capsule;
      return !n.deletedAt && cap && !cap.opened && cap.unlockAt <= now;
    });
  }, [session.records.notes]);

  const todayStr = getTodayLocalDate(profile.timezone);
  const formattedToday = formatLocalDate(todayStr, undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const commitDevicePlacements = async (nextList: BentoWidgetPlacement[]) => {
    const normalized = nextList.map((item, idx) => ({ ...item, order: idx }));
    const nextLayouts: ViewportLayouts = {
      ...activeLayouts,
      [device]: normalized,
    };
    if (activeScene) {
      const nextScenes = (preferences.scenes ?? []).map((s) =>
        s.id === activeScene.id ? { ...s, layouts: nextLayouts } : s,
      );
      await onSavePreferences({ scenes: nextScenes });
    } else {
      await onUpdateLayouts(nextLayouts);
    }
  };

  const handleMove = async (index: number, direction: number) => {
    const target = index + direction;
    if (target < 0 || target >= visiblePlacements.length) return;
    const copy = [...visiblePlacements];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    const hidden = placements.filter((p) => !enabledPluginIds.has(p.pluginId));
    await commitDevicePlacements([...copy, ...hidden]);
  };

  const handleResize = async (instanceId: string, nextSize: WidgetSize) => {
    const next = placements.map((item) =>
      item.instanceId === instanceId ? { ...item, size: nextSize } : item,
    );
    await commitDevicePlacements(next);
  };

  const handleSaveWidgetConfig = async () => {
    if (!configTarget) return;
    const next = placements.map((item) =>
      item.instanceId === configTarget.instanceId
        ? {
            ...item,
            config: {
              ...(item.config ?? {}),
              label: widgetLabel.trim() || undefined,
              filter: widgetFilter.trim() || undefined,
            },
          }
        : item,
    );
    await commitDevicePlacements(next);
    setConfigTarget(null);
    pushToast({ message: 'Widget preferences saved' });
  };

  const handleRemove = async (instanceId: string) => {
    const previousLayouts = activeLayouts;
    const next = placements.filter((item) => item.instanceId !== instanceId);
    await commitDevicePlacements(next);
    pushToast({
      message: 'Widget removed from canvas',
      undoLabel: 'Undo',
      onUndo: () => {
        if (activeScene) {
          void onSavePreferences({
            scenes: (preferences.scenes ?? []).map((s) =>
              s.id === activeScene.id ? { ...s, layouts: previousLayouts } : s,
            ),
          });
        } else {
          void onUpdateLayouts(previousLayouts);
        }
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
    await commitDevicePlacements([...placements, instance]);
    setAddWidgetOpen(false);
    pushToast({ message: 'Widget added to Bento canvas' });
  };

  const switchScene = async (sceneId: string) => {
    await onSavePreferences({ activeSceneId: sceneId });
    const chosen = (preferences.scenes ?? []).find((s) => s.id === sceneId);
    if (chosen?.lowBattery !== undefined) setLowBattery(chosen.lowBattery);
  };

  const addPresetScene = async (templateId: string) => {
    const tpl = BUILTIN_SCENE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const existing = preferences.scenes ?? [];
    if (existing.some((s) => s.id === tpl.id)) {
      await switchScene(tpl.id);
      setSceneSheetOpen(false);
      return;
    }
    const created = buildSceneFromTemplate(tpl, defaultPluginRegistry, [...enabledPluginIds]);
    await onSavePreferences({
      scenes: [...existing, created],
      activeSceneId: created.id,
    });
    setSceneSheetOpen(false);
    pushToast({ message: `Switched to ${created.name}` });
  };

  const saveCurrentAsScene = async () => {
    const name = newSceneName.trim();
    if (!name) return;
    const id = `scene-${Date.now()}`;
    const created: SceneDefinition = {
      id,
      name,
      description: 'Custom scene',
      layouts: activeLayouts,
    };
    await onSavePreferences({
      scenes: [...(preferences.scenes ?? []), created],
      activeSceneId: id,
    });
    setNewSceneName('');
    setSceneSheetOpen(false);
    pushToast({ message: `Saved scene “${name}”` });
  };

  const scenes = preferences.scenes ?? [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p
            className="text-xs font-medium uppercase tracking-wider tabular-nums"
            style={{ color: 'var(--text-muted)' }}
          >
            {formattedToday} · {profile.timezone}
            {activeScene ? ` · ${activeScene.name}` : ''}
          </p>
          <h1
            className="mt-1 text-2xl font-medium sm:text-3xl"
            style={{ color: 'var(--text-primary)' }}
          >
            {session.mine ? `Welcome back, ${profile.displayName}` : session.space.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {session.mine && (scenes.length > 0 || customizeCanvas) && (
            <button type="button" onClick={() => setSceneSheetOpen(true)} className="action tonal">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {activeScene ? activeScene.name : 'Scenes'}
            </button>
          )}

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

      {/* Scene switcher pills when the user has crafted scenes */}
      {session.mine && scenes.length > 0 && (
        <fieldset className="chips m-0 border-0 p-0">
          <legend className="sr-only">Context scenes</legend>
          <button
            type="button"
            className="action"
            aria-pressed={activeSceneId === 'default'}
            onClick={() => void switchScene('default')}
          >
            All widgets
          </button>
          {scenes.map((sc) => (
            <button
              key={sc.id}
              type="button"
              className="action"
              aria-pressed={activeSceneId === sc.id}
              onClick={() => void switchScene(sc.id)}
            >
              {sc.name}
            </button>
          ))}
        </fieldset>
      )}

      {/* Energy-Adaptive Low-Battery Mode banner */}
      {lowBattery && (
        <section
          aria-label="Low-Battery Mode"
          className="line rounded-[var(--radius-md)] border px-4 py-3 text-xs"
          style={{
            backgroundColor: 'var(--status-warning-bg)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--status-warning)',
          }}
        >
          <BatteryLow size={16} aria-hidden="true" />
          <span className="grow">
            <strong>Low-Battery Mode is active.</strong> Habits show gentle minimum-viable targets
            and non-urgent noise steps back.
          </span>
          <button type="button" className="action" onClick={() => setLowBattery(false)}>
            Restore full day
          </button>
        </section>
      )}

      {/* Proactive Unlocked Time Capsule alert */}
      {unlockedCapsules.length > 0 && (
        <section aria-label="Unlocked time capsule" className="line scope">
          <Mail size={16} aria-hidden="true" />
          <span className="grow">
            A sealed letter is ready to open:{' '}
            <strong>
              {(unlockedCapsules[0] as { payload?: { title?: string } }).payload?.title ??
                'Time capsule'}
            </strong>
          </span>
          <button
            type="button"
            className="action primary"
            onClick={() => onNavigate(`/p/notes/item/${unlockedCapsules[0]?.id}`)}
          >
            Open letter
          </button>
        </section>
      )}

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
            className="action ghost"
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
              to capture or jump anywhere, and craft <strong>Scenes</strong> when you customize.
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
                          aria-label={`Configure ${widgetDef.title}`}
                          onClick={() => {
                            setConfigTarget(placement);
                            setWidgetLabel(String(placement.config?.label ?? ''));
                            setWidgetFilter(String(placement.config?.filter ?? ''));
                          }}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemove(placement.instanceId)}
                          aria-label={`Remove ${widgetDef.title}`}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded"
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
                      config={placement.config ?? {}}
                    />
                  </Suspense>
                </Movable>
              );
            })}
          </Sort>
        </section>
      )}

      {/* Add Widget Dialog */}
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

      {/* Context Modes / Scenes Sheet */}
      {sceneSheetOpen && (
        <Sheet title="Context Modes (Scenes)" close={() => setSceneSheetOpen(false)}>
          <p className="quiet">
            Switch your dashboard posture in one tap — Morning Sanctuary, Deep Work, Travel Mode, or
            your own custom layouts.
          </p>
          <span className="eyebrow">Ready-made scenes</span>
          <div className="stack tight">
            {BUILTIN_SCENE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="list-button rule"
                onClick={() => void addPresetScene(tpl.id)}
              >
                <span className="grow">
                  <strong>{tpl.name}</strong>
                  <span className="block quiet">{tpl.description}</span>
                </span>
                <span className="pill accent">Use</span>
              </button>
            ))}
          </div>
          <hr />
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              void saveCurrentAsScene();
            }}
          >
            <input
              className="input grow"
              aria-label="New scene name"
              placeholder="Save current canvas as…"
              maxLength={40}
              value={newSceneName}
              onChange={(e) => setNewSceneName(e.target.value)}
            />
            <button type="submit" className="action primary" disabled={!newSceneName.trim()}>
              Save scene
            </button>
          </form>
        </Sheet>
      )}

      {/* Per-Widget Instance Configuration Sheet */}
      {configTarget && (
        <Sheet title="Widget preferences" close={() => setConfigTarget(null)}>
          <label className="field">
            Custom heading (optional)
            <input
              maxLength={48}
              placeholder="Morning Ritual, Tokyo Wallet…"
              value={widgetLabel}
              onChange={(e) => setWidgetLabel(e.target.value)}
            />
          </label>
          <label className="field">
            Filter by anchor, tag, or wallet (optional)
            <input
              maxLength={40}
              placeholder="Morning, #work, Everyday…"
              value={widgetFilter}
              onChange={(e) => setWidgetFilter(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="action primary"
            onClick={() => void handleSaveWidgetConfig()}
          >
            Save widget settings
          </button>
        </Sheet>
      )}
    </div>
  );
}
