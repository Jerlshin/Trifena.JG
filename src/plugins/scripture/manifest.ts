import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const count = z.number().int().nonnegative();
export function scripture(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      payloadSchema: z.discriminatedUnion('kind', [
        z.object({
          ...contentFields,
          kind: z.literal('verse'),
          book: z.string(),
          chapter: count,
          verse: count,
          toChapter: count,
          toVerse: count,
          translation: z.string(),
          text: z.string(),
          body: z.string(),
          codes: z.array(z.string()),
          conflictOf: z.string().optional(),
        }),
        z.object({
          ...contentFields,
          kind: z.literal('plan'),
          body: z.string(),
          canon: z.union([z.literal(73), z.literal(66)]),
          books: z.array(z.string()),
          days: count.positive(),
          start: z.string().refine(isValidLocalDate),
          done: count,
        }),
      ]),
      // The daily card reads one verse by itself, so the dashboard needs no listener.
      dashboardQuery: () => ({ filter: {}, size: 0 }),
      commands: async () => ({ default: (await import('./Verses')).Commands }),
    },
    {
      route: () => import('./Scripture'),
      widget: async () => ({ default: (await import('./Verses')).DailyVerse }),
      widgets: [
        {
          widgetId: 'scripture.reading',
          title: 'Reading Plan',
          description: 'The next portion of your plan, whenever you are ready for it.',
          defaultSize: '1x1',
          lazyComponent: async () => ({ default: (await import('./Plans')).NextReading }),
        },
      ],
      capture: async () => ({ default: (await import('./Verses')).Capture }),
      label: 'Keep a verse',
      insights: () => import('./insights'),
    },
  );
}
