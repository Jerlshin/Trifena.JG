import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { z } from 'zod';

export function body(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      onlyLogs: true,
      defaultAreaId: 'health',
      sharingTier: 'personal_only',
      subFeatures: [
        {
          key: 'sleep',
          label: 'Sleep tracking',
          description: 'Log sleep hours & quality into monthly rollups (correlates in Insights!).',
          defaultEnabled: true,
        },
        {
          key: 'hydration',
          label: 'Hydration counter',
          description: 'Quick +1 water glass tracker.',
          defaultEnabled: true,
        },
        {
          key: 'care',
          label: 'Care, meds & symptom factors',
          description: 'Track supplements, meds, or Bearable-style symptom tags.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['workout', 'care']),
        category: z.string(),
        targetMins: z.number().int().nonnegative(),
        body: z.string(),
      }),
      standalone: true,
      dashboardQuery: () => ({ filter: {}, size: 0 }),
    },
    {
      route: () => import('./Body'),
      widget: async () => ({ default: (await import('./Body')).Widget }),
      capture: async () => ({ default: (await import('./Body')).Capture }),
      label: 'Log body & care',
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
    },
  );
}
