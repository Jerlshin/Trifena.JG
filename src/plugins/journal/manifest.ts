import { companions } from '@core/data/drafts';
import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const page = {
  ...contentFields,
  body: z.string(),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  day: z.string().refine(isValidLocalDate),
  conflictOf: z.string().optional(),
};
const level = z.number().int().min(0).max(5);
export function journal(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  companions.set('journal', async () => (await import('./engine')).moodIndex);
  return live(
    {
      ...spec,
      payloadSchema: z.discriminatedUnion('kind', [
        z.object({
          ...page,
          kind: z.literal('day'),
          mood: level,
          energy: level,
          line: z.string(),
          gratitude: z.array(z.string()),
        }),
        z.object({ ...page, kind: z.literal('week'), answers: z.array(z.string()) }),
      ]),
      standalone: true,
      // Every view asks for the one page it shows, so nothing is loaded ahead of time.
      dashboardQuery: () => ({ filter: {}, size: 0 }),
      fullQuery: () => ({ filter: {}, size: 0 }),
    },
    {
      route: () => import('./Journal'),
      widget: async () => ({ default: (await import('./CheckIn')).Widget }),
      capture: async () => ({ default: (await import('./CheckIn')).Capture }),
      label: 'Check in',
      insights: () => import('./insights'),
    },
  );
}
