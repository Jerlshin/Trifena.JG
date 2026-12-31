import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function people(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'us',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'warmth',
          label: 'Keep-in-touch warmth bars',
          description: 'Gentle freshness meters showing how long since you last connected.',
          defaultEnabled: true,
        },
        {
          key: 'gifts',
          label: 'Gift ideas vault',
          description: 'Keep thoughtful gift ideas per person all year.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        relationship: z.enum(['Family', 'Close Friend', 'Partner', 'Mentor', 'Community']),
        birthday: z.string().max(10).optional(),
        cadenceDays: z.number().int().positive().max(365),
        lastConnected: z.string().refine(isValidLocalDate),
        favorites: z.string(),
        giftIdeas: z.array(z.string()),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 6 }),
    },
    {
      route: () => import('./People'),
      widget: async () => ({ default: (await import('./People')).Widget }),
      capture: async () => ({ default: (await import('./People')).Capture }),
      label: 'Add a person',
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
    },
  );
}
