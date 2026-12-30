import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { z } from 'zod';
export function notes(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      payloadSchema: z.object({
        ...contentFields,
        body: z.string(),
        folder: z.string(),
        pinned: z.boolean(),
        conflictOf: z.string().optional(),
      }),
      commands: async () => ({ default: (await import('./Notes')).Commands }),
    },
    {
      dashboardQuery: () => ({ filter: { 'payload.pinned': true, deletedAt: null }, size: 1 }),
      route: () => import('./Notes'),
      widget: async () => ({ default: (await import('./Notes')).Widget }),
      capture: async () => ({ default: (await import('./Notes')).Capture }),
      label: 'Quick note',
    },
  );
}
