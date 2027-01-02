import { Tip } from '@core/guide/Tip';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Movable, Sort } from '@core/ui/Sort';
import { arrayMove } from '@dnd-kit/sortable';
import type { ModuleConfig, UserPreferences } from '@shared/schemas/base';
import { Pin } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty } from '../../design-system/Surface';
import { Switch } from '../../design-system/Switch';
import { defaultPluginRegistry } from './catalog';
import type { TrifenaPluginManifest } from './types';

interface PluginManagerPageProps {
  moduleConfigs: ModuleConfig[];
  preferences: UserPreferences;
  onTogglePlugin: (args: { pluginId: string; enabled: boolean }) => Promise<unknown>;
  onReorderPlugins: (orderedIds: string[]) => Promise<unknown>;
  onUpdatePinnedTabs: (tabs: string[]) => Promise<unknown>;
  onOpenForge?: () => void;
}
const categories = [
  ['', 'Every kind'],
  ['productivity', 'Focus and notes'],
  ['wellbeing', 'Wellbeing'],
  ['finance', 'Money'],
  ['reflection', 'Reflection'],
  ['life', 'Life and home'],
  ['analytics', 'Insights'],
  ['custom', 'Made in the Forge'],
] as const;

export function PluginManagerPage({
  moduleConfigs,
  preferences,
  onTogglePlugin,
  onReorderPlugins,
  onUpdatePinnedTabs,
  onOpenForge,
}: PluginManagerPageProps) {
  const pushToast = useShellStore((s) => s.pushToast);
  const [category, only] = useState('');
  const page = useRef<HTMLDivElement>(null);
  const toggled = useRef<{ id: string; enabled: boolean }>(undefined);
  const sorted = moduleConfigs.toSorted((a, b) => a.navOrder - b.navOrder);
  const all = sorted.flatMap((config) => {
    const manifest = defaultPluginRegistry.getById(config.pluginId);
    return manifest ? [{ config, manifest }] : [];
  });
  const shown = all.filter(({ manifest }) => !category || manifest.category === category);
  const on = shown.filter((m) => m.config.enabled);
  const off = shown.filter((m) => !m.config.enabled);
  const running = all.filter((m) => m.config.enabled).map((m) => m.manifest.id);

  useRoomVerbs([
    onOpenForge && ['Forge', onOpenForge],
    ['All modules', () => only('')],
    ...turns([...new Set(all.map((m) => m.manifest.category))], only),
  ]);
  const pinned = preferences.mobilePinnedTabs.filter((id) => id !== 'dashboard');

  // A module changes section when it is switched, so the keyboard follows it there.
  useEffect(() => {
    const { id, enabled } = toggled.current ?? {};
    if (!moduleConfigs.some((c) => c.pluginId === id && c.enabled === enabled)) return;
    page.current?.querySelector<HTMLElement>(`[data-module="${id}"] [role="switch"]`)?.focus();
    toggled.current = undefined;
  });
  /** Modules that are off keep their own places while the ones in use change order. */
  function move(at: number, to: number) {
    if (to < 0 || to >= running.length) return;
    const next = arrayMove(running, at, to);
    const queue = [...next];
    void onReorderPlugins(
      sorted.map((c) =>
        running.includes(c.pluginId) ? (queue.shift() ?? c.pluginId) : c.pluginId,
      ),
    );
  }
  function pin(id: string) {
    if (pinned.includes(id)) {
      void onUpdatePinnedTabs(['dashboard', ...pinned.filter((p) => p !== id)]);
      return;
    }
    if (pinned.length >= 2) {
      pushToast({
        message: 'The dock has room for two pins beside Home. Unpin one first.',
        tone: 'warning',
      });
      return;
    }
    void onUpdatePinnedTabs(['dashboard', ...pinned, id]);
  }
  const body = (manifest: TrifenaPluginManifest, enabled: boolean, order?: ReactNode) => (
    <>
      <PluginIcon name={manifest.icon} />
      <div className="entry-name">
        <h3>{manifest.displayName}</h3>
        <small>{manifest.shortDescription}</small>
        <details className="disclosure">
          <summary>What it does</summary>
          <ul>
            {manifest.highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
            {manifest.sharingCapabilities.supportsSummaryOnlyView && (
              <li>Can share daily totals without the records behind them</li>
            )}
          </ul>
          {order}
        </details>
      </div>
      <div className="module-controls">
        {enabled && <ModuleMenu pluginId={manifest.id} />}
        {enabled && (
          <Action
            aria-label={`Pin ${manifest.displayName} to the dock`}
            aria-pressed={pinned.includes(manifest.id)}
            title="Pin to the dock"
            onClick={() => pin(manifest.id)}
          >
            <Pin size={16} aria-hidden="true" />
          </Action>
        )}
        <Switch
          label={`Toggle ${manifest.displayName}`}
          checked={enabled}
          set={(next) => {
            toggled.current = { id: manifest.id, enabled: next };
            void onTogglePlugin({ pluginId: manifest.id, enabled: next });
          }}
        />
      </div>
    </>
  );
  return (
    <div className="page broad showcase" ref={page}>
      <Heading
        room="plugins"
        title="Assemble your Trifena"
        tip={<Tip about="rooms.manage" name="modules" />}
        kicker={`${running.length} of ${all.length} modules on`}
      >
        {onOpenForge && (
          <Action tone="tonal" onClick={onOpenForge}>
            Make your own in the Forge
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        <div className="line module-head">
          <p className="quiet grow">
            Turning a module off hides its pages, widgets and numbers, and keeps every record.
          </p>
          <label className="field period">
            Show
            <select value={category} onChange={(e) => only(e.target.value)}>
              {categories.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <section className="chapter">
          <h2>In use</h2>
          {on.length ? (
            <div className="entries module-list">
              <Sort
                ids={on.map((m) => m.manifest.id)}
                drop={(at, to) => {
                  if (!category) move(at, to);
                }}
              >
                {on.map(({ manifest }) => {
                  const at = running.indexOf(manifest.id);
                  return (
                    <Movable
                      key={manifest.id}
                      id={manifest.id}
                      label={manifest.displayName}
                      enabled={!category}
                      className="entry module-row module-on"
                    >
                      <div className="contents" data-module={manifest.id}>
                        {body(
                          manifest,
                          true,
                          <div className="filters">
                            <Action
                              aria-label={`Move ${manifest.displayName} up`}
                              disabled={at <= 0}
                              onClick={() => move(at, at - 1)}
                            >
                              Move up
                            </Action>
                            <Action
                              aria-label={`Move ${manifest.displayName} down`}
                              disabled={at === running.length - 1}
                              onClick={() => move(at, at + 1)}
                            >
                              Move down
                            </Action>
                          </div>,
                        )}
                      </div>
                    </Movable>
                  );
                })}
              </Sort>
            </div>
          ) : (
            <Empty motif="wildflowers">
              <h2>Nothing turned on here yet.</h2>
              <p>{category ? 'Nothing of this kind is on.' : 'Turn on the first one below.'}</p>
            </Empty>
          )}
        </section>
        {off.length > 0 && (
          <section className="chapter">
            <h2>Available</h2>
            <div className="entries module-list">
              {off.map(({ manifest }) => (
                <article key={manifest.id} className="entry module-row" data-module={manifest.id}>
                  {body(manifest, false)}
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
