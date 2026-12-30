import { live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';
export function habits(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      payloadSchema: z.object({
        title: z.string(),
        mode: z.enum(['Binary', 'Limit', 'Target', 'Routine']),
        goal: z.number().finite().nonnegative(),
        unit: z.string(),
        steps: z.array(z.string()),
        start: z.string().refine(isValidLocalDate),
        anchor: z.string(),
        area: z.string(),
        cue: z.string(),
        schedule: z.enum(['Daily', 'Weekdays', 'Weekly quota', 'Every N days']),
        interval: z.number().int().positive(),
        days: z.array(z.number().int().min(0).max(6)),
        state: z.enum(['Active', 'Paused', 'Archived']),
        summary: z.boolean(),
      }),
      commands: async () => ({ default: (await import('./Today')).Commands }),
    },
    {
      activity: async (c, r) => (await import('./engine')).activity(c, r),
      dashboardQuery: () => ({ filter: { 'payload.state': 'Active', deletedAt: null }, size: 5 }),
      route: () => import('./Habits'),
      widget: async () => ({ default: (await import('./Today')).Widget }),
      capture: async () => ({ default: (await import('./Today')).Capture }),
      label: 'Log a habit',
    },
  );
}
