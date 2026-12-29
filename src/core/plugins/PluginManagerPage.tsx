import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import * as Switch from '@radix-ui/react-switch';
import type { ModuleConfig, UserPreferences } from '@shared/schemas/base';
import { ArrowDown, ArrowUp, Pin, Shield } from 'lucide-react';
import { defaultPluginRegistry } from './catalog';

interface PluginManagerPageProps {
  moduleConfigs: ModuleConfig[];
  preferences: UserPreferences;
  onTogglePlugin: (args: { pluginId: string; enabled: boolean }) => Promise<unknown>;
  onReorderPlugins: (orderedIds: string[]) => Promise<unknown>;
  onUpdatePinnedTabs: (tabs: string[]) => Promise<unknown>;
}

export function PluginManagerPage({
  moduleConfigs,
  preferences,
  onTogglePlugin,
  onReorderPlugins,
  onUpdatePinnedTabs,
}: PluginManagerPageProps) {
  const pushToast = useShellStore((s) => s.pushToast);

  const sortedConfigs = [...moduleConfigs].sort((a, b) => a.navOrder - b.navOrder);
  const enabledCount = sortedConfigs.filter((c) => c.enabled).length;

  const handleMove = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sortedConfigs.length) return;
    const ids = sortedConfigs.map((c) => c.pluginId);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(target, 0, moved);
    await onReorderPlugins(ids);
  };

  const handleTogglePin = async (pluginId: string) => {
    const current = preferences.mobilePinnedTabs;
    if (current.includes(pluginId)) {
      await onUpdatePinnedTabs(current.filter((id) => id !== pluginId));
      return;
    }
    if (current.length >= 4) {
      pushToast({
        message: 'Mobile bottom bar holds up to 4 pinned tabs — unpin one first.',
        tone: 'warning',
      });
      return;
    }
    await onUpdatePinnedTabs([...current, pluginId]);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p
            className="text-xs font-medium uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Plugin Registry · {enabledCount} of {sortedConfigs.length} enabled
          </p>
          <h1 className="mt-1 text-2xl font-medium sm:text-3xl">Assemble your Trifena</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Enable only the modules that fit your rhythm. Turning a plugin off hides its navigation,
            widgets, and listeners immediately while keeping every byte of history safe.
          </p>
        </div>
      </header>

      <div className="space-y-3">
        {sortedConfigs.map((config, idx) => {
          const manifest = defaultPluginRegistry.getById(config.pluginId);
          if (!manifest) return null;
          const isPinned = preferences.mobilePinnedTabs.includes(manifest.id);

          return (
            <article
              key={manifest.id}
              className="surface-card flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5"
            >
              <div className="flex items-start gap-3.5">
                <span
                  className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
                  style={{
                    backgroundColor: config.enabled
                      ? 'var(--accent-soft)'
                      : 'var(--bg-surface-subtle)',
                    color: config.enabled ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  <PluginIcon name={manifest.icon} className="h-5 w-5" />
                </span>

                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-sans text-base font-semibold">{manifest.displayName}</h2>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
                      style={{
                        backgroundColor: 'var(--bg-surface-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Phase {manifest.deliveryPhase}
                    </span>
                    {manifest.sharingCapabilities.supportsSummaryOnlyView && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: 'var(--status-shared-bg)',
                          color: 'var(--status-shared)',
                        }}
                      >
                        <Shield className="h-3 w-3" aria-hidden="true" />
                        Summary-safe sharing
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {manifest.shortDescription}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2">
                {config.enabled && (
                  <button
                    type="button"
                    onClick={() => void handleTogglePin(manifest.id)}
                    aria-pressed={isPinned}
                    title="Pin to mobile bottom tab bar (max 4)"
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-[var(--radius-md)] border px-2.5 text-xs font-medium"
                    style={{
                      backgroundColor: isPinned ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                      borderColor: isPinned ? 'var(--accent)' : 'var(--border-subtle)',
                      color: isPinned ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                    {isPinned ? 'Pinned' : 'Pin'}
                  </button>
                )}

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleMove(idx, -1)}
                    disabled={idx === 0}
                    aria-label={`Move ${manifest.displayName} up`}
                    className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border disabled:opacity-35"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMove(idx, 1)}
                    disabled={idx === sortedConfigs.length - 1}
                    aria-label={`Move ${manifest.displayName} down`}
                    className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border disabled:opacity-35"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <Switch.Root
                  checked={config.enabled}
                  onCheckedChange={(checked) =>
                    void onTogglePlugin({ pluginId: manifest.id, enabled: checked })
                  }
                  aria-label={`Toggle ${manifest.displayName}`}
                  className="relative h-7 w-12 cursor-pointer rounded-full transition-colors"
                  style={{
                    backgroundColor: config.enabled ? 'var(--accent)' : 'var(--border-strong)',
                  }}
                >
                  <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
                </Switch.Root>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
