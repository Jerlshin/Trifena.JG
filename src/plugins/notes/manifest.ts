import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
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
        capsule: z
          .object({
            unlockDate: z.string().refine(isValidLocalDate),
            unlockAt: z.number().int(),
            timezone: z.string(),
            opened: z.boolean(),
          })
          .optional(),
      }),
      dashboardQuery: () => ({ filter: { 'payload.pinned': true, deletedAt: null }, size: 1 }),
      commands: async () => ({ default: (await import('./Notes')).Commands }),
    },
    {
      insights: () => import('./insights'),
      route: () => import('./Notes'),
      widget: async () => ({ default: (await import('./Notes')).Widget }),
      capture: async () => ({ default: (await import('./Notes')).Capture }),
      label: 'Quick note',
    },
  );
}
