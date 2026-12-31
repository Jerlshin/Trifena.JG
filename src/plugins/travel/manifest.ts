import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function travel(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'us',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'packing',
          label: 'Packing checklists & templates',
          description: 'Reusable carry-on & international packing lists inside each trip.',
          defaultEnabled: true,
        },
        {
          key: 'bookings',
          label: 'Flight & stay booking references',
          description: 'Keep lightweight confirmation codes and dates offline.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: z.object({
        ...contentFields,
        destination: z.string(),
        startDate: z.string().refine(isValidLocalDate),
        endDate: z.string().refine(isValidLocalDate),
        currency: z.string().length(3),
        phase: z.enum(['Planning', 'Active', 'Memory']),
        envelopeTag: z.string(),
        packing: z.array(z.object({ label: z.string(), packed: z.boolean() })),
        bookings: z.array(
          z.object({
            kind: z.enum(['Flight', 'Stay', 'Transit', 'Activity']),
            title: z.string(),
            code: z.string(),
            date: z.string(),
          }),
        ),
        body: z.string(),
      }),
      dashboardQuery: () => ({ filter: { deletedAt: null }, size: 3 }),
    },
    {
      route: () => import('./Travel'),
      widget: async () => ({ default: (await import('./Travel')).Widget }),
      capture: async () => ({ default: (await import('./Travel')).Capture }),
      label: 'Plan a trip',
      insights: () => import('./insights'),
    },
  );
}
