import { scoreOmnibox } from '@core/capture/omnibox';
import { useSpace } from '@core/connections/Spaces';
import { localIndex } from '@core/index/localIndex';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { SearchableItem } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import * as Dialog from '@radix-ui/react-dialog';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { ModuleConfig, UserPreferences } from '@shared/schemas/base';
import { Command } from 'cmdk';
import {
  BatteryLow,
  Compass,
  Download,
  Home,
  Lock,
  Moon,
  Puzzle,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Skeleton } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';

interface CommandPaletteProps {
  moduleConfigs: ModuleConfig[];
  preferences: UserPreferences;
  onNavigate: (path: string) => void;
  onToggleTheme: () => void;
}

const commandCache = new Map<string, ReturnType<typeof lazy>>();
const captureCache = new Map<string, ReturnType<typeof lazy>>();

function getCommandComp(id: string) {
  let cached = commandCache.get(id);
  if (!cached) {
    const loader = defaultPluginRegistry.getById(id)?.commands;
    if (!loader) return null;
    cached = lazy(loader);
    commandCache.set(id, cached);
  }
  return cached;
}

function getCaptureComp(id: string) {
  let cached = captureCache.get(id);
  if (!cached) {
    const loader = defaultPluginRegistry.getById(id)?.quickCaptureAction?.lazySheetComponent;
    if (!loader) return null;
    cached = lazy(loader);
    captureCache.set(id, cached);
  }
  return cached;
}

export function CommandPalette({
  moduleConfigs,
  preferences,
  onNavigate,
  onToggleTheme,
}: CommandPaletteProps) {
  const open = useShellStore((s) => s.commandPaletteOpen);
  const setOpen = useShellStore((s) => s.setCommandPaletteOpen);
  const quickCaptureOpen = useShellStore((s) => s.quickCaptureOpen);
  const setQuickCaptureOpen = useShellStore((s) => s.setQuickCaptureOpen);
  const quickCaptureTarget = useShellStore((s) => s.quickCaptureTarget);
  const setCustomizeCanvas = useShellStore((s) => s.setCustomizeCanvas);
  const lowBattery = useShellStore((s) => s.lowBattery);
  const setLowBattery = useShellStore((s) => s.setLowBattery);
  const pushToast = useShellStore((s) => s.pushToast);

  const enabledManifests = defaultPluginRegistry.getEnabledManifests(moduleConfigs);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (!open && document.querySelector('[role=dialog]')) return;
        event.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  const session = useSpace();
  const scene = preferences.scenes?.find((s) => s.id === preferences.activeSceneId);
  const [target, pick] = useState('');
  const [query, type] = useState('');
  const [omniText, setOmniText] = useState('');
  const [omniChoice, setOmniChoice] = useState(0);
  const [omniBusy, setOmniBusy] = useState(false);
  const [results, show] = useState<SearchableItem[]>([]);

  useEffect(() => {
    if (quickCaptureTarget) pick(quickCaptureTarget);
  }, [quickCaptureTarget]);

  const actions = enabledManifests.filter(
    (m) =>
      m.quickCaptureAction &&
      !session.context(m.id).readOnly &&
      (m.id !== 'habits' || session.mine || session.space.circle),
  );
  const current =
    actions.find((m) => m.id === target) ??
    actions.find((m) => m.id === scene?.quickCaptureDefault) ??
    actions[0];
  const Capture = current ? getCaptureComp(current.id) : null;
  const close = () => {
    setOmniText('');
    setOmniChoice(0);
    setQuickCaptureOpen(false);
  };

  const today = getTodayLocalDate(session.profile.timezone);
  const candidates = useMemo(
    () =>
      scoreOmnibox(omniText, actions, {
        today,
        currency: session.profile.displayCurrency,
        spaceType: session.space.circle ? 'circle' : 'personal',
      }),
    [omniText, actions, today, session.profile.displayCurrency, session.space.circle],
  );
  const winning = candidates[omniChoice] ?? candidates[0];

  async function commitOmnibox() {
    if (!winning || omniBusy) return;
    const manifest = defaultPluginRegistry.getById(winning.pluginId);
    const matcher = manifest?.captureMatcher;
    if (!matcher) return;
    setOmniBusy(true);
    try {
      const commitFn = await matcher.lazyCommit();
      await commitFn(session.context(winning.pluginId), winning.parsedPayload);
      pushToast({
        message: `Saved to ${winning.pluginName}: ${winning.previewTitle}`,
        tone: 'positive',
      });
      close();
    } catch {
      pushToast({ message: 'Could not save quick capture. Try the tab below.', tone: 'warning' });
    } finally {
      setOmniBusy(false);
    }
  }

  useEffect(() => {
    if (!open) {
      type('');
      show([]);
      return;
    }
    let live = true;
    const enabledSet = new Set(enabledManifests.map((m) => m.id));
    // First query instant 0-read Local IndexedDB Secondary Index, merged with live session index.
    const localHits: SearchableItem[] = localIndex
      .search(session.space.root, query, enabledSet, 15)
      .map((r) => ({
        id: r.id,
        pluginId: r.pluginId,
        entityType: r.entityType,
        title: r.title,
        subtitle: r.subtitle,
        tags: r.tags,
        areaId: r.areaId,
        links: r.links,
        routePath: r.routePath,
        updatedAt: r.updatedAt,
      }));
    const requests = enabledManifests.map(
      (m) => m.searchIndexer?.searchLocal(session.context(m.id), query, 10) ?? [],
    );
    void Promise.all(requests).then((items) => {
      if (!live) return;
      const merged = new Map<string, SearchableItem>();
      for (const item of [...items.flat(), ...localHits]) {
        merged.set(`${item.pluginId}:${item.id}`, item);
      }
      show([...merged.values()].slice(0, 20));
    });
    return () => {
      live = false;
    };
  }, [open, query, session, moduleConfigs]);

  const runAndClose = (action: () => void) => {
    action();
    setOpen(false);
  };

  return (
    <>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="veil" />
          <Dialog.Content aria-label="Command palette" className="surface-float command-window">
            <Dialog.Title className="sr-only">Trifena Command Palette</Dialog.Title>
            <Dialog.Description className="sr-only">
              Find a record, change scenes or start a new entry.
            </Dialog.Description>
            <Command label="Command Menu">
              <div className="prompt-bar">
                <Search className="h-4 w-4 shrink-0" />
                <Command.Input
                  value={query}
                  onValueChange={type}
                  placeholder="Jump to a module or action…"
                  className="prompt-input"
                />
                <Dialog.Close className="action ghost" aria-label="Esc · Close search">
                  <kbd>Esc</kbd>
                </Dialog.Close>
              </div>

              <Command.List>
                <Command.Empty className="quiet">
                  No matching commands or enabled modules.
                </Command.Empty>

                {open && (
                  <Suspense fallback={null}>
                    {actions.map((m) => {
                      const Inline = getCommandComp(m.id);
                      return Inline ? (
                        <Inline key={m.id} query={query} close={() => setOpen(false)} />
                      ) : null;
                    })}
                  </Suspense>
                )}

                {actions.length > 0 && (
                  <Command.Group heading="Capture" forceMount>
                    <Command.Item
                      value="Quick capture"
                      forceMount
                      onSelect={() =>
                        runAndClose(() => {
                          setOmniText(query);
                          setOmniChoice(0);
                          setQuickCaptureOpen(true);
                        })
                      }
                    >
                      <Sparkles size={17} /> {query ? `Capture “${query}”` : 'Type a quick entry'}
                    </Command.Item>
                  </Command.Group>
                )}
                <Command.Group heading="Quick actions">
                  {actions.map((m) => (
                    <Command.Item
                      key={m.id}
                      onSelect={() =>
                        runAndClose(() => {
                          pick(m.id);
                          setQuickCaptureOpen(true, m.id);
                        })
                      }
                    >
                      {m.quickCaptureAction?.label}
                    </Command.Item>
                  ))}
                </Command.Group>

                {(preferences.scenes ?? []).length > 0 && (
                  <Command.Group heading="Scenes">
                    <Command.Item
                      onSelect={() =>
                        runAndClose(() => {
                          void session.savePreferences?.({ activeSceneId: 'default' });
                          onNavigate('/');
                        })
                      }
                    >
                      <span className="line">
                        <Sparkles className="h-4 w-4" />
                        Scene: All widgets
                      </span>
                    </Command.Item>
                    {(preferences.scenes ?? []).map((sc) => (
                      <Command.Item
                        key={sc.id}
                        onSelect={() =>
                          runAndClose(() => {
                            void session.savePreferences?.({ activeSceneId: sc.id });
                            onNavigate('/');
                          })
                        }
                      >
                        <span className="line">
                          <Sparkles className="h-4 w-4" />
                          Scene: {sc.name}
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                <Command.Group heading="Your spaces">
                  {session.spaces.map((s) => (
                    <Command.Item
                      key={s.root}
                      onSelect={() => runAndClose(() => session.select(s.root))}
                    >
                      {s.title}
                    </Command.Item>
                  ))}
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/connections'))}>
                    Connections
                  </Command.Item>
                </Command.Group>

                <Command.Group heading="Records">
                  {results.map((i) => (
                    <Command.Item
                      key={`${i.pluginId}:${i.id}`}
                      value={`${i.id} ${i.title} ${i.subtitle ?? ''} ${i.tags.join(' ')}`}
                      onSelect={() => runAndClose(() => session.jump(i))}
                    >
                      {i.title} · {i.pluginId}
                    </Command.Item>
                  ))}
                </Command.Group>

                <Command.Group heading="Navigation">
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/forge'))}>
                    <Puzzle size={16} />
                    Trifena Forge
                  </Command.Item>
                  {session.space.circle && (
                    <Command.Item onSelect={() => runAndClose(() => onNavigate('/rituals'))}>
                      <Users size={16} />
                      Us · Rituals
                    </Command.Item>
                  )}
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/'))}>
                    <span className="line">
                      <Home className="h-4 w-4" />
                      Dashboard
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/river'))}>
                    <span className="line">
                      <Compass className="h-4 w-4" />
                      The River
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/plugins'))}>
                    <span className="line">
                      <Puzzle className="h-4 w-4" />
                      Manage modules
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/settings'))}>
                    <span className="line">
                      <Settings className="h-4 w-4" />
                      Settings, backup and trash
                    </span>
                  </Command.Item>
                </Command.Group>

                {enabledManifests.length > 0 && (
                  <Command.Group heading="Your modules">
                    {enabledManifests.map((manifest) => (
                      <Command.Item
                        key={manifest.id}
                        value={`${manifest.displayName} ${manifest.id}`}
                        onSelect={() => runAndClose(() => onNavigate(`/p/${manifest.id}`))}
                      >
                        <span className="line">
                          <PluginIcon name={manifest.icon} className="h-4 w-4" />
                          {manifest.displayName}
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                <Command.Group heading="Workspace settings">
                  <Command.Item onSelect={() => runAndClose(onToggleTheme)}>
                    <span className="line">
                      {preferences.themeMode === 'dark' ? (
                        <Sun className="h-4 w-4" />
                      ) : (
                        <Moon className="h-4 w-4" />
                      )}
                      Switch to {preferences.themeMode === 'dark' ? 'Light' : 'Dark'} mode
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => setLowBattery(!lowBattery))}>
                    <span className="line">
                      <BatteryLow className="h-4 w-4" />
                      {lowBattery ? 'Turn off Low-Battery Mode' : 'Turn on Low-Battery Mode'}
                    </span>
                  </Command.Item>
                  <Command.Item
                    onSelect={() =>
                      runAndClose(() => {
                        onNavigate('/');
                        setCustomizeCanvas(true);
                      })
                    }
                  >
                    <span className="line">
                      <SlidersHorizontal className="h-4 w-4" />
                      Customize dashboard
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/settings'))}>
                    <span className="line">
                      <Download className="h-4 w-4" />
                      Back up everything
                    </span>
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {quickCaptureOpen && (
        <Sheet title="Quick Capture" close={close}>
          <div className="line">
            <span className={`pill ${session.mine ? 'accent' : 'shared'}`}>
              {session.mine ? (
                <Lock size={12} aria-hidden="true" />
              ) : (
                <Users size={12} aria-hidden="true" />
              )}
              {session.mine ? 'Saving privately to Mine' : `Saving to ${session.space.title}`}
            </span>
          </div>

          {current && Capture ? (
            <>
              {/* Universal Omnibox ("Speak in Human") — 2ms deterministic intent routing */}
              {actions.some((a) => a.captureMatcher) && (
                <form
                  className="stack tight"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void commitOmnibox();
                  }}
                >
                  <div className="line">
                    <input
                      className="input grow"
                      aria-label="Universal quick capture"
                      placeholder="Try “Call dentist fri !high”, “14.50 ramen #food”, “Ps 23:1”…"
                      value={omniText}
                      onChange={(e) => {
                        setOmniText(e.target.value);
                        setOmniChoice(0);
                      }}
                    />
                    {winning && (
                      <button type="submit" className="action primary" disabled={omniBusy}>
                        Save
                      </button>
                    )}
                  </div>
                  {winning && (
                    <div className="chips" role="status">
                      {candidates.slice(0, 3).map((c, idx) => (
                        <button
                          key={`${c.pluginId}:${c.actionId}`}
                          type="button"
                          className={`action ${idx === (omniChoice < candidates.length ? omniChoice : 0) ? 'tonal' : 'ghost'}`}
                          onClick={() => setOmniChoice(idx)}
                        >
                          {c.pluginName}: {c.previewTitle}
                        </button>
                      ))}
                      {winning.previewChips.map((chip) => (
                        <span key={chip.label} className={`pill ${chip.tone ?? 'neutral'}`}>
                          {chip.label}
                        </span>
                      ))}
                    </div>
                  )}
                </form>
              )}

              <Tabs
                values={actions.map((m) => m.quickCaptureAction?.label ?? m.id)}
                value={current.quickCaptureAction?.label ?? current.id}
                set={(label) =>
                  pick(actions.find((m) => m.quickCaptureAction?.label === label)?.id ?? '')
                }
              />
              <Suspense fallback={<Skeleton shape="widget" label="Opening…" />}>
                <Capture
                  context={session.context(current.id)}
                  onComplete={close}
                  onCancel={close}
                />
              </Suspense>
            </>
          ) : (
            <p>No capture actions in this space.</p>
          )}
        </Sheet>
      )}
    </>
  );
}
