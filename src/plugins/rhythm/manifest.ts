import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function rhythm(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'countdowns',
          label: 'Milestone countdowns',
          description: 'Show day-by-day countdowns to trips, anniversaries, and exams.',
          defaultEnabled: true,
        },
        {
          key: 'ics',
          label: 'Calendar (.ics) import & export',
          description: 'Import or export standard calendar files offline.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['event', 'countdown', 'timeblock']),
        date: z.string().refine(isValidLocalDate),
        time: z.string().max(10).optional(),
        durationMins: z.number().int().positive().max(1440).optional(),
        repeatYearly: z.boolean().optional(),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 6 }),
    },
    {
      route: () => import('./Rhythm'),
      widget: async () => ({ default: (await import('./Rhythm')).Widget }),
      capture: async () => ({ default: (await import('./Rhythm')).Capture }),
      label: 'Add event or countdown',
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
    },
  );
}
