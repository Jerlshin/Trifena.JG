import { useSpace } from '@core/connections/Spaces';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { SearchableItem } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { Sheet, Tabs } from '@core/ui/Surface';
import * as Dialog from '@radix-ui/react-dialog';
import type { ModuleConfig, UserPreferences } from '@shared/schemas/base';
import { Command } from 'cmdk';
import {
  Download,
  Home,
  Moon,
  Puzzle,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';

interface CommandPaletteProps {
  moduleConfigs: ModuleConfig[];
  preferences: UserPreferences;
  onNavigate: (path: string) => void;
  onToggleTheme: () => void;
}

const commands = new Map(
  defaultPluginRegistry
    .getAll()
    .flatMap((m) => (m.commands ? [[m.id, lazy(m.commands)] as const] : [])),
);
const captures = new Map(
  defaultPluginRegistry
    .getAll()
    .flatMap((p) =>
      p.quickCaptureAction ? [[p.id, lazy(p.quickCaptureAction.lazySheetComponent)] as const] : [],
    ),
);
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
  const setCustomizeCanvas = useShellStore((s) => s.setCustomizeCanvas);

  const enabledManifests = defaultPluginRegistry.getEnabledManifests(moduleConfigs);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  const session = useSpace();
  const [target, pick] = useState('');
  const [query, type] = useState('');
  const [results, show] = useState<SearchableItem[]>([]);
  const actions = enabledManifests.filter(
    (m) =>
      m.quickCaptureAction &&
      !session.context(m.id).readOnly &&
      (m.id !== 'habits' || session.mine || session.space.circle),
  );
  const current = actions.find((m) => m.id === target) ?? actions[0];
  const Capture = current ? captures.get(current.id) : null;
  const close = () => setQuickCaptureOpen(false);
  useEffect(() => {
    if (!open) {
      type('');
      show([]);
      return;
    }
    let live = true;
    const requests = defaultPluginRegistry
      .getEnabledManifests(moduleConfigs)
      .map((m) => m.searchIndexer?.searchLocal(session.context(m.id), query, 10) ?? []);
    void Promise.all(requests).then((items) => {
      if (live) show(items.flat());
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
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px]" />
          <Dialog.Content
            aria-label="Command palette"
            className="surface-float fixed top-[16vh] left-1/2 z-50 w-[min(92vw,560px)] -translate-x-1/2 overflow-hidden"
          >
            <Dialog.Title className="sr-only">Trifena Command Palette</Dialog.Title>
            <Dialog.Description className="sr-only">
              Jump to enabled modules, change theme, or run quick shell actions.
            </Dialog.Description>
            <Command label="Command Menu">
              <div
                className="flex items-center gap-2.5 border-b px-4 py-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <Command.Input
                  value={query}
                  onValueChange={type}
                  placeholder="Jump to a module or action…"
                  className="w-full bg-transparent text-sm outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
                <kbd
                  className="rounded border px-1.5 py-0.5 text-[11px]"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  Esc
                </kbd>
              </div>

              <Command.List className="p-2">
                <Command.Empty
                  className="py-8 text-center text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  No matching commands or enabled modules.
                </Command.Empty>

                {open && (
                  <Suspense fallback={null}>
                    {actions.map((m) => {
                      const Inline = commands.get(m.id);
                      return Inline ? (
                        <Inline key={m.id} query={query} close={() => setOpen(false)} />
                      ) : null;
                    })}
                  </Suspense>
                )}
                <Command.Group heading="Capture">
                  {actions.map((m) => (
                    <Command.Item
                      key={m.id}
                      onSelect={() =>
                        runAndClose(() => {
                          pick(m.id);
                          setQuickCaptureOpen(true);
                        })
                      }
                    >
                      {m.quickCaptureAction?.label}
                    </Command.Item>
                  ))}
                </Command.Group>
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
                      key={i.id}
                      value={`${i.id} ${i.title} ${i.subtitle ?? ''} ${i.tags.join(' ')}`}
                      onSelect={() => runAndClose(() => session.jump(i))}
                    >
                      {i.title} · {i.pluginId}
                    </Command.Item>
                  ))}
                </Command.Group>
                <Command.Group heading="Navigation">
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/'))}>
                    <span className="inline-flex items-center gap-2.5">
                      <Home className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                      Dashboard Canvas
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/plugins'))}>
                    <span className="inline-flex items-center gap-2.5">
                      <Puzzle className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                      Manage Plugins
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/settings'))}>
                    <span className="inline-flex items-center gap-2.5">
                      <Settings className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                      Settings &amp; JSON Backups
                    </span>
                  </Command.Item>
                </Command.Group>

                {enabledManifests.length > 0 && (
                  <Command.Group heading="Enabled Modules">
                    {enabledManifests.map((manifest) => (
                      <Command.Item
                        key={manifest.id}
                        value={`${manifest.displayName} ${manifest.id}`}
                        onSelect={() => runAndClose(() => onNavigate(`/p/${manifest.id}`))}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <PluginIcon name={manifest.icon} className="h-4 w-4" />
                          {manifest.displayName}
                        </span>
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Phase {manifest.deliveryPhase}
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                <Command.Group heading="Quick Actions">
                  <Command.Item onSelect={() => runAndClose(onToggleTheme)}>
                    <span className="inline-flex items-center gap-2.5">
                      {preferences.themeMode === 'dark' ? (
                        <Sun className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                      ) : (
                        <Moon className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                      )}
                      Switch to {preferences.themeMode === 'dark' ? 'Light' : 'Dark'} mode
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
                    <span className="inline-flex items-center gap-2.5">
                      <SlidersHorizontal
                        className="h-4 w-4"
                        style={{ color: 'var(--text-muted)' }}
                      />
                      Customize Bento Canvas
                    </span>
                  </Command.Item>
                  <Command.Item onSelect={() => runAndClose(() => onNavigate('/settings'))}>
                    <span className="inline-flex items-center gap-2.5">
                      <Download className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                      Export Portable JSON Backup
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
          <span className="eyebrow">{session.space.title}</span>
          {current && Capture ? (
            <>
              <Tabs
                values={actions.map((m) => m.quickCaptureAction?.label ?? m.id)}
                value={current.quickCaptureAction?.label ?? current.id}
                set={(label) =>
                  pick(actions.find((m) => m.quickCaptureAction?.label === label)?.id ?? '')
                }
              />
              <Suspense fallback={<div className="h-24">Opening…</div>}>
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
