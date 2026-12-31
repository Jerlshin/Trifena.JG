import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function home(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'home',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'chores',
          label: 'Chores & home maintenance rhythm',
          description: 'Cadence-based freshness meters for rooms, filters, and seasonal upkeep.',
          defaultEnabled: true,
        },
        {
          key: 'assets',
          label: 'Assets, warranties & QR labels',
          description: 'Store serial numbers, warranty dates, and printable QR item labels.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        kind: z.enum(['chore', 'asset']),
        room: z.string(),
        cadenceDays: z.number().int().positive().max(1825).optional(),
        lastDone: z.string().refine(isValidLocalDate).optional(),
        purchaseDate: z.string().optional(),
        warrantyUntil: z.string().optional(),
        serial: z.string().optional(),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 4 }),
    },
    {
      route: () => import('./Home'),
      widget: async () => ({ default: (await import('./Home')).Widget }),
      capture: async () => ({ default: (await import('./Home')).Capture }),
      label: 'Add chore or asset',
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
    },
  );
}
