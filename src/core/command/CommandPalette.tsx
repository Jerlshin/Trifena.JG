import { loadReaders, type Reader, scoreOmnibox } from '@core/capture/omnibox';
import { useSpace } from '@core/connections/Spaces';
import { localIndex } from '@core/index/localIndex';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { SearchableItem } from '@core/plugins/types';
import { captureView, commandsView } from '@core/plugins/views';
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
  X,
} from 'lucide-react';
import { Activity, useEffect, useMemo, useState } from 'react';
import { Skeleton } from '../../design-system/Primitives';
import { Sheet, Stow, Tabs } from '../../design-system/Surface';
import { useMedia, useSight } from '../../design-system/useMedia';

interface CommandPaletteProps {
  parked: string;
  park: (id: string) => void;
  moduleConfigs: ModuleConfig[];
  preferences: UserPreferences;
  onNavigate: (path: string) => void;
  onToggleTheme: () => void;
}

export function CommandPalette({
  parked,
  park,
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
  const draft = useShellStore((s) => s.captureDraft);
  const words = useShellStore((s) => s.captureText);
  const heardWords = useShellStore((s) => s.heardWords);

  const enabledManifests = defaultPluginRegistry.getEnabledManifests(moduleConfigs);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (
          !open &&
          Array.from(document.querySelectorAll('[role=dialog]')).some(
            (d) => d.getClientRects().length,
          )
        )
          return;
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
  const [refusal, refuse] = useState('');
  const [readers, setReaders] = useState<Reader[]>([]);
  const [results, show] = useState<SearchableItem[]>([]);

  useEffect(() => {
    if (quickCaptureTarget && quickCaptureOpen) pick(quickCaptureTarget);
  }, [quickCaptureTarget, quickCaptureOpen]);

  const actions = enabledManifests.filter(
    (m) =>
      m.quickCaptureAction &&
      !session.context(m.id).readOnly &&
      (m.id !== 'habits' || session.mine || session.space.circle),
  );
  const resume = actions.some((m) => m.id === parked);
  useEffect(() => {
    if (parked && !resume) {
      setOmniText('');
      setOmniChoice(0);
      pick('');
    }
    if (parked && (!resume || quickCaptureOpen)) park('');
  }, [parked, resume, quickCaptureOpen, park]);
  const current =
    actions.find((m) => m.id === target) ??
    actions.find((m) => m.id === scene?.quickCaptureDefault) ??
    actions[0];
  const Capture = current ? captureView(current.id) : null;
  const close = () => {
    setOmniText('');
    setOmniChoice(0);
    refuse('');
    setQuickCaptureOpen(false);
  };
  const { survey } = session;
  // A module may understand a line without having anything to write, such as one that compares others.
  const listening = enabledManifests.filter(
    (m) => m.omnibox && (!m.quickCaptureAction || actions.includes(m)),
  );
  const writable = listening.map((m) => m.id).join();
  useEffect(() => {
    if (!quickCaptureOpen && !open) return;
    // Names of people, trips and habits help to understand a line, also in a shared space.
    survey();
    let live = true;
    void loadReaders(listening).then((found) => {
      if (live) setReaders(found);
    });
    return () => {
      live = false;
    };
  }, [quickCaptureOpen, open, writable]);
  useEffect(() => {
    if (words === undefined) return;
    setOmniText(words);
    setOmniChoice(0);
    heardWords();
  }, [words, heardWords]);

  const today = getTodayLocalDate(session.profile.timezone);
  const { index, weekStart, space } = session;
  const { displayCurrency: currency, timezone } = session.profile;
  const omniboxContext = () => ({
    today,
    timezone,
    currency,
    weekStart,
    spaceType: (space.circle ? 'circle' : 'personal') as 'circle' | 'personal',
    index,
    held: (collection: string) => session.repo.held(`${space.root}/${collection}`),
  });
  const settingsOf = (id: string) => moduleConfigs.find((c) => c.pluginId === id)?.settings;
  const candidates = useMemo(
    () => scoreOmnibox(omniText, readers, omniboxContext(), settingsOf),
    [omniText, readers, today, timezone, currency, weekStart, space.circle, index, moduleConfigs],
  );
  const chosen = omniChoice < candidates.length ? omniChoice : 0;
  const winning = candidates[chosen];

  async function commitOmnibox() {
    if (!omniText.trim()) return;
    let activeReaders = readers;
    let target = winning;
    if (!target || !activeReaders.some((r) => r.plugin.id === target?.pluginId)) {
      activeReaders = await loadReaders(listening);
      setReaders(activeReaders);
      const scored = scoreOmnibox(omniText, activeReaders, omniboxContext(), settingsOf);
      target = scored[omniChoice < scored.length ? omniChoice : 0];
    }
    const reader = activeReaders.find((r) => r.plugin.id === target?.pluginId);
    if (!target || !reader) return;
    try {
      const context = session.context(target.pluginId);
      const result = await reader.omnibox.commit(context, target.parsedPayload);
      // The words stay in the line, so nothing has to be typed again.
      if (!result.ok) return refuse(result.why);
      close();
      if (result.open) return session.navigate(result.open);
      pushToast({
        message: `Saved to ${target.pluginName}: ${result.label}`,
        tone: 'positive',
        ...(result.undo ? { undoLabel: 'Undo', onUndo: result.undo } : {}),
      });
    } catch {
      refuse('This was not saved. Check your connection and try again.');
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

  // The window follows a keyboard that covers half the phone, so the last match can be reached.
  const sight = useSight();
  const keys = useMedia('(hover: hover)');
  const runAndClose = (action: () => void) => {
    action();
    setOpen(false);
  };

  return (
    <>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="veil" />
          <Dialog.Content
            aria-label="Command palette"
            className="surface-float command-window"
            style={{ maxHeight: sight.height - 32, marginTop: sight.top }}
          >
            <Dialog.Title className="sr-only">Trifena Command Palette</Dialog.Title>
            <Dialog.Description className="sr-only">
              Find a record, change scenes or start a new entry.
            </Dialog.Description>
            <Command label="Command Menu">
              <div className="prompt-bar">
                <Search />
                <Command.Input
                  value={query}
                  onValueChange={type}
                  placeholder="Jump to a module or action…"
                  className="prompt-input"
                />
                <Dialog.Close className="action ghost" aria-label="Esc · Close search">
                  {keys ? <kbd>Esc</kbd> : <X size={20} />}
                </Dialog.Close>
              </div>

              <Command.List>
                <Command.Empty className="quiet">
                  No matching commands or enabled modules.
                </Command.Empty>

                {open &&
                  actions.map((m) => {
                    const Inline = commandsView(m.id);
                    return Inline ? (
                      <Inline key={m.id} query={query} close={() => setOpen(false)} />
                    ) : null;
                  })}

                {actions.length > 0 && (
                  <Command.Group heading="Capture" forceMount>
                    <Command.Item
                      value="Quick capture"
                      forceMount
                      onSelect={() =>
                        runAndClose(() => {
                          if (!parked) setOmniText(query);
                          setOmniChoice(0);
                          setQuickCaptureOpen(true, parked);
                        })
                      }
                    >
                      <Sparkles size={17} />{' '}
                      {parked
                        ? 'Resume quick capture'
                        : query
                          ? `Capture “${query}”`
                          : 'Type a quick entry'}
                    </Command.Item>
                  </Command.Group>
                )}
                <Command.Group heading="Quick actions">
                  {actions.map((m) => (
                    <Command.Item
                      key={m.id}
                      onSelect={() =>
                        runAndClose(() => {
                          pick(parked || m.id);
                          setQuickCaptureOpen(true, parked || m.id);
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
                        <Sparkles />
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
                          <Sparkles />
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
                      {i.title} ·{' '}
                      {defaultPluginRegistry.getById(i.pluginId)?.displayName ?? i.pluginId}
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
                      <Home />
                      Dashboard
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/river'))}>
                    <span className="line">
                      <Compass />
                      The River
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/plugins'))}>
                    <span className="line">
                      <Puzzle />
                      Manage modules
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/settings'))}>
                    <span className="line">
                      <Settings />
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
                          <PluginIcon name={manifest.icon} />
                          {manifest.displayName}
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                <Command.Group heading="Workspace settings">
                  <Command.Item onSelect={() => runAndClose(onToggleTheme)}>
                    <span className="line">
                      {document.documentElement.dataset.theme === 'dark' ? <Sun /> : <Moon />}
                      Switch to{' '}
                      {document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark'} mode
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => setLowBattery(!lowBattery))}>
                    <span className="line">
                      <BatteryLow />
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
                      <SlidersHorizontal />
                      Customize dashboard
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/settings/backup'))}>
                    <span className="line">
                      <Download />
                      Back up everything
                    </span>
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {(quickCaptureOpen || resume) && (
        <Activity mode={quickCaptureOpen ? 'visible' : 'hidden'}>
          <Stow.Provider
            value={
              current
                ? () => {
                    park(current.id);
                    setQuickCaptureOpen(false, current.id);
                  }
                : undefined
            }
          >
            <Sheet stowable title="Quick Capture" close={close}>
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
                  {actions.some((a) => a.omnibox) && (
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
                          aria-invalid={refusal ? true : undefined}
                          aria-describedby="capture-answer"
                          value={omniText}
                          onChange={(e) => {
                            setOmniText(e.target.value);
                            setOmniChoice(0);
                            refuse('');
                          }}
                          onKeyDown={(e) => {
                            const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
                            const digit = e.altKey ? /^Digit([1-3])$/.exec(e.code)?.[1] : undefined;
                            if (!candidates.length || (!step && !digit)) return;
                            e.preventDefault();
                            const last = Math.min(3, candidates.length);
                            if (digit) setOmniChoice(Math.min(last, Number(digit)) - 1);
                            else if (step) setOmniChoice((chosen + step + last) % last);
                          }}
                        />
                        {winning && (
                          <button type="submit" className="action primary">
                            Save
                          </button>
                        )}
                      </div>
                      {refusal && (
                        <p className="notice" role="alert" id="capture-answer">
                          {refusal}
                        </p>
                      )}
                      {winning && !refusal && (
                        <div className="chips" role="status" id="capture-answer">
                          {candidates.slice(0, 3).map((c, idx) => (
                            <button
                              key={`${c.pluginId}:${c.actionId}`}
                              type="button"
                              className={`action ${idx === chosen ? 'tonal' : 'ghost'}`}
                              aria-pressed={idx === chosen}
                              onClick={() => setOmniChoice(idx)}
                            >
                              {c.pluginName}: {c.previewTitle}
                            </button>
                          ))}
                          {winning.previewChips.map((chip) => (
                            <span key={chip.label} className={`pill ${chip.tone ?? ''}`}>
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
                  <Capture
                    waiting={<Skeleton shape="widget" label="Opening…" />}
                    // A draft handed over from elsewhere starts a fresh form.
                    key={draft ? JSON.stringify(draft) : current.id}
                    context={session.context(current.id)}
                    draft={draft}
                    onComplete={close}
                    onCancel={close}
                  />
                </>
              ) : (
                <p>No capture actions in this space.</p>
              )}
            </Sheet>
          </Stow.Provider>
        </Activity>
      )}
    </>
  );
}
