import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

export function notes(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'growth',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'liveSplit',
          label: 'Live split preview',
          description: 'Offer side-by-side live Markdown preview while writing.',
          defaultEnabled: true,
        },
        {
          key: 'capsules',
          label: 'Time-Capsule letters',
          description: 'Allow sealing notes until a chosen future date.',
          defaultEnabled: true,
        },
        {
          key: 'templates',
          label: 'Starter templates',
          description: 'Show template selector next to New note.',
          defaultEnabled: true,
        },
      ],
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
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
      // The first note opens with the page, so both halves are fetched together.
      route: async () => {
        const [page] = await Promise.all([import('./Notes'), import('./Editor')]);
        await page.Editor.preload();
        return page;
      },
      widget: async () => ({ default: (await import('./Notes')).Widget }),
      capture: async () => ({ default: (await import('./Notes')).Capture }),
      label: 'Quick note',
    },
  );
}
