import { defaultPluginRegistry } from '@core/plugins/catalog';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import * as Dialog from '@radix-ui/react-dialog';
import type { ModuleConfig, UserPreferences } from '@shared/schemas/base';
import { Command } from 'cmdk';
import {
  Download,
  Home,
  Moon,
  Plus,
  Puzzle,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { useEffect } from 'react';

interface CommandPaletteProps {
  moduleConfigs: ModuleConfig[];
  preferences: UserPreferences;
  onNavigate: (path: string) => void;
  onToggleTheme: () => void;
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

      {/* Mobile / Universal Quick-Add Sheet */}
      <Dialog.Root open={quickCaptureOpen} onOpenChange={setQuickCaptureOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px]" />
          <Dialog.Content className="surface-float safe-bottom fixed right-0 bottom-0 left-0 z-50 mx-auto max-w-lg rounded-b-none p-5 sm:bottom-6 sm:rounded-[var(--radius-lg)]">
            <div className="flex items-center justify-between">
              <Dialog.Title className="flex items-center gap-2 text-base font-semibold">
                <Plus className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                Quick Capture
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close quick capture"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Description className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Shows capture entry points strictly for your enabled plugins.
            </Dialog.Description>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {enabledManifests.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuickCaptureOpen(false);
                    onNavigate('/plugins');
                  }}
                  className="col-span-2 min-h-12 cursor-pointer rounded-[var(--radius-md)] border text-xs font-semibold"
                  style={{
                    borderColor: 'var(--accent)',
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  Enable a module to unlock Quick Capture
                </button>
              ) : (
                enabledManifests.map((manifest) => (
                  <button
                    key={manifest.id}
                    type="button"
                    onClick={() => {
                      setQuickCaptureOpen(false);
                      onNavigate(`/p/${manifest.id}`);
                    }}
                    className="flex min-h-14 cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border px-3.5 text-left text-xs font-semibold"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)]"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <PluginIcon name={manifest.icon} className="h-4 w-4" />
                    </span>
                    <span className="truncate">{manifest.displayName}</span>
                  </button>
                ))
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
