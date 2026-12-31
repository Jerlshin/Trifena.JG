import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { z } from 'zod';

export function library(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'quotes',
          label: 'Commonplace quote highlights',
          description: 'Capture favorite quotes & page numbers inside each book or course.',
          defaultEnabled: true,
        },
        {
          key: 'moods',
          label: 'StoryGraph-style mood & pace tags',
          description: 'Tag works by reflective, adventurous, slow, or brisk pacing.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        mediaType: z.enum(['Book', 'Article', 'Podcast', 'Film', 'Course']),
        creator: z.string(),
        status: z.enum(['Want', 'In Progress', 'Finished', 'Shelved']),
        progress: z.number().int().nonnegative(),
        total: z.number().int().nonnegative(),
        unit: z.string(),
        rating: z.number().int().min(0).max(5),
        mood: z.string(),
        quotes: z.array(z.string()),
        finishedOn: z.string().optional(),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 4 }),
    },
    {
      route: () => import('./Library'),
      widget: async () => ({ default: (await import('./Library')).Widget }),
      capture: async () => ({ default: (await import('./Library')).Capture }),
      label: 'Add to library',
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
    },
  );
}
