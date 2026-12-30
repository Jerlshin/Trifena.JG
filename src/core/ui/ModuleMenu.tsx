import { useSpace } from '@core/connections/Spaces';
import { featureEnabled } from '@core/plugins/live';
import * as Switch from '@radix-ui/react-switch';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Sheet } from './Surface';

/**
 * Reusable `Customize module` button & Sub-Feature Toggle sheet for any module header.
 * Lets users hide unused tabs, fields, or mechanics inside an enabled module without losing data.
 */
export function ModuleMenu({ pluginId }: { pluginId: string }) {
  const { registry, configs, updateModuleSettings, mine } = useSpace();
  const [open, setOpen] = useState(false);
  const manifest = registry.getById(pluginId);
  const flags = manifest?.subFeatures ?? [];
  if (!mine || !flags.length || !updateModuleSettings) return null;

  const cfg = configs.find((c) => c.pluginId === pluginId);
  const settings = (cfg?.settings ?? {}) as Record<string, unknown>;
  const features = ((settings.features as Record<string, boolean> | undefined) ?? {}) as Record<
    string,
    boolean
  >;

  return (
    <>
      <button
        type="button"
        className="action ghost"
        aria-label="Module options"
        title={`Customize ${manifest?.displayName ?? pluginId}`}
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <Sheet
          title={`Customize ${manifest?.displayName ?? pluginId}`}
          close={() => setOpen(false)}
        >
          <p className="quiet">
            Hide anything you don’t need inside this module. Turning a sub-feature off never deletes
            your records.
          </p>
          <div className="stack">
            {flags.map((flag) => {
              const checked = featureEnabled(settings, flag.key, flag.defaultEnabled);
              return (
                <div key={flag.key} className="line rule">
                  <div className="grow min-w-0">
                    <strong>{flag.label}</strong>
                    <span className="block quiet">{flag.description}</span>
                  </div>
                  <Switch.Root
                    checked={checked}
                    aria-label={flag.label}
                    onCheckedChange={(next) =>
                      void updateModuleSettings(pluginId, {
                        ...settings,
                        features: { ...features, [flag.key]: next },
                      })
                    }
                    className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors"
                    style={{
                      backgroundColor: checked ? 'var(--accent)' : 'var(--border-strong)',
                    }}
                  >
                    <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
                  </Switch.Root>
                </div>
              );
            })}
          </div>
        </Sheet>
      )}
    </>
  );
}
