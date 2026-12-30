import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const day = z.string().refine(isValidLocalDate);
export function goals(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'horizons',
          label: 'Horizon filters',
          description: 'Group active goals by Quarter, Year, or Life Chapter.',
          defaultEnabled: true,
        },
        {
          key: 'milestones',
          label: 'Inline milestones',
          description: 'Show step-by-step milestone checklists inside goal cards.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        body: z.string(),
        horizon: z.enum(['Quarter', 'Year', 'Life']).optional(),
        start: day,
        due: day.nullable(),
        target: z.number().int().nonnegative(),
        unit: z.string(),
        currency: z.string(),
        metric: z.object({ plugin: z.string(), id: z.string(), label: z.string() }).nullable(),
        progress: z.object({ value: z.number().int(), asOf: z.string() }),
        milestones: z.array(z.object({ title: z.string(), done: z.boolean() })),
        state: z.enum(['Active', 'Resting', 'Reached']),
      }),
      dashboardQuery: () => ({ filter: { 'payload.state': 'Active', deletedAt: null }, size: 4 }),
    },
    {
      route: () => import('./Goals'),
      widget: async () => ({ default: (await import('./Goals')).Widget }),
      capture: async () => ({ default: (await import('./Goals')).Capture }),
      label: 'New goal',
      insights: () => import('./insights'),
    },
  );
}
