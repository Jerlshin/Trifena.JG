import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function decisions(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_only',
      subFeatures: [
        {
          key: 'reviews',
          label: 'Scheduled outcome reviews',
          description: 'Resurface past decisions on their review date to capture honest lessons.',
          defaultEnabled: true,
        },
        {
          key: 'principles',
          label: 'Personal & shared principles',
          description: 'Keep a concise ledger of operating principles you live by.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['decision', 'principle']),
        context: z.string(),
        options: z.array(z.string()),
        chosen: z.string(),
        assumptions: z.string(),
        emotionalState: z.string(),
        reviewDate: z.string().refine(isValidLocalDate).optional(),
        outcome: z.string().optional(),
        lessons: z.string().optional(),
        status: z.enum(['Open', 'Reviewed']),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 4 }),
    },
    {
      route: () => import('./Decisions'),
      widget: async () => ({ default: (await import('./Decisions')).Widget }),
      capture: async () => ({ default: (await import('./Decisions')).Capture }),
      label: 'Log a decision',
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
    },
  );
}
