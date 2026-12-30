import { live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
export function habits(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(spec, {
    route: () => import('./Habits'),
    widget: async () => ({ default: (await import('./Today')).Widget }),
    capture: async () => ({ default: (await import('./Today')).Capture }),
    label: 'Log a habit',
  });
}
