import { contentFields, live } from '@core/plugins/live';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { z } from 'zod';

const count = z.number().int().nonnegative();
export function scripture(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'faith',
      sharingTier: 'circle_and_grant',
      subFeatures: [
        {
          key: 'plans',
          label: 'Reading plans',
          description: 'Show self-paced waiting reading plans.',
          defaultEnabled: true,
        },
        {
          key: 'memory',
          label: 'Verse memory studio',
          description: 'Spaced-repetition cloze & first-letter review for your saved verses.',
          defaultEnabled: true,
        },
        {
          key: 'prayers',
          label: 'Prayer & intercession list',
          description: 'Track active and answered prayers privately or in a circle.',
          defaultEnabled: true,
        },
      ],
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
          chain: z.string().optional(),
          memory: z
            .object({
              level: count,
              nextReview: z.string().refine(isValidLocalDate),
              reviews: count,
            })
            .optional(),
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
          membersDone: z.record(count).optional(),
        }),
        z.object({
          ...contentFields,
          kind: z.literal('prayer'),
          body: z.string(),
          status: z.enum(['Active', 'Answered']),
          answeredOn: z.string().refine(isValidLocalDate).optional(),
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
      omnibox: () => import('./capture'),
      insights: () => import('./insights'),
    },
  );
}
