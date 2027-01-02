import { backupDue, remindLater } from '@core/backup/reminder';
import { useSpace } from '@core/connections/Spaces';
import { Tip } from '@core/guide/Tip';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { SpaceContext } from '@core/plugins/types';
import { widgetView } from '@core/plugins/views';
import { SafeView } from '@core/recovery/Recovery';
import {
  BUILTIN_SCENE_TEMPLATES,
  buildSceneFromTemplate,
  resolveActiveLayouts,
} from '@core/scenes/scenes';
import { useShellStore } from '@core/state/shellStore';
import { daylight, firstWorld } from '@core/theme/useTheme';
import { Movable, Sort } from '@core/ui/Sort';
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
  Mail,
  Plus,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Ornaments } from '../../design-system/Ornaments';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Print, printOf } from '../../design-system/Print';
import { Empty, Sheet } from '../../design-system/Surface';
import { blessingFor, lightNames } from './blessings';
import { homeOrder } from './order';
import { standingOf } from './quiet';
import { type Seed, Seeds } from './Seeds';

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
  const { scene: activeScene, layouts } = resolveActiveLayouts(preferences, activeSceneId);
  const activeLayouts = useMemo(() => {
    if (activeScene) return layouts;
    return {
      desktop: homeOrder(layouts.desktop, profile.starterPresetId),
      tablet: homeOrder(layouts.tablet, profile.starterPresetId),
      mobile: homeOrder(layouts.mobile, profile.starterPresetId),
    };
  }, [layouts, activeScene, profile.starterPresetId]);
  const placements = activeLayouts[device as keyof ViewportLayouts];
  const customizeCanvas = useShellStore((s) => s.customizeCanvas);
  const setCustomizeCanvas = useShellStore((s) => s.setCustomizeCanvas);
  const lowBattery = useShellStore((s) => s.lowBattery);
  const setLowBattery = useShellStore((s) => s.setLowBattery);
  const pushToast = useShellStore((s) => s.pushToast);

  const [addWidgetOpen, setAddWidgetOpen] = useState(false);
  const sceneSheetOpen = useShellStore((s) => s.scenesOpen);
  const setSceneSheetOpen = useShellStore((s) => s.setScenesOpen);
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

  // What cannot say anything yet waits with the seeds. While someone arranges, everything is here.
  const [late, wait] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => wait(true), 2500);
    return () => window.clearTimeout(timer);
  }, []);
  const standings = visiblePlacements.map((p) => {
    const manifest = defaultPluginRegistry.getById(p.pluginId);
    return manifest ? standingOf(p, manifest, session) : 'quiet';
  });
  const isSky = (p: BentoWidgetPlacement) =>
    !!defaultPluginRegistry
      .getById(p.pluginId)
      ?.dashboardWidgets.some((w) => w.widgetId === p.widgetId && w.sky);
  // The verse of the day opens Home from the sky, whether or not one was kept already.
  const verse = customizeCanvas ? undefined : visiblePlacements.find(isSky);
  const shown = visiblePlacements.filter(
    (p, i) =>
      customizeCanvas ||
      (p !== verse && (standings[i] === 'open' || (standings[i] === 'unknown' && late))),
  );
  const seeds = visiblePlacements.flatMap((p, i): Seed[] => {
    const manifest = defaultPluginRegistry.getById(p.pluginId);
    if (customizeCanvas || !manifest || standings[i] !== 'quiet') return [];
    if (visiblePlacements.findIndex((o) => o.pluginId === p.pluginId) !== i) return [];
    // The words in the sky offer this one themselves.
    if (p.pluginId === verse?.pluginId) return [];
    const may = !session.context(p.pluginId).readOnly;
    return [
      {
        id: p.pluginId,
        name:
          p.pluginId === 'home'
            ? 'Upkeep'
            : (manifest.displayName.split(/ & |, /)[0] ?? manifest.displayName),
        icon: manifest.icon,
        first: (may && manifest.quickCaptureAction?.label) || 'Look inside',
      },
    ];
  });
  // A room that stood among the seeds a moment ago opens on the canvas.
  const planted = useRef(new Set<string>());
  const awaited = useRef('');
  for (const { id } of seeds) planted.current.add(id);
  const blooming = shown.find((p) => p.pluginId === awaited.current)?.instanceId;
  useEffect(() => {
    if (!blooming) return;
    awaited.current = '';
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .querySelector(`[data-instance="${CSS.escape(blooming)}"]`)
      ?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
  }, [blooming]);
  function plant(id: string) {
    const manifest = defaultPluginRegistry.getById(id);
    awaited.current = id;
    if (manifest?.quickCaptureAction && !session.context(id).readOnly)
      useShellStore.getState().setQuickCaptureOpen(true, id);
    else onNavigate(`/p/${id}`);
  }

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

  const light = daylight(
    preferences.themeMode,
    matchMedia('(prefers-color-scheme: dark)').matches,
    profile.timezone,
    undefined,
    preferences.lightHours,
  );
  const blessing = blessingFor(todayStr, light);

  const commitDevicePlacements = (nextList: BentoWidgetPlacement[]) => {
    const normalized = nextList.map((item, idx) => ({ ...item, order: idx }));
    const nextLayouts: ViewportLayouts = {
      ...layouts,
      [device]: normalized,
    };
    if (activeScene) {
      const nextScenes = (preferences.scenes ?? []).map((s) =>
        s.id === activeScene.id ? { ...s, layouts: nextLayouts } : s,
      );
      void onSavePreferences({ scenes: nextScenes });
    } else {
      void onUpdateLayouts(nextLayouts);
    }
  };

  const handleMove = (index: number, direction: number) => {
    const target = index + direction;
    if (target < 0 || target >= visiblePlacements.length) return;
    const copy = [...visiblePlacements];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    const hidden = placements.filter((p) => !enabledPluginIds.has(p.pluginId));
    commitDevicePlacements([...copy, ...hidden]);
  };

  const handleResize = (instanceId: string, nextSize: WidgetSize) => {
    const next = placements.map((item) =>
      item.instanceId === instanceId ? { ...item, size: nextSize } : item,
    );
    commitDevicePlacements(next);
  };

  const handleSaveWidgetConfig = () => {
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
    commitDevicePlacements(next);
    setConfigTarget(null);
    pushToast({ message: 'Widget preferences saved' });
  };

  const handleRemove = (instanceId: string) => {
    const previousLayouts = layouts;
    const next = placements.filter((item) => item.instanceId !== instanceId);
    commitDevicePlacements(next);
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

  const handleAddWidget = (pluginId: string, widgetId: string, defaultSize: WidgetSize) => {
    const instance: BentoWidgetPlacement = {
      instanceId: `${pluginId}:${widgetId}:${Date.now()}`,
      pluginId,
      widgetId,
      size: defaultSize,
      order: placements.length,
    };
    commitDevicePlacements([...placements, instance]);
    setAddWidgetOpen(false);
    pushToast({ message: 'Widget added' });
  };

  const switchScene = (sceneId: string) => {
    void onSavePreferences({ activeSceneId: sceneId });
    const chosen = (preferences.scenes ?? []).find((s) => s.id === sceneId);
    if (chosen?.lowBattery !== undefined) setLowBattery(chosen.lowBattery);
  };

  const addPresetScene = (templateId: string) => {
    const tpl = BUILTIN_SCENE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const existing = preferences.scenes ?? [];
    if (existing.some((s) => s.id === tpl.id)) {
      switchScene(tpl.id);
      setSceneSheetOpen(false);
      return;
    }
    const created = buildSceneFromTemplate(tpl, defaultPluginRegistry, [...enabledPluginIds]);
    void onSavePreferences({
      scenes: [...existing, created],
      activeSceneId: created.id,
    });
    setSceneSheetOpen(false);
    pushToast({ message: `Switched to ${created.name}` });
  };

  const saveCurrentAsScene = () => {
    const name = newSceneName.trim();
    if (!name) return;
    const id = `scene-${Date.now()}`;
    const created: SceneDefinition = {
      id,
      name,
      description: 'Custom scene',
      layouts: activeLayouts,
    };
    void onSavePreferences({
      scenes: [...(preferences.scenes ?? []), created],
      activeSceneId: id,
    });
    setNewSceneName('');
    setSceneSheetOpen(false);
    pushToast({ message: `Saved scene “${name}”` });
  };

  const scenes = preferences.scenes ?? [];

  return (
    <div className="daily">
      <header className="panorama">
        <p className="eyebrow">
          {formattedToday}
          <span className="light-of-day">{lightNames[light]}</span>
        </p>
        <h1>
          {session.mine ? (
            <>
              Welcome back, <em>{profile.displayName}</em>
            </>
          ) : (
            session.space.title
          )}
        </h1>
        <div className="daybreak">
          <Opening verse={verse} blessing={blessing} />
        </div>
        <div className="line">
          {session.mine && (
            <Action onClick={() => setSceneSheetOpen(true)}>
              <Sparkles size={16} />
              {activeScene?.name ?? 'Scenes'}
            </Action>
          )}
          <Action
            aria-pressed={customizeCanvas}
            onClick={() => setCustomizeCanvas(!customizeCanvas)}
          >
            {customizeCanvas ? (
              <>
                <Check size={16} />
                Done
              </>
            ) : (
              <>
                <SlidersHorizontal size={16} />
                Customize
              </>
            )}
          </Action>
          {customizeCanvas && (
            <>
              <Action onClick={() => setAddWidgetOpen(true)}>
                <Plus size={16} />
                Add widget
              </Action>
              <Tip about="shell.arrange" name="arranging Home" />
            </>
          )}
        </div>
      </header>
      {/* Energy-Adaptive Low-Battery Mode banner */}
      {lowBattery && (
        <section aria-label="Low-Battery Mode" className="line notice">
          <BatteryLow size={16} aria-hidden="true" />
          <span className="grow">
            <strong>Low-Battery Mode is active.</strong> Today’s list is lighter.
          </span>
          <Tip about="shell.lowbattery" name="Low-Battery Mode" />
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
          <button type="button" className="action" onClick={() => onNavigate('/settings/backup')}>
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

      {visiblePlacements.length === 0 ? (
        <Empty motif="wildflowers">
          <h2>A quiet, open canvas</h2>
          {enabledPluginIds.size === 0 ? (
            <Action tone="primary" onClick={() => onNavigate('/plugins')}>
              Choose modules
            </Action>
          ) : (
            <Action tone="primary" onClick={() => setAddWidgetOpen(true)}>
              Add your first widget
            </Action>
          )}
        </Empty>
      ) : (
        <section className="tiles" aria-label="Dashboard widgets">
          <Sort
            ids={shown.map((p) => p.instanceId)}
            drop={(from, to) => handleMove(from, to - from)}
          >
            {shown.map((placement, index) => {
              const manifest = defaultPluginRegistry.getById(placement.pluginId);
              const widgetDef = manifest?.dashboardWidgets.find(
                (w) => w.widgetId === placement.widgetId,
              );
              const WidgetView = widgetView(placement.pluginId, placement.widgetId);
              if (!manifest || !widgetDef || !WidgetView) return null;

              return (
                <Movable
                  enabled={customizeCanvas}
                  id={placement.instanceId}
                  label={widgetDef.title}
                  key={placement.instanceId}
                  className={`tile tile-${placement.size}`}
                  data-form={
                    placement.pluginId.startsWith('custom_') ? 'crafted' : placement.pluginId
                  }
                  data-instance={placement.instanceId}
                  data-bloom={planted.current.has(placement.pluginId) || undefined}
                >
                  {customizeCanvas && (
                    <div className="line widget-controls">
                      <Action
                        disabled={index === 0}
                        aria-label={`Move ${widgetDef.title} earlier`}
                        onClick={() => handleMove(index, -1)}
                      >
                        <ArrowUp size={16} />
                      </Action>
                      <Action
                        disabled={index === visiblePlacements.length - 1}
                        aria-label={`Move ${widgetDef.title} later`}
                        onClick={() => handleMove(index, 1)}
                      >
                        <ArrowDown size={16} />
                      </Action>
                      {widgetDef.supportedSizes.map((sz) => (
                        <Action
                          key={sz}
                          aria-pressed={placement.size === sz}
                          onClick={() => handleResize(placement.instanceId, sz)}
                        >
                          {sz}
                        </Action>
                      ))}
                      <Action
                        aria-label={`Configure ${widgetDef.title}`}
                        onClick={() => {
                          setConfigTarget(placement);
                          setWidgetLabel(String(placement.config?.label ?? ''));
                          setWidgetFilter(String(placement.config?.filter ?? ''));
                        }}
                      >
                        <Settings2 size={16} />
                      </Action>
                      <Action
                        tone="danger"
                        aria-label={`Remove ${widgetDef.title}`}
                        onClick={() => handleRemove(placement.instanceId)}
                      >
                        <Trash2 size={16} />
                      </Action>
                    </div>
                  )}
                  {!customizeCanvas && <Print motif={printOf(placement.pluginId)} />}
                  <SafeView label={widgetDef.title}>
                    <WidgetView
                      waiting={<Skeleton shape="widget" label="Opening widget…" />}
                      context={session.context(placement.pluginId)}
                      size={placement.size}
                      config={placement.config ?? {}}
                    />
                  </SafeView>
                </Movable>
              );
            })}
          </Sort>
          {device !== 'mobile' &&
            !customizeCanvas &&
            shown.length > 1 &&
            preferences.richness !== 'paper' &&
            !preferences.artHidden?.includes('ornaments') && (
              <Ornaments
                world={preferences.artWorld ?? firstWorld}
                order={shown.map((p) => p.instanceId).join('|')}
              />
            )}
        </section>
      )}
      <Seeds seeds={seeds} plant={plant} />

      {addWidgetOpen && (
        <Sheet title="Add widget" close={() => setAddWidgetOpen(false)}>
          {availableWidgets.length === 0 ? (
            <p>Turn on a module to add its widgets.</p>
          ) : (
            availableWidgets.map(({ plugin, widget }) => (
              <button
                type="button"
                className="list-button rule"
                key={plugin.id + widget.widgetId}
                onClick={() => handleAddWidget(plugin.id, widget.widgetId, widget.defaultSize)}
              >
                <span className="grow">
                  <strong>{widget.title}</strong>
                  <span className="under quiet">
                    {plugin.displayName} · {widget.description}
                  </span>
                </span>
                <Plus size={17} />
              </button>
            ))
          )}
        </Sheet>
      )}
      {sceneSheetOpen && (
        <Sheet title="Scenes" close={() => setSceneSheetOpen(false)}>
          {session.mine && !profile.onboardingChecklistDismissed && enabledPluginIds.size > 0 && (
            <section className="line quiet guide" aria-label="Getting started guide">
              <span className="grow">Scenes change the layout without moving your records.</span>
              <Action
                tone="ghost"
                aria-label="Dismiss getting started guide"
                onClick={() => void onDismissChecklist()}
              >
                <X size={16} />
              </Action>
            </section>
          )}
          <Tip about="shell.scenes" name="Scenes">
            <p className="quiet">Choose what belongs on your dashboard right now.</p>
          </Tip>
          <div className="chips">
            {[{ id: 'default', name: 'All widgets' }, ...scenes].map((sc) => (
              <Action
                key={sc.id}
                aria-pressed={activeSceneId === sc.id}
                onClick={() => {
                  switchScene(sc.id);
                  setSceneSheetOpen(false);
                }}
              >
                {sc.name}
              </Action>
            ))}
          </div>
          <span className="eyebrow">Ready-made scenes</span>
          <div className="stack tight">
            {BUILTIN_SCENE_TEMPLATES.filter((tpl) => !scenes.some((s) => s.id === tpl.id)).map(
              (tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="list-button rule"
                  onClick={() => addPresetScene(tpl.id)}
                >
                  <span className="grow">
                    <strong>{tpl.name}</strong>
                    <span className="under quiet">{tpl.description}</span>
                  </span>
                  <span className="pill accent">Use</span>
                </button>
              ),
            )}
          </div>
          <hr />
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              saveCurrentAsScene();
            }}
          >
            <input
              className="input grow"
              aria-label="New scene name"
              placeholder="Save this layout as…"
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
          <button type="button" className="action primary" onClick={() => handleSaveWidgetConfig()}>
            Save widget settings
          </button>
        </Sheet>
      )}
    </div>
  );
}

/** A verse of one's own where one was kept, and a blessing for the hour everywhere else. */
function Opening({ verse, blessing }: { verse?: BentoWidgetPlacement; blessing: string }) {
  const session = useSpace();
  const words = <p className="blessing">{blessing}</p>;
  const View = verse && widgetView(verse.pluginId, verse.widgetId);
  if (!verse || !View) return words;
  return (
    <SafeView label="Today’s verse">
      <View
        waiting={<p className="sr-only">Turning the page…</p>}
        context={session.context(verse.pluginId)}
        size={verse.size}
        config={{ ...verse.config, sky: true, blessing }}
      />
    </SafeView>
  );
}
