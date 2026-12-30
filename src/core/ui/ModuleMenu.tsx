import { useSpace } from '@core/connections/Spaces';
import { featureEnabled } from '@core/plugins/live';
import { SlidersHorizontal } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { SwitchRow } from '../../design-system/Switch';

/**
 * Reusable `Customize module` button & Sub-Feature Toggle sheet for any module header.
 * Lets users hide unused tabs, fields, or mechanics inside an enabled module without losing data.
 */
export function ModuleMenu({ pluginId, children }: { pluginId: string; children?: ReactNode }) {
  const { registry, configs, updateModuleSettings, mine, space } = useSpace();
  const [open, setOpen] = useState(false);
  const manifest = registry.getById(pluginId);
  const flags = manifest?.subFeatures ?? [];
  if (!mine || !flags.length || !updateModuleSettings) {
    if (!children || space.role !== 'owner') return null;
    return (
      <>
        <Action onClick={() => setOpen(true)}>Sharing options</Action>
        {open && (
          <Sheet title="Sharing options" close={() => setOpen(false)}>
            {children}
          </Sheet>
        )}
      </>
    );
  }

  const cfg = configs.find((c) => c.pluginId === pluginId);
  const settings = (cfg?.settings ?? {}) as Record<string, unknown>;
  const features = ((settings.features as Record<string, boolean> | undefined) ?? {}) as Record<
    string,
    boolean
  >;

  return (
    <>
      <Action
        tone="ghost"
        aria-label="Module options"
        title={`Customize ${manifest?.displayName ?? pluginId}`}
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
      </Action>
      {open && (
        <Sheet
          title={`Customize ${manifest?.displayName ?? pluginId}`}
          close={() => setOpen(false)}
        >
          <p className="quiet">
            Hide anything you don’t need inside this module. Turning a sub-feature off never deletes
            your records.
          </p>
          <div>
            {flags.map((flag) => (
              <SwitchRow
                key={flag.key}
                title={flag.label}
                note={flag.description}
                label={flag.label}
                checked={featureEnabled(settings, flag.key, flag.defaultEnabled)}
                set={(next) =>
                  void updateModuleSettings(pluginId, {
                    ...settings,
                    features: { ...features, [flag.key]: next },
                  })
                }
              />
            ))}
          </div>
          {children}
        </Sheet>
      )}
    </>
  );
}
